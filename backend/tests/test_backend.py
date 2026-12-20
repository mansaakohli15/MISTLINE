"""Deterministic unit tests for the MISTLINE Python backend."""

from __future__ import annotations

import base64
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import json
import os
import sys
import types
import unittest
from unittest import mock

from backend.confidence import (
    assess_area_confidence,
    format_utc_iso,
    haversine_distance_km,
)
from backend.handler import create_handler
from backend.storage import (
    DynamoDBObservationStore,
    InMemoryObservationStore,
    _from_dynamodb,
    _to_dynamodb,
    create_store_from_env,
)
from backend.validation import validate_assess_params, validate_observation_payload

NOW = datetime(2026, 12, 20, 6, 0, 0, tzinfo=timezone.utc)
TARGET_LAT = 51.5074
TARGET_LNG = -0.1278


def _minutes_ago(minutes: float) -> str:
    return format_utc_iso(NOW - timedelta(minutes=minutes))


def _make_report(**overrides: object) -> dict[str, object]:
    base: dict[str, object] = {
        "id": "obs-1",
        "latitude": TARGET_LAT,
        "longitude": TARGET_LNG,
        "visibilityCategory": "low_visibility",
        "visibilityRange": "50_to_200m",
        "createdAt": _minutes_ago(5),
        "sourceType": "user_submission",
        "verificationStatus": "unverified",
    }
    base.update(overrides)
    return base


def _http_v2_event(
    method: str,
    path: str,
    *,
    query: dict[str, str] | None = None,
    body: object | None = None,
    raw_body: str | None = None,
    headers: dict[str, str] | None = None,
    is_base64: bool = False,
) -> dict[str, object]:
    encoded_body = raw_body if raw_body is not None else (json.dumps(body) if body is not None else None)
    return {
        "rawPath": path,
        "queryStringParameters": query,
        "headers": headers or {},
        "body": encoded_body,
        "isBase64Encoded": is_base64,
        "requestContext": {
            "http": {
                "method": method,
                "path": path,
            }
        },
    }


