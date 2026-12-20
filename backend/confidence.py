"""Pure, framework-free confidence engine matching src/utils/confidenceEngine.ts."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import math
from typing import Any, Mapping, Sequence

ASSESSMENT_RADIUS_KM = 1.0
ASSESSMENT_MAX_AGE_MINUTES = 30
MIN_DISTINCT_INSTALLATIONS = 3
EARTH_RADIUS_KM = 6371.0

VALID_OUTCOMES = (
    "low_visibility_confirmed",
    "apparently_clear",
    "insufficient_information",
)


def haversine_distance_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Return great-circle distance in kilometres between two WGS84 points."""
    d_lat = math.radians(lat2 - lat1)
    d_lng = math.radians(lng2 - lng1)
    r_lat1 = math.radians(lat1)
    r_lat2 = math.radians(lat2)

    sin_half_lat = math.sin(d_lat / 2.0)
    sin_half_lng = math.sin(d_lng / 2.0)
    h = sin_half_lat * sin_half_lat + math.cos(r_lat1) * math.cos(r_lat2) * sin_half_lng * sin_half_lng

    # Clamp protects atan2/sqrt from floating-point rounding slightly past 1 at antipodes.
    clamped = min(1.0, max(0.0, h))
    return 2.0 * EARTH_RADIUS_KM * math.atan2(math.sqrt(clamped), math.sqrt(1.0 - clamped))


def parse_iso_timestamp(value: Any) -> datetime | None:
    """Parse a timezone-aware ISO-8601 timestamp into UTC, or return None if invalid."""
    if not isinstance(value, str):
        return None
    text = value.strip()
    if not text:
        return None
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return None
    # Reject naive timestamps because a server has no safe assumption about the reporter's timezone.
    if parsed.tzinfo is None:
        return None
    return parsed.astimezone(timezone.utc)


def format_utc_iso(dt: datetime) -> str:
    """Format a UTC datetime with millisecond precision and trailing Z to match JS toISOString()."""
    utc = dt.astimezone(timezone.utc)
    ms = utc.microsecond // 1000
    return f"{utc.strftime('%Y-%m-%dT%H:%M:%S')}.{ms:03d}Z"


def _plural(count: int, singular: str, plural_form: str | None = None) -> str:
    if count == 1:
        return f"{count} {singular}"
    return f"{count} {plural_form or singular + 's'}"


def _meets_two_thirds(agreeing: int, total: int) -> bool:
    # Integer math avoids floating-point drift at the exact 2/3 threshold.
    return total > 0 and agreeing * 3 >= total * 2


