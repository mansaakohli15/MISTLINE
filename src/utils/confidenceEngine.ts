import type {
  AreaAssessment,
  AssessmentOutcome,
  CategoryCounts,
  Coordinates,
  FogObservation,
} from '../types/mistline';

export const ASSESSMENT_RADIUS_KM = 1;
export const ASSESSMENT_MAX_AGE_MINUTES = 30;
export const MIN_DISTINCT_INSTALLATIONS = 3;

const EARTH_RADIUS_KM = 6371;
const MS_PER_MINUTE = 60_000;

export interface AssessmentOptions {
  nowMs?: number;
  radiusKm?: number;
  maxAgeMinutes?: number;
  minInstallations?: number;
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Great-circle distance in kilometres using the Haversine formula. */
export function haversineDistanceKm(a: Coordinates, b: Coordinates): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinHalfLat = Math.sin(dLat / 2);
  const sinHalfLng = Math.sin(dLng / 2);
  const h =
    sinHalfLat * sinHalfLat +
    Math.cos(lat1) * Math.cos(lat2) * sinHalfLng * sinHalfLng;

  // Clamp prevents floating-point rounding slightly above 1 from yielding NaN at antipodal points.
  const clamped = Math.min(1, Math.max(0, h));
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(clamped), Math.sqrt(1 - clamped));
}

function emptyCategoryCounts(): CategoryCounts {
  return {
    low_visibility: 0,
    moderate_visibility: 0,
    apparently_clear: 0,
  };
}

function plural(count: number, singular: string, pluralForm?: string): string {
  return `${count} ${count === 1 ? singular : (pluralForm ?? `${singular}s`)}`;
}

// Exact integer comparison avoids floating-point drift on the two-thirds boundary (e.g. 2/3).
function meetsTwoThirds(agreeing: number, total: number): boolean {
  return total > 0 && agreeing * 3 >= total * 2;
}