class TestConfidenceEngine(unittest.TestCase):
    def test_haversine_distance(self) -> None:
        self.assertEqual(haversine_distance_km(TARGET_LAT, TARGET_LNG, TARGET_LAT, TARGET_LNG), 0.0)
        self.assertLess(haversine_distance_km(TARGET_LAT, TARGET_LNG, TARGET_LAT + 0.0045, TARGET_LNG), 1.0)
        self.assertGreater(haversine_distance_km(TARGET_LAT, TARGET_LNG, TARGET_LAT + 0.0135, TARGET_LNG), 1.0)

    def test_no_observations_never_means_clear(self) -> None:
        result = assess_area_confidence([], TARGET_LAT, TARGET_LNG, now=NOW)
        self.assertEqual(result["outcome"], "insufficient_information")
        self.assertFalse(result["corroborationReached"])
        self.assertEqual(result["eligibleReportsCount"], 0)
        self.assertIn("never indicate clear", result["reason"].lower())

    def test_single_low_report_is_insufficient(self) -> None:
        result = assess_area_confidence(
            [_make_report(id="1", reporterId="inst-1")],
            TARGET_LAT,
            TARGET_LNG,
            now=NOW,
        )
        self.assertEqual(result["outcome"], "insufficient_information")
        self.assertFalse(result["corroborationReached"])
        self.assertEqual(result["distinctInstallationsCount"], 1)

    def test_three_distinct_low_confirms_low_visibility(self) -> None:
        reports = [
            _make_report(id="1", reporterId="inst-1", visibilityCategory="low_visibility"),
            _make_report(id="2", reporterId="inst-2", visibilityCategory="low_visibility"),
            _make_report(id="3", reporterId="inst-3", visibilityCategory="low_visibility"),
        ]
        result = assess_area_confidence(reports, TARGET_LAT, TARGET_LNG, now=NOW)
        self.assertEqual(result["outcome"], "low_visibility_confirmed")
        self.assertTrue(result["corroborationReached"])
        self.assertEqual(result["conflictingInstallationsCount"], 0)

    def test_three_distinct_clear_returns_apparently_clear(self) -> None:
        reports = [
            _make_report(id="1", reporterId="inst-1", visibilityCategory="apparently_clear", visibilityRange="over_5km"),
            _make_report(id="2", reporterId="inst-2", visibilityCategory="apparently_clear", visibilityRange="over_5km"),
            _make_report(id="3", reporterId="inst-3", visibilityCategory="apparently_clear", visibilityRange="1_to_5km"),
        ]
        result = assess_area_confidence(reports, TARGET_LAT, TARGET_LNG, now=NOW)
        self.assertEqual(result["outcome"], "apparently_clear")
        self.assertTrue(result["corroborationReached"])
        self.assertEqual(result["conflictingInstallationsCount"], 0)

    def test_repeat_reports_from_same_installation_count_once_latest_wins(self) -> None:
        solo_spam = [
            _make_report(id="1", reporterId="inst-1", visibilityCategory="low_visibility", createdAt=_minutes_ago(12)),
            _make_report(id="2", reporterId="inst-1", visibilityCategory="low_visibility", createdAt=_minutes_ago(6)),
            _make_report(id="3", reporterId="inst-1", visibilityCategory="apparently_clear", createdAt=_minutes_ago(1)),
        ]
        solo_result = assess_area_confidence(solo_spam, TARGET_LAT, TARGET_LNG, now=NOW)
        self.assertEqual(solo_result["outcome"], "insufficient_information")
        self.assertEqual(solo_result["eligibleReportsCount"], 3)
        self.assertEqual(solo_result["distinctInstallationsCount"], 1)
        self.assertEqual(solo_result["duplicateReportsCollapsed"], 2)
        self.assertEqual(solo_result["categoryCounts"]["apparently_clear"], 1)
        self.assertEqual(solo_result["categoryCounts"]["low_visibility"], 0)

        # Extra low reports from inst-1 must not outvote two distinct clear installations.
        anti_brigade = [
            _make_report(id="a", reporterId="inst-1", visibilityCategory="low_visibility", createdAt=_minutes_ago(10)),
            _make_report(id="b", reporterId="inst-1", visibilityCategory="low_visibility", createdAt=_minutes_ago(5)),
            _make_report(id="c", reporterId="inst-1", visibilityCategory="low_visibility", createdAt=_minutes_ago(2)),
            _make_report(id="d", reporterId="inst-2", visibilityCategory="apparently_clear"),
            _make_report(id="e", reporterId="inst-3", visibilityCategory="apparently_clear"),
        ]
        result = assess_area_confidence(anti_brigade, TARGET_LAT, TARGET_LNG, now=NOW)
        self.assertEqual(result["outcome"], "apparently_clear")
        self.assertEqual(result["distinctInstallationsCount"], 3)
        self.assertEqual(result["duplicateReportsCollapsed"], 2)
        self.assertEqual(result["conflictingInstallationsCount"], 1)

    def test_stale_boundary_and_exclusion(self) -> None:
        reports = [
            _make_report(id="1", reporterId="inst-1", createdAt=_minutes_ago(30)),
            _make_report(id="2", reporterId="inst-2", createdAt=_minutes_ago(30.1)),
            _make_report(id="3", reporterId="inst-3", createdAt=_minutes_ago(90)),
        ]
        result = assess_area_confidence(reports, TARGET_LAT, TARGET_LNG, now=NOW)
        self.assertEqual(result["outcome"], "insufficient_information")
        self.assertEqual(result["eligibleReportsCount"], 1)
        self.assertEqual(result["staleExcludedCount"], 2)

    def test_future_naive_and_invalid_timestamps_excluded(self) -> None:
        reports = [
            _make_report(id="1", reporterId="inst-1", createdAt=_minutes_ago(-5)),
            _make_report(id="2", reporterId="inst-2", createdAt="2026-12-20T05:55:00"),  # naive timestamp
            _make_report(id="3", reporterId="inst-3", createdAt="not-a-timestamp"),
            _make_report(id="4", reporterId="inst-4", createdAt=_minutes_ago(4)),
        ]
        result = assess_area_confidence(reports, TARGET_LAT, TARGET_LNG, now=NOW)
        self.assertEqual(result["futureExcludedCount"], 1)
        self.assertEqual(result["invalidTimestampExcludedCount"], 2)
        self.assertEqual(result["eligibleReportsCount"], 1)

    def test_conflicting_reports_and_moderate_in_denominator(self) -> None:
        tie = [
            _make_report(id="1", reporterId="inst-1", visibilityCategory="low_visibility"),
            _make_report(id="2", reporterId="inst-2", visibilityCategory="low_visibility"),
            _make_report(id="3", reporterId="inst-3", visibilityCategory="moderate_visibility"),
            _make_report(id="4", reporterId="inst-4", visibilityCategory="moderate_visibility"),
        ]
        tie_result = assess_area_confidence(tie, TARGET_LAT, TARGET_LNG, now=NOW)
        self.assertEqual(tie_result["outcome"], "insufficient_information")
        self.assertFalse(tie_result["corroborationReached"])
        self.assertEqual(tie_result["conflictingInstallationsCount"], 2)

        moderate_only = [
            _make_report(id="a", reporterId="inst-1", visibilityCategory="moderate_visibility"),
            _make_report(id="b", reporterId="inst-2", visibilityCategory="moderate_visibility"),
            _make_report(id="c", reporterId="inst-3", visibilityCategory="moderate_visibility"),
        ]
        mod_result = assess_area_confidence(moderate_only, TARGET_LAT, TARGET_LNG, now=NOW)
        self.assertEqual(mod_result["outcome"], "insufficient_information")
        self.assertEqual(mod_result["categoryCounts"]["moderate_visibility"], 3)
        self.assertIn("moderate", mod_result["reason"].lower())

        two_low_one_mod = [
            _make_report(id="x", reporterId="inst-1", visibilityCategory="low_visibility"),
            _make_report(id="y", reporterId="inst-2", visibilityCategory="low_visibility"),
            _make_report(id="z", reporterId="inst-3", visibilityCategory="moderate_visibility"),
        ]
        confirm_result = assess_area_confidence(two_low_one_mod, TARGET_LAT, TARGET_LNG, now=NOW)
        self.assertEqual(confirm_result["outcome"], "low_visibility_confirmed")
        self.assertTrue(confirm_result["corroborationReached"])
        self.assertEqual(confirm_result["categoryCounts"]["moderate_visibility"], 1)

    def test_excludes_simulated_and_outside_radius(self) -> None:
        reports = [
            _make_report(id="1", reporterId="inst-1", sourceType="user_submission"),
            _make_report(id="2", reporterId="inst-2", sourceType="simulated"),
            _make_report(id="3", reporterId="inst-3", latitude=TARGET_LAT + 0.015),
        ]
        result = assess_area_confidence(reports, TARGET_LAT, TARGET_LNG, now=NOW)
        self.assertEqual(result["outcome"], "insufficient_information")
        self.assertEqual(result["eligibleReportsCount"], 1)
        self.assertEqual(result["simulatedExcludedCount"], 1)
        self.assertEqual(result["outsideRadiusExcludedCount"], 1)

    def test_legacy_reports_without_reporter_id_do_not_corroborate(self) -> None:
        reports = [
            _make_report(id="1"),
            _make_report(id="2"),
            _make_report(id="3"),
        ]
        result = assess_area_confidence(reports, TARGET_LAT, TARGET_LNG, now=NOW)
        self.assertEqual(result["outcome"], "insufficient_information")
        self.assertEqual(result["eligibleReportsCount"], 3)
        self.assertEqual(result["distinctInstallationsCount"], 0)
        self.assertEqual(result["unattributedReportsCount"], 3)