def assess_area_confidence(
    observations: Sequence[Mapping[str, Any]],
    target_lat: float,
    target_lng: float,
    *,
    now: datetime | None = None,
    radius_km: float = ASSESSMENT_RADIUS_KM,
    max_age_minutes: float = ASSESSMENT_MAX_AGE_MINUTES,
    min_installations: int = MIN_DISTINCT_INSTALLATIONS,
) -> dict[str, Any]:
    """Evaluate local visibility using the same conservative rules as the TypeScript engine."""
    now_dt = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    max_age = timedelta(minutes=max_age_minutes)

    simulated_excluded = 0
    invalid_ts_excluded = 0
    future_excluded = 0
    outside_radius_excluded = 0
    stale_excluded = 0
    unattributed_count = 0
    latest_eligible_dt: datetime | None = None

    eligible_category_counts = {
        "low_visibility": 0,
        "moderate_visibility": 0,
        "apparently_clear": 0,
    }
    latest_by_reporter: dict[str, tuple[Mapping[str, Any], datetime]] = {}

    for obs in observations:
        if obs.get("sourceType") == "simulated":
            simulated_excluded += 1
            continue

        reported_dt = parse_iso_timestamp(obs.get("createdAt"))
        if reported_dt is None:
            invalid_ts_excluded += 1
            continue

        if reported_dt > now_dt:
            future_excluded += 1
            continue

        lat = obs.get("latitude")
        lng = obs.get("longitude")
        if (
            isinstance(lat, bool)
            or isinstance(lng, bool)
            or not isinstance(lat, (int, float))
            or not isinstance(lng, (int, float))
            or not math.isfinite(lat)
            or not math.isfinite(lng)
        ):
            invalid_ts_excluded += 1
            continue

        distance_km = haversine_distance_km(target_lat, target_lng, float(lat), float(lng))
        if distance_km > radius_km:
            outside_radius_excluded += 1
            continue

        if now_dt - reported_dt > max_age:
            stale_excluded += 1
            continue

        category = obs.get("visibilityCategory")
        if category not in eligible_category_counts:
            invalid_ts_excluded += 1
            continue

        eligible_category_counts[category] += 1
        if latest_eligible_dt is None or reported_dt > latest_eligible_dt:
            latest_eligible_dt = reported_dt

        raw_reporter_id = obs.get("reporterId")
        reporter_id = raw_reporter_id.strip() if isinstance(raw_reporter_id, str) else ""
        if not reporter_id:
            # Legacy reports without an installation ID stay visible but cannot corroborate each other.
            unattributed_count += 1
            continue

        existing = latest_by_reporter.get(reporter_id)
        obs_id = str(obs.get("id", ""))
        existing_id = str(existing[0].get("id", "")) if existing else ""
        if existing is None or reported_dt > existing[1] or (
            reported_dt == existing[1] and obs_id > existing_id
        ):
            latest_by_reporter[reporter_id] = (obs, reported_dt)

    eligible_reports_count = sum(eligible_category_counts.values())

    category_counts = {
        "low_visibility": 0,
        "moderate_visibility": 0,
        "apparently_clear": 0,
    }
    for obs, _ in latest_by_reporter.values():
        category_counts[obs["visibilityCategory"]] += 1

    distinct_installations = len(latest_by_reporter)
    attributed_eligible = eligible_reports_count - unattributed_count
    duplicate_collapsed = max(0, attributed_eligible - distinct_installations)

    low_count = category_counts["low_visibility"]
    moderate_count = category_counts["moderate_visibility"]
    clear_count = category_counts["apparently_clear"]

    max_votes = max(low_count, moderate_count, clear_count)
    conflicting_installations = distinct_installations - max_votes if distinct_installations > 0 else 0

    outcome = "insufficient_information"
    corroboration_reached = False
    radius_label = int(radius_km) if float(radius_km).is_integer() else radius_km
    age_label = int(max_age_minutes) if float(max_age_minutes).is_integer() else max_age_minutes

    if eligible_reports_count == 0:
        if stale_excluded > 0:
            reason = (
                f"No fresh eligible reports within {radius_label} km "
                f"({_plural(stale_excluded, 'stale report')} excluded). "
                "Missing reports never indicate clear conditions."
            )
        else:
            reason = (
                f"No eligible reports within {radius_label} km in the last {age_label} minutes. "
                "Missing reports never indicate clear conditions."
            )
    elif distinct_installations < min_installations:
        reason = (
            f"Only {_plural(distinct_installations, 'distinct installation')} reported within "
            f"{radius_label} km; at least {min_installations} are required for corroboration."
        )
    elif _meets_two_thirds(low_count, distinct_installations):
        outcome = "low_visibility_confirmed"
        corroboration_reached = True
        reason = (
            f"{low_count} of {distinct_installations} distinct installations agree on "
            "low visibility (meets the 2/3 threshold)."
        )
    elif _meets_two_thirds(clear_count, distinct_installations):
        outcome = "apparently_clear"
        corroboration_reached = True
        reason = (
            f"{clear_count} of {distinct_installations} distinct installations agree on "
            "apparently clear conditions (meets the 2/3 threshold)."
        )
    elif moderate_count > 0 and low_count == 0 and clear_count == 0:
        reason = (
            f"{_plural(moderate_count, 'distinct installation')} reported moderate visibility only. "
            "Moderate reports remain visible as evidence and cannot confirm clear or low visibility."
        )
    elif _meets_two_thirds(moderate_count, distinct_installations):
        reason = (
            f"{moderate_count} of {distinct_installations} distinct installations reported moderate visibility, "
            "which cannot automatically confirm clear or low visibility."
        )
    else:
        reason = (
            f"Reports disagree ({low_count} low, {moderate_count} moderate, {clear_count} clear across "
            f"{distinct_installations} installations); none meets the 2/3 agreement threshold."
        )

    notes: list[str] = []
    if duplicate_collapsed > 0:
        notes.append(
            f"{_plural(duplicate_collapsed, 'repeat report')} from the same installation "
            "collapsed so each installation votes once."
        )
    if unattributed_count > 0:
        notes.append(
            f"{_plural(unattributed_count, 'legacy report')} without a reporter installation ID "
            "excluded from independent corroboration counts."
        )
    if simulated_excluded > 0:
        notes.append(
            f"{_plural(simulated_excluded, 'simulated report')} excluded from real-world assessment."
        )
    if future_excluded > 0 or invalid_ts_excluded > 0:
        parts: list[str] = []
        if future_excluded > 0:
            parts.append(f"{future_excluded} future")
        if invalid_ts_excluded > 0:
            parts.append(f"{invalid_ts_excluded} invalid")
        notes.append(f"Excluded timestamps: {', '.join(parts)}.")
    if moderate_count > 0 and corroboration_reached:
        notes.append(
            f"{_plural(moderate_count, 'moderate visibility report')} kept visible as non-confirming evidence."
        )

    return {
        "outcome": outcome,
        "targetLocation": {"lat": float(target_lat), "lng": float(target_lng)},
        "radiusKm": radius_km,
        "maxAgeMinutes": max_age_minutes,
        "assessedAt": format_utc_iso(now_dt),
        "corroborationReached": corroboration_reached,
        "minimumInstallations": min_installations,
        "eligibleReportsCount": eligible_reports_count,
        "distinctInstallationsCount": distinct_installations,
        "duplicateReportsCollapsed": duplicate_collapsed,
        "unattributedReportsCount": unattributed_count,
        "staleExcludedCount": stale_excluded,
        "futureExcludedCount": future_excluded,
        "invalidTimestampExcludedCount": invalid_ts_excluded,
        "outsideRadiusExcludedCount": outside_radius_excluded,
        "simulatedExcludedCount": simulated_excluded,
        "conflictingInstallationsCount": conflicting_installations,
        "categoryCounts": category_counts,
        "eligibleCategoryCounts": eligible_category_counts,
        "latestEligibleAt": format_utc_iso(latest_eligible_dt) if latest_eligible_dt else None,
        "reason": reason,
        "notes": notes,
    }