function evaluateObservations(
  observations: readonly FogObservation[],
  targetLocation: Coordinates,
  options: AssessmentOptions,
  allowSimulatedOnly: boolean,
): AreaAssessment {
  const nowMs = options.nowMs ?? Date.now();
  const radiusKm = options.radiusKm ?? ASSESSMENT_RADIUS_KM;
  const maxAgeMinutes = options.maxAgeMinutes ?? ASSESSMENT_MAX_AGE_MINUTES;
  const minInstallations = options.minInstallations ?? MIN_DISTINCT_INSTALLATIONS;
  const maxAgeMs = maxAgeMinutes * MS_PER_MINUTE;

  let simulatedExcludedCount = 0;
  let invalidTimestampExcludedCount = 0;
  let futureExcludedCount = 0;
  let outsideRadiusExcludedCount = 0;
  let staleExcludedCount = 0;
  let unattributedReportsCount = 0;
  let latestEligibleMs: number | null = null;

  const eligibleCategoryCounts = emptyCategoryCounts();
  const latestByReporter = new Map<string, { obs: FogObservation; ts: number }>();

  for (const obs of observations) {
    if (obs.sourceType === 'simulated' && !allowSimulatedOnly) {
      simulatedExcludedCount += 1;
      continue;
    }

    const reportedMs = Date.parse(obs.createdAt);
    if (Number.isNaN(reportedMs)) {
      invalidTimestampExcludedCount += 1;
      continue;
    }

    if (reportedMs > nowMs) {
      futureExcludedCount += 1;
      continue;
    }

    const distanceKm = haversineDistanceKm(targetLocation, {
      lat: obs.latitude,
      lng: obs.longitude,
    });
    if (distanceKm > radiusKm) {
      outsideRadiusExcludedCount += 1;
      continue;
    }

    if (nowMs - reportedMs > maxAgeMs) {
      staleExcludedCount += 1;
      continue;
    }

    eligibleCategoryCounts[obs.visibilityCategory] += 1;
    if (latestEligibleMs === null || reportedMs > latestEligibleMs) {
      latestEligibleMs = reportedMs;
    }

    const reporterId = obs.reporterId?.trim();
    if (!reporterId) {
      // Legacy reports without an installation ID stay visible as evidence but cannot corroborate each other.
      unattributedReportsCount += 1;
      continue;
    }

    const existing = latestByReporter.get(reporterId);
    // Keeping only each installation's latest eligible report prevents repeat posts from multiplying its vote.
    if (!existing || reportedMs > existing.ts || (reportedMs === existing.ts && obs.id > existing.obs.id)) {
      latestByReporter.set(reporterId, { obs, ts: reportedMs });
    }
  }

  const eligibleReportsCount =
    eligibleCategoryCounts.low_visibility +
    eligibleCategoryCounts.moderate_visibility +
    eligibleCategoryCounts.apparently_clear;

  const categoryCounts = emptyCategoryCounts();
  for (const { obs } of latestByReporter.values()) {
    categoryCounts[obs.visibilityCategory] += 1;
  }

  const distinctInstallationsCount = latestByReporter.size;
  const attributedEligibleCount = eligibleReportsCount - unattributedReportsCount;
  const duplicateReportsCollapsed = Math.max(
    0,
    attributedEligibleCount - distinctInstallationsCount,
  );

  const lowCount = categoryCounts.low_visibility;
  const moderateCount = categoryCounts.moderate_visibility;
  const clearCount = categoryCounts.apparently_clear;

  const maxCategoryVotes = Math.max(lowCount, moderateCount, clearCount);
  const conflictingInstallationsCount =
    distinctInstallationsCount > 0
      ? distinctInstallationsCount - maxCategoryVotes
      : 0;

  let outcome: AssessmentOutcome = 'insufficient_information';
  let corroborationReached = false;
  let reason: string;

  if (eligibleReportsCount === 0) {
    reason =
      staleExcludedCount > 0
        ? `No fresh eligible reports within ${radiusKm} km (${plural(staleExcludedCount, 'stale report')} excluded). Missing reports never indicate clear conditions.`
        : `No eligible reports within ${radiusKm} km in the last ${maxAgeMinutes} minutes. Missing reports never indicate clear conditions.`;
  } else if (distinctInstallationsCount < minInstallations) {
    reason = `Only ${plural(distinctInstallationsCount, 'distinct installation')} reported within ${radiusKm} km; at least ${minInstallations} are required for corroboration.`;
  } else if (meetsTwoThirds(lowCount, distinctInstallationsCount)) {
    outcome = 'low_visibility_confirmed';
    corroborationReached = true;
    reason = `${lowCount} of ${distinctInstallationsCount} distinct installations agree on low visibility (meets the 2/3 threshold).`;
  } else if (meetsTwoThirds(clearCount, distinctInstallationsCount)) {
    outcome = 'apparently_clear';
    corroborationReached = true;
    reason = `${clearCount} of ${distinctInstallationsCount} distinct installations agree on apparently clear conditions (meets the 2/3 threshold).`;
  } else if (
    moderateCount > 0 &&
    lowCount === 0 &&
    clearCount === 0
  ) {
    reason = `${plural(moderateCount, 'distinct installation')} reported moderate visibility only. Moderate reports remain visible as evidence and cannot confirm clear or low visibility.`;
  } else if (meetsTwoThirds(moderateCount, distinctInstallationsCount)) {
    reason = `${moderateCount} of ${distinctInstallationsCount} distinct installations reported moderate visibility, which cannot automatically confirm clear or low visibility.`;
  } else {
    reason = `Reports disagree (${lowCount} low, ${moderateCount} moderate, ${clearCount} clear across ${distinctInstallationsCount} installations); none meets the 2/3 agreement threshold.`;
  }

  const notes: string[] = [];
  if (duplicateReportsCollapsed > 0) {
    notes.push(
      `${plural(duplicateReportsCollapsed, 'repeat report')} from the same installation collapsed so each installation votes once.`,
    );
  }
  if (unattributedReportsCount > 0) {
    notes.push(
      `${plural(unattributedReportsCount, 'legacy report')} without a reporter installation ID excluded from independent corroboration counts.`,
    );
  }
  if (simulatedExcludedCount > 0) {
    notes.push(
      `${plural(simulatedExcludedCount, 'simulated report')} excluded from real-world assessment.`,
    );
  }
  if (futureExcludedCount > 0 || invalidTimestampExcludedCount > 0) {
    const parts: string[] = [];
    if (futureExcludedCount > 0) {
      parts.push(`${futureExcludedCount} future`);
    }
    if (invalidTimestampExcludedCount > 0) {
      parts.push(`${invalidTimestampExcludedCount} invalid`);
    }
    notes.push(`Excluded timestamps: ${parts.join(', ')}.`);
  }
  if (moderateCount > 0 && corroborationReached) {
    notes.push(
      `${plural(moderateCount, 'moderate visibility report')} kept visible as non-confirming evidence.`,
    );
  }

  return {
    outcome,
    targetLocation,
    radiusKm,
    maxAgeMinutes,
    assessedAt: new Date(nowMs).toISOString(),
    corroborationReached,
    minimumInstallations: minInstallations,
    eligibleReportsCount,
    distinctInstallationsCount,
    duplicateReportsCollapsed,
    unattributedReportsCount,
    staleExcludedCount,
    futureExcludedCount,
    invalidTimestampExcludedCount,
    outsideRadiusExcludedCount,
    simulatedExcludedCount,
    conflictingInstallationsCount,
    categoryCounts,
    eligibleCategoryCounts,
    latestEligibleAt:
      latestEligibleMs !== null ? new Date(latestEligibleMs).toISOString() : null,
    reason,
    notes,
  };
}

/**
 * Pure, storage-free visibility assessment intended to run identically in the browser or AWS Lambda.
 * Missing, stale, simulated, or conflicting evidence always degrades to insufficient_information.
 */
export function assessAreaConfidence(
  observations: readonly FogObservation[],
  targetLocation: Coordinates,
  options: AssessmentOptions = {},
): AreaAssessment {
  return evaluateObservations(observations, targetLocation, options, false);
}

/**
 * Isolated simulation-only evaluator sharing the exact production rules.
 * Rejects any non-simulated observation so real and simulated evidence can never mix.
 */
export function assessSimulatedObservations(
  observations: readonly FogObservation[],
  targetLocation: Coordinates,
  options: AssessmentOptions = {},
): AreaAssessment {
  if (observations.some((obs) => obs.sourceType !== 'simulated')) {
    throw new Error(
      'Simulation assessment accepts only observations with sourceType="simulated".',
    );
  }
  return evaluateObservations(observations, targetLocation, options, true);
}