class TestValidation(unittest.TestCase):
    def test_valid_observation_payload(self) -> None:
        cleaned, errors = validate_observation_payload(
            {
                "latitude": 51.5074,
                "longitude": -0.1278,
                "visibilityCategory": "low_visibility",
                "visibilityRange": "50_to_200m",
                "description": "  Heavy bank by the bridge  ",
                "reporterId": "  inst-abc  ",
            }
        )
        self.assertEqual(errors, [])
        assert cleaned is not None
        self.assertEqual(cleaned["description"], "Heavy bank by the bridge")
        self.assertEqual(cleaned["reporterId"], "inst-abc")
        self.assertEqual(cleaned["sourceType"], "user_submission")

    def test_rejects_invalid_observation_fields(self) -> None:
        _, errors = validate_observation_payload(
            {
                "latitude": True,
                "longitude": 181,
                "visibilityCategory": "foggy",
                "visibilityRange": "huge",
                "description": "x" * 281,
                "sourceType": "unknown",
            }
        )
        self.assertGreaterEqual(len(errors), 6)

        _, non_object_errors = validate_observation_payload(["not", "an", "object"])
        self.assertEqual(len(non_object_errors), 1)

    def test_validate_assess_params(self) -> None:
        params, errors = validate_assess_params({"lat": "51.5", "lng": "-0.12"})
        self.assertEqual(errors, [])
        assert params is not None
        self.assertEqual(params["radiusKm"], 1.0)
        self.assertEqual(params["maxAgeMinutes"], 30.0)

        _, bad_errors = validate_assess_params(
            {"lat": "99", "lng": "nan", "radiusKm": "0", "maxAgeMinutes": "2000"}
        )
        self.assertEqual(len(bad_errors), 4)


