import type { FreshnessState } from '../types/mistline';

// Only reports up to 30 minutes old can contribute to a live visibility assessment.
export const DEFAULT_STALE_AFTER_MINUTES = 30;

export function getFreshnessState(
  reportedAtIso: string | null,
  nowMs: number = Date.now(),
  staleAfterMinutes: number = DEFAULT_STALE_AFTER_MINUTES,
): FreshnessState {
  if (!reportedAtIso) {
    return 'unknown';
  }

  const reportedMs = Date.parse(reportedAtIso);
  if (Number.isNaN(reportedMs)) {
    return 'unknown';
  }

  const ageMinutes = (nowMs - reportedMs) / 60_000;
  if (ageMinutes < 0) {
    return 'unknown';
  }
  if (ageMinutes <= staleAfterMinutes * 0.5) {
    return 'fresh';
  }
  if (ageMinutes <= staleAfterMinutes) {
    return 'aging';
  }
  return 'stale';
}
