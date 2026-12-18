import type {
  FogObservation,
  NewObservationInput,
  ObservationSourceType,
  VerificationStatus,
  VisibilityCategory,
  VisibilityRange,
} from '../types/mistline';

// Browser-only storage for the first milestone; swap this module out once the AWS API is ready.
const STORAGE_KEY = 'mistline.observations.v1';
const REPORTER_ID_STORAGE_KEY = 'mistline.reporterId.v1';

const VALID_CATEGORIES = new Set<VisibilityCategory>([
  'low_visibility',
  'moderate_visibility',
  'apparently_clear',
]);

const VALID_RANGES = new Set<VisibilityRange>([
  'under_50m',
  '50_to_200m',
  '200_to_500m',
  '500_to_1000m',
  '1_to_5km',
  'over_5km',
]);

const VALID_SOURCES = new Set<ObservationSourceType>([
  'user_submission',
  'simulated',
  'station',
]);

const VALID_VERIFICATION = new Set<VerificationStatus>([
  'unverified',
  'corroborated',
  'disputed',
]);

function isValidObservation(item: unknown): item is FogObservation {
  if (!item || typeof item !== 'object') {
    return false;
  }

  const candidate = item as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.latitude === 'number' &&
    Number.isFinite(candidate.latitude) &&
    candidate.latitude >= -90 &&
    candidate.latitude <= 90 &&
    typeof candidate.longitude === 'number' &&
    Number.isFinite(candidate.longitude) &&
    candidate.longitude >= -180 &&
    candidate.longitude <= 180 &&
    typeof candidate.visibilityCategory === 'string' &&
    VALID_CATEGORIES.has(candidate.visibilityCategory as VisibilityCategory) &&
    typeof candidate.visibilityRange === 'string' &&
    VALID_RANGES.has(candidate.visibilityRange as VisibilityRange) &&
    typeof candidate.createdAt === 'string' &&
    typeof candidate.sourceType === 'string' &&
    VALID_SOURCES.has(candidate.sourceType as ObservationSourceType) &&
    typeof candidate.verificationStatus === 'string' &&
    VALID_VERIFICATION.has(candidate.verificationStatus as VerificationStatus) &&
    (candidate.description === undefined ||
      typeof candidate.description === 'string') &&
    (candidate.reporterId === undefined ||
      typeof candidate.reporterId === 'string')
  );
}

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// Persistent random installation identifier used to deduplicate reports; not verified human identity.
export function getOrCreateReporterId(): string {
  try {
    const existing = window.localStorage.getItem(REPORTER_ID_STORAGE_KEY);
    if (existing && existing.trim().length > 0) {
      return existing.trim();
    }
    const created = `inst-${generateId('rep')}`;
    window.localStorage.setItem(REPORTER_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return `inst-session-${generateId('rep')}`;
  }
}

export function loadObservations(): FogObservation[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(isValidObservation);
  } catch {
    return [];
  }
}

export function saveObservations(observations: FogObservation[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(observations));
  } catch {
    // Ignore quota or restricted-storage failures so the UI stays usable for the session.
  }
}

export function createObservation(input: NewObservationInput): FogObservation {
  const trimmedDescription = input.description?.trim();

  return {
    id: generateId('obs'),
    latitude: input.latitude,
    longitude: input.longitude,
    visibilityCategory: input.visibilityCategory,
    visibilityRange: input.visibilityRange,
    ...(trimmedDescription ? { description: trimmedDescription } : {}),
    createdAt: new Date().toISOString(),
    sourceType: 'user_submission',
    // Reports entered locally are never treated as verified until corroboration exists.
    verificationStatus: 'unverified',
    reporterId: getOrCreateReporterId(),
  };
}