class TestStorageAndApi(unittest.TestCase):
    def setUp(self) -> None:
        self.store = InMemoryObservationStore()
        self.current_time = NOW
        self.handler = create_handler(
            store=self.store,
            allowed_origins=("http://localhost:5173",),
            clock=lambda: self.current_time,
        )

    def test_in_memory_store_copies_data(self) -> None:
        saved = self.store.save_observation(_make_report(id="1"))
        saved["visibilityCategory"] = "apparently_clear"
        listed = self.store.list_observations()
        self.assertEqual(listed[0]["visibilityCategory"], "low_visibility")

    def test_health_and_cors_preflight(self) -> None:
        health = self.handler(
            _http_v2_event("GET", "/health", headers={"Origin": "http://localhost:5173"})
        )
        self.assertEqual(health["statusCode"], 200)
        self.assertEqual(health["headers"]["Access-Control-Allow-Origin"], "http://localhost:5173")
        payload = json.loads(health["body"])
        self.assertEqual(payload["status"], "ok")
        self.assertEqual(payload["storage"], "in_memory")

        preflight = self.handler(
            _http_v2_event("OPTIONS", "/observations", headers={"origin": "http://localhost:5173"})
        )
        self.assertEqual(preflight["statusCode"], 204)
        self.assertIn("POST", preflight["headers"]["Access-Control-Allow-Methods"])

    def test_post_get_and_assess_lifecycle(self) -> None:
        empty_assess = self.handler(
            _http_v2_event("GET", "/assess", query={"lat": str(TARGET_LAT), "lng": str(TARGET_LNG)})
        )
        self.assertEqual(empty_assess["statusCode"], 200)
        self.assertEqual(json.loads(empty_assess["body"])["outcome"], "insufficient_information")

        for idx in range(3):
            res = self.handler(
                _http_v2_event(
                    "POST",
                    "/observations",
                    body={
                        "latitude": TARGET_LAT,
                        "longitude": TARGET_LNG,
                        "visibilityCategory": "low_visibility",
                        "visibilityRange": "50_to_200m",
                        "reporterId": f"inst-{idx}",
                        # Attempted spoofing must be overridden by the server.
                        "verificationStatus": "corroborated",
                    },
                )
            )
            self.assertEqual(res["statusCode"], 201)
            created = json.loads(res["body"])
            self.assertEqual(created["verificationStatus"], "unverified")
            self.assertEqual(created["createdAt"], format_utc_iso(NOW))

        listed = self.handler(_http_v2_event("GET", "/observations"))
        self.assertEqual(listed["statusCode"], 200)
        listed_body = json.loads(listed["body"])
        self.assertEqual(listed_body["count"], 3)

        # Advance time 10 minutes: reports stay eligible and confirm low visibility.
        self.current_time = NOW + timedelta(minutes=10)
        confirmed = self.handler(
            _http_v2_event("GET", "/assess", query={"lat": str(TARGET_LAT), "lng": str(TARGET_LNG)})
        )
        self.assertEqual(confirmed["statusCode"], 200)
        confirmed_body = json.loads(confirmed["body"])
        self.assertEqual(confirmed_body["outcome"], "low_visibility_confirmed")
        self.assertEqual(confirmed_body["distinctInstallationsCount"], 3)

        # Advance time past 30 minutes: all 3 become stale and excluded.
        self.current_time = NOW + timedelta(minutes=31)
        stale = self.handler(
            _http_v2_event("GET", "/assess", query={"lat": str(TARGET_LAT), "lng": str(TARGET_LNG)})
        )
        stale_body = json.loads(stale["body"])
        self.assertEqual(stale_body["outcome"], "insufficient_information")
        self.assertEqual(stale_body["staleExcludedCount"], 3)

    def test_base64_and_error_responses(self) -> None:
        raw_json = json.dumps(
            {
                "latitude": TARGET_LAT,
                "longitude": TARGET_LNG,
                "visibilityCategory": "apparently_clear",
                "visibilityRange": "over_5km",
                "sourceType": "user_submission",
                "reporterId": "inst-user",
            }
        )
        encoded = base64.b64encode(raw_json.encode("utf-8")).decode("ascii")
        b64_res = self.handler(
            _http_v2_event("POST", "/observations", raw_body=encoded, is_base64=True)
        )
        self.assertEqual(b64_res["statusCode"], 201)

        bad_json = self.handler(_http_v2_event("POST", "/observations", raw_body="{bad json"))
        self.assertEqual(bad_json["statusCode"], 400)

        bad_b64 = self.handler(
            _http_v2_event("POST", "/observations", raw_body="!!!not-base64!!!", is_base64=True)
        )
        self.assertEqual(bad_b64["statusCode"], 400)

        bad_assess = self.handler(_http_v2_event("GET", "/assess", query={"lat": "200"}))
        self.assertEqual(bad_assess["statusCode"], 400)

        not_found = self.handler(_http_v2_event("GET", "/unknown"))
        self.assertEqual(not_found["statusCode"], 404)

        wrong_method = self.handler(_http_v2_event("POST", "/health"))
        self.assertEqual(wrong_method["statusCode"], 405)

    def test_rejects_simulated_and_station_submissions(self) -> None:
        for disallowed in ("simulated", "station"):
            res = self.handler(
                _http_v2_event(
                    "POST",
                    "/observations",
                    body={
                        "latitude": TARGET_LAT,
                        "longitude": TARGET_LNG,
                        "visibilityCategory": "low_visibility",
                        "visibilityRange": "50_to_200m",
                        "sourceType": disallowed,
                        "reporterId": "inst-1",
                    },
                )
            )
            self.assertEqual(res["statusCode"], 400)
            payload = json.loads(res["body"])
            self.assertIn("sourceType", " ".join(payload["details"]))

        # Default (omitted sourceType) still succeeds as user_submission.
        ok = self.handler(
            _http_v2_event(
                "POST",
                "/observations",
                body={
                    "latitude": TARGET_LAT,
                    "longitude": TARGET_LNG,
                    "visibilityCategory": "low_visibility",
                    "visibilityRange": "50_to_200m",
                    "reporterId": "inst-1",
                },
            )
        )
        self.assertEqual(ok["statusCode"], 201)
        created = json.loads(ok["body"])
        self.assertEqual(created["sourceType"], "user_submission")
        self.assertEqual(created["verificationStatus"], "unverified")
        self.assertEqual(created["createdAt"], format_utc_iso(NOW))
        self.assertTrue(created["id"])

    def test_cors_omits_origin_for_disallowed_or_missing_origin(self) -> None:
        disallowed_get = self.handler(
            _http_v2_event("GET", "/health", headers={"Origin": "https://untrusted.example"})
        )
        self.assertEqual(disallowed_get["statusCode"], 200)
        self.assertNotIn("Access-Control-Allow-Origin", disallowed_get["headers"])
        self.assertEqual(disallowed_get["headers"]["Vary"], "Origin")

        disallowed_options = self.handler(
            _http_v2_event("OPTIONS", "/observations", headers={"origin": "https://untrusted.example"})
        )
        self.assertEqual(disallowed_options["statusCode"], 204)
        self.assertNotIn("Access-Control-Allow-Origin", disallowed_options["headers"])

        no_origin = self.handler(_http_v2_event("GET", "/health"))
        self.assertEqual(no_origin["statusCode"], 200)
        self.assertNotIn("Access-Control-Allow-Origin", no_origin["headers"])

        # Local dev defaults must still allow localhost and 127.0.0.1 Vite origins.
        default_handler = create_handler(store=self.store, clock=lambda: self.current_time)
        for local_origin in ("http://localhost:5173", "http://127.0.0.1:5173"):
            local_res = default_handler(
                _http_v2_event("GET", "/health", headers={"Origin": local_origin})
            )
            self.assertEqual(local_res["headers"]["Access-Control-Allow-Origin"], local_origin)

    def test_api_gateway_v1_event_shape(self) -> None:
        res = self.handler({"httpMethod": "GET", "path": "/health/"})
        self.assertEqual(res["statusCode"], 200)


