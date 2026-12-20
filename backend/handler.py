"""AWS Lambda Function URL (HTTP API v2) handler for the MISTLINE API."""

from __future__ import annotations

import base64
import binascii
from datetime import datetime, timezone
import json
import os
from typing import Any, Callable, Mapping
import uuid

from backend.confidence import assess_area_confidence, format_utc_iso
from backend.storage import ObservationStore, create_store_from_env
from backend.validation import validate_assess_params, validate_observation_payload

DEFAULT_ALLOWED_ORIGINS = ("http://localhost:5173", "http://127.0.0.1:5173")

ROUTE_METHODS: dict[str, tuple[str, ...]] = {
    "/health": ("GET",),
    "/observations": ("GET", "POST"),
    "/assess": ("GET",),
}


def _parse_allowed_origins() -> tuple[str, ...]:
    raw = os.environ.get("ALLOWED_ORIGINS", "").strip()
    if not raw:
        return DEFAULT_ALLOWED_ORIGINS
    items = tuple(item.strip() for item in raw.split(",") if item.strip())
    return items or DEFAULT_ALLOWED_ORIGINS


def _get_header(headers: Mapping[str, Any] | None, name: str) -> str | None:
    if not headers:
        return None
    target = name.lower()
    for key, value in headers.items():
        if key.lower() == target and isinstance(value, str):
            return value
    return None


def _cors_headers(request_headers: Mapping[str, Any] | None, allowed_origins: tuple[str, ...]) -> dict[str, str]:
    headers = {
        "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Vary": "Origin",
    }
    if "*" in allowed_origins:
        headers["Access-Control-Allow-Origin"] = "*"
        return headers

    origin = _get_header(request_headers, "origin")
    # Only echo explicitly allowed origins; omit the header otherwise.
    if origin and origin in allowed_origins:
        headers["Access-Control-Allow-Origin"] = origin
    return headers


def _json_response(
    status_code: int,
    body: Any,
    cors_headers: Mapping[str, str],
) -> dict[str, Any]:
    return {
        "statusCode": status_code,
        "headers": {
            "Content-Type": "application/json",
            **cors_headers,
        },
        "body": json.dumps(body),
    }


def _normalize_path(raw_path: str) -> str:
    trimmed = raw_path.strip() or "/"
    if len(trimmed) > 1 and trimmed.endswith("/"):
        return trimmed.rstrip("/")
    return trimmed


def _extract_method_and_path(event: Mapping[str, Any]) -> tuple[str, str]:
    request_context = event.get("requestContext")
    if isinstance(request_context, Mapping):
        http_info = request_context.get("http")
        if isinstance(http_info, Mapping):
            method = str(http_info.get("method", "")).upper()
            path = str(event.get("rawPath") or http_info.get("path") or "/")
            return method, _normalize_path(path)

    # Fallback for API Gateway REST (v1) event shape.
    method = str(event.get("httpMethod", "")).upper()
    path = str(event.get("rawPath") or event.get("path") or "/")
    return method, _normalize_path(path)


def _decode_json_body(event: Mapping[str, Any]) -> tuple[Any, str | None]:
    raw_body = event.get("body")
    if raw_body is None or (isinstance(raw_body, str) and not raw_body.strip()):
        return None, "Request body is required and must be valid JSON."
    if not isinstance(raw_body, str):
        return None, "Request body must be a JSON string."

    text = raw_body
    if event.get("isBase64Encoded"):
        try:
            text = base64.b64decode(raw_body, validate=True).decode("utf-8")
        except (binascii.Error, UnicodeDecodeError):
            return None, "Request body is not valid base64-encoded UTF-8."

    try:
        return json.loads(text), None
    except json.JSONDecodeError:
        return None, "Request body contains malformed JSON."


def create_handler(
    *,
    store: ObservationStore | None = None,
    allowed_origins: tuple[str, ...] | None = None,
    clock: Callable[[], datetime] | None = None,
) -> Callable[[Mapping[str, Any], Any], dict[str, Any]]:
    """Build a Lambda handler with injectable dependencies for deterministic tests."""
    active_store = store if store is not None else create_store_from_env()
    origins = allowed_origins if allowed_origins is not None else _parse_allowed_origins()
    now_fn = clock if clock is not None else (lambda: datetime.now(timezone.utc))

    def handler(event: Mapping[str, Any], context: Any = None) -> dict[str, Any]:
        del context  # Unused in local and basic Lambda Function URL invocations.
        request_headers = event.get("headers") if isinstance(event.get("headers"), Mapping) else None
        cors = _cors_headers(request_headers, origins)
        method, path = _extract_method_and_path(event)

        if method == "OPTIONS":
            return {
                "statusCode": 204,
                "headers": cors,
                "body": "",
            }

        if path not in ROUTE_METHODS:
            return _json_response(
                404,
                {"error": "Not found", "path": path},
                cors,
            )

        allowed_methods = ROUTE_METHODS[path]
        if method not in allowed_methods:
            return _json_response(
                405,
                {
                    "error": "Method not allowed",
                    "method": method,
                    "allowedMethods": list(allowed_methods),
                },
                cors,
            )

        if path == "/health":
            return _json_response(
                200,
                {
                    "status": "ok",
                    "service": "mistline-backend",
                    "storage": active_store.storage_kind,
                    "timestamp": format_utc_iso(now_fn()),
                },
                cors,
            )

        if path == "/observations" and method == "GET":
            items = active_store.list_observations()
            return _json_response(
                200,
                {
                    "observations": items,
                    "count": len(items),
                    "storage": active_store.storage_kind,
                },
                cors,
            )

        if path == "/observations" and method == "POST":
            payload, body_error = _decode_json_body(event)
            if body_error is not None:
                return _json_response(400, {"error": body_error}, cors)

            cleaned, errors = validate_observation_payload(payload)
            if errors or cleaned is None:
                return _json_response(
                    400,
                    {"error": "Invalid observation payload.", "details": errors},
                    cors,
                )

            observation: dict[str, Any] = {
                "id": str(uuid.uuid4()),
                **cleaned,
                # Assign timestamp and verification status server-side so clients cannot spoof them.
                "createdAt": format_utc_iso(now_fn()),
                "verificationStatus": "unverified",
            }
            saved = active_store.save_observation(observation)
            return _json_response(201, saved, cors)

        if path == "/assess" and method == "GET":
            raw_params = event.get("queryStringParameters")
            query_params = raw_params if isinstance(raw_params, Mapping) else {}
            cleaned_params, errors = validate_assess_params(query_params)
            if errors or cleaned_params is None:
                return _json_response(
                    400,
                    {"error": "Invalid assessment query parameters.", "details": errors},
                    cors,
                )

            observations = active_store.list_observations()
            assessment = assess_area_confidence(
                observations,
                cleaned_params["lat"],
                cleaned_params["lng"],
                now=now_fn(),
                radius_km=cleaned_params["radiusKm"],
                max_age_minutes=cleaned_params["maxAgeMinutes"],
            )
            return _json_response(200, assessment, cors)

        return _json_response(404, {"error": "Not found"}, cors)

    return handler


lambda_handler = create_handler()
