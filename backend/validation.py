"""Input validation for observation submissions and assessment query parameters."""

from __future__ import annotations

import math
from typing import Any, Mapping

from backend.confidence import ASSESSMENT_MAX_AGE_MINUTES, ASSESSMENT_RADIUS_KM

VALID_CATEGORIES = frozenset(
    {
        "low_visibility",
        "moderate_visibility",
        "apparently_clear",
    }
)

VALID_RANGES = frozenset(
    {
        "under_50m",
        "50_to_200m",
        "200_to_500m",
        "500_to_1000m",
        "1_to_5km",
        "over_5km",
    }
)

ALLOWED_SUBMISSION_SOURCE_TYPES = frozenset({"user_submission"})

MAX_DESCRIPTION_LENGTH = 280
MAX_REPORTER_ID_LENGTH = 128


def _parse_finite_number(value: Any) -> float | None:
    # bool is a subclass of int in Python, so reject it explicitly.
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        num = float(value)
    elif isinstance(value, str):
        text = value.strip()
        if not text:
            return None
        try:
            num = float(text)
        except ValueError:
            return None
    else:
        return None
    return num if math.isfinite(num) else None


def validate_observation_payload(payload: Any) -> tuple[dict[str, Any] | None, list[str]]:
    """Validate a POST /observations body and return (cleaned_fields, errors)."""
    if not isinstance(payload, dict):
        return None, ["Request body must be a JSON object."]

    errors: list[str] = []

    lat = _parse_finite_number(payload.get("latitude"))
    if lat is None or lat < -90.0 or lat > 90.0:
        errors.append("latitude must be a finite number between -90 and 90.")

    lng = _parse_finite_number(payload.get("longitude"))
    if lng is None or lng < -180.0 or lng > 180.0:
        errors.append("longitude must be a finite number between -180 and 180.")

    category = payload.get("visibilityCategory")
    if not isinstance(category, str) or category not in VALID_CATEGORIES:
        allowed = ", ".join(sorted(VALID_CATEGORIES))
        errors.append(f"visibilityCategory must be one of: {allowed}.")

    visibility_range = payload.get("visibilityRange")
    if not isinstance(visibility_range, str) or visibility_range not in VALID_RANGES:
        allowed = ", ".join(sorted(VALID_RANGES))
        errors.append(f"visibilityRange must be one of: {allowed}.")

    description = payload.get("description")
    cleaned_description: str | None = None
    if description is not None:
        if not isinstance(description, str):
            errors.append("description must be a string when provided.")
        else:
            trimmed = description.strip()
            if len(trimmed) > MAX_DESCRIPTION_LENGTH:
                errors.append(f"description must be {MAX_DESCRIPTION_LENGTH} characters or fewer.")
            elif trimmed:
                cleaned_description = trimmed

    source_type = payload.get("sourceType", "user_submission")
    if not isinstance(source_type, str) or source_type not in ALLOWED_SUBMISSION_SOURCE_TYPES:
        errors.append("sourceType must be 'user_submission' when submitting an observation.")

    reporter_id = payload.get("reporterId")
    cleaned_reporter_id: str | None = None
    if reporter_id is not None:
        if not isinstance(reporter_id, str):
            errors.append("reporterId must be a string when provided.")
        else:
            trimmed_id = reporter_id.strip()
            if len(trimmed_id) > MAX_REPORTER_ID_LENGTH:
                errors.append(f"reporterId must be {MAX_REPORTER_ID_LENGTH} characters or fewer.")
            elif trimmed_id:
                cleaned_reporter_id = trimmed_id

    if errors:
        return None, errors

    cleaned: dict[str, Any] = {
        "latitude": lat,
        "longitude": lng,
        "visibilityCategory": category,
        "visibilityRange": visibility_range,
        "sourceType": source_type,
    }
    if cleaned_description is not None:
        cleaned["description"] = cleaned_description
    if cleaned_reporter_id is not None:
        cleaned["reporterId"] = cleaned_reporter_id
    return cleaned, []


def validate_assess_params(params: Mapping[str, str] | None) -> tuple[dict[str, float] | None, list[str]]:
    """Validate query parameters for GET /assess."""
    query = params or {}
    errors: list[str] = []

    lat = _parse_finite_number(query.get("lat"))
    if lat is None or lat < -90.0 or lat > 90.0:
        errors.append("Query parameter 'lat' must be a finite number between -90 and 90.")

    lng = _parse_finite_number(query.get("lng"))
    if lng is None or lng < -180.0 or lng > 180.0:
        errors.append("Query parameter 'lng' must be a finite number between -180 and 180.")

    radius_km = ASSESSMENT_RADIUS_KM
    if "radiusKm" in query and query["radiusKm"].strip() != "":
        parsed_radius = _parse_finite_number(query["radiusKm"])
        if parsed_radius is None or parsed_radius <= 0 or parsed_radius > 50:
            errors.append("Query parameter 'radiusKm' must be greater than 0 and at most 50.")
        else:
            radius_km = parsed_radius

    max_age_minutes = float(ASSESSMENT_MAX_AGE_MINUTES)
    if "maxAgeMinutes" in query and query["maxAgeMinutes"].strip() != "":
        parsed_age = _parse_finite_number(query["maxAgeMinutes"])
        if parsed_age is None or parsed_age <= 0 or parsed_age > 1440:
            errors.append("Query parameter 'maxAgeMinutes' must be greater than 0 and at most 1440.")
        else:
            max_age_minutes = parsed_age

    if errors:
        return None, errors

    return {
        "lat": float(lat),  # type: ignore[arg-type]
        "lng": float(lng),  # type: ignore[arg-type]
        "radiusKm": radius_km,
        "maxAgeMinutes": max_age_minutes,
    }, []