class _FakeDynamoTable:
    def __init__(self, pages: list[dict[str, object]] | None = None) -> None:
        self.items_written: list[dict[str, object]] = []
        self.scan_calls: list[dict[str, object]] = []
        self._pages = pages if pages is not None else [{"Items": []}]
        self.error_on_put: Exception | None = None
        self.error_on_scan: Exception | None = None

    def put_item(self, *, Item: dict[str, object]) -> dict[str, object]:
        if self.error_on_put:
            raise self.error_on_put
        self.items_written.append(Item)
        return {"ResponseMetadata": {"HTTPStatusCode": 200}}

    def scan(self, **kwargs: object) -> dict[str, object]:
        if self.error_on_scan:
            raise self.error_on_scan
        self.scan_calls.append(kwargs)
        index = len(self.scan_calls) - 1
        return self._pages[index]


def _make_fake_boto3(fake_table: _FakeDynamoTable) -> tuple[types.ModuleType, dict[str, object]]:
    captured: dict[str, object] = {}

    class _FakeResource:
        def Table(self, table_name: str) -> _FakeDynamoTable:  # noqa: N802
            captured["table_name"] = table_name
            return fake_table

    module = types.ModuleType("boto3")

    def resource(service_name: str, region_name: str | None = None) -> _FakeResource:
        captured["service_name"] = service_name
        captured["region_name"] = region_name
        return _FakeResource()

    module.resource = resource  # type: ignore[attr-defined]
    return module, captured


class TestDynamoDBStoreAndFactory(unittest.TestCase):
    def test_decimal_round_trip_helpers(self) -> None:
        raw = {
            "latitude": 51.5074,
            "longitude": -0.1278,
            "whole": 10.0,
            "count": 3,
            "nested": [{"val": 1.25}, "text", None],
        }
        encoded = _to_dynamodb(raw)
        self.assertIsInstance(encoded["latitude"], Decimal)
        self.assertIsInstance(encoded["longitude"], Decimal)
        self.assertIsInstance(encoded["nested"][0]["val"], Decimal)
        self.assertEqual(encoded["count"], 3)

        decoded = _from_dynamodb(encoded)
        self.assertEqual(decoded["latitude"], 51.5074)
        self.assertEqual(decoded["longitude"], -0.1278)
        self.assertEqual(decoded["whole"], 10)
        self.assertEqual(decoded["nested"][0]["val"], 1.25)
        self.assertIsInstance(json.dumps(decoded), str)

    def test_put_item_serializes_decimals_and_isolates_return_value(self) -> None:
        fake_table = _FakeDynamoTable()
        fake_boto3, captured = _make_fake_boto3(fake_table)

        with mock.patch.dict(sys.modules, {"boto3": fake_boto3}):
            store = DynamoDBObservationStore("mistline-obs-test", region_name="us-east-1")

        self.assertEqual(store.storage_kind, "dynamodb")
        self.assertEqual(captured["service_name"], "dynamodb")
        self.assertEqual(captured["region_name"], "us-east-1")
        self.assertEqual(captured["table_name"], "mistline-obs-test")

        obs = _make_report(id="dyn-1", latitude=51.5074, longitude=-0.1278, reporterId="inst-1")
        saved = store.save_observation(obs)
        saved["visibilityCategory"] = "apparently_clear"

        self.assertEqual(len(fake_table.items_written), 1)
        written = fake_table.items_written[0]
        self.assertIsInstance(written["latitude"], Decimal)
        self.assertIsInstance(written["longitude"], Decimal)
        self.assertEqual(written["visibilityCategory"], "low_visibility")

    def test_scan_handles_pagination_empty_table_and_sorting(self) -> None:
        empty_table = _FakeDynamoTable(pages=[{"Items": []}])
        fake_boto3, _ = _make_fake_boto3(empty_table)
        with mock.patch.dict(sys.modules, {"boto3": fake_boto3}):
            empty_store = DynamoDBObservationStore("mistline-obs-empty")
        self.assertEqual(empty_store.list_observations(), [])

        older = _make_report(
            id="obs-old",
            latitude=Decimal("51.5074"),
            longitude=Decimal("-0.1278"),
            createdAt=_minutes_ago(20),
        )
        newer = _make_report(
            id="obs-new",
            latitude=Decimal("51.5100"),
            longitude=Decimal("-0.1200"),
            createdAt=_minutes_ago(2),
        )
        paged_table = _FakeDynamoTable(
            pages=[
                {"Items": [older], "LastEvaluatedKey": {"id": "obs-old"}},
                {"Items": [newer]},
            ]
        )
        paged_boto3, _ = _make_fake_boto3(paged_table)
        with mock.patch.dict(sys.modules, {"boto3": paged_boto3}):
            paged_store = DynamoDBObservationStore("mistline-obs-paged")

        results = paged_store.list_observations()
        self.assertEqual(len(paged_table.scan_calls), 2)
        self.assertEqual(paged_table.scan_calls[0], {})
        self.assertEqual(paged_table.scan_calls[1], {"ExclusiveStartKey": {"id": "obs-old"}})
        self.assertEqual([item["id"] for item in results], ["obs-new", "obs-old"])
        self.assertIsInstance(results[0]["latitude"], float)
        self.assertIsInstance(json.dumps(results), str)

    def test_dynamodb_validation_and_error_propagation(self) -> None:
        with self.assertRaises(ValueError):
            DynamoDBObservationStore("   ")

        failing_table = _FakeDynamoTable()
        failing_table.error_on_put = RuntimeError("DynamoDB write failed")
        failing_table.error_on_scan = RuntimeError("DynamoDB scan failed")
        fake_boto3, _ = _make_fake_boto3(failing_table)

        with mock.patch.dict(sys.modules, {"boto3": fake_boto3}):
            store = DynamoDBObservationStore("mistline-obs-err")

        with self.assertRaisesRegex(RuntimeError, "write failed"):
            store.save_observation(_make_report(id="err-1"))
        with self.assertRaisesRegex(RuntimeError, "scan failed"):
            store.list_observations()

    def test_create_store_from_env_fail_fast_in_lambda(self) -> None:
        with mock.patch.dict(os.environ, {}, clear=True):
            store = create_store_from_env()
            self.assertIsInstance(store, InMemoryObservationStore)

        with mock.patch.dict(os.environ, {"AWS_LAMBDA_FUNCTION_NAME": "mistline-api"}, clear=True):
            with self.assertRaisesRegex(RuntimeError, "OBSERVATIONS_TABLE"):
                create_store_from_env()

        with mock.patch.dict(
            os.environ,
            {"AWS_LAMBDA_FUNCTION_NAME": "mistline-api", "OBSERVATIONS_TABLE": "   "},
            clear=True,
        ):
            with self.assertRaisesRegex(RuntimeError, "OBSERVATIONS_TABLE"):
                create_store_from_env()

        fake_table = _FakeDynamoTable()
        fake_boto3, captured = _make_fake_boto3(fake_table)
        with (
            mock.patch.dict(
                os.environ,
                {
                    "AWS_LAMBDA_FUNCTION_NAME": "mistline-api",
                    "OBSERVATIONS_TABLE": "mistline-prod",
                    "AWS_REGION": "ap-south-1",
                },
                clear=True,
            ),
            mock.patch.dict(sys.modules, {"boto3": fake_boto3}),
        ):
            prod_store = create_store_from_env()
            self.assertIsInstance(prod_store, DynamoDBObservationStore)
            self.assertEqual(captured["table_name"], "mistline-prod")
            self.assertEqual(captured["region_name"], "ap-south-1")


if __name__ == "__main__":
    unittest.main()
