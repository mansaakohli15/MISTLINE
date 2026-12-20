import type {
  AreaAssessment,
  AssessmentOutcome,
  CategoryCounts,
  Coordinates,
  FogObservation,
  NewObservationInput,
  ObservationSourceType,
  VerificationStatus,
  VisibilityCategory,
  VisibilityRange,
} from '../types/mistline';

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

const VALID_OUTCOMES = new Set<AssessmentOutcome>([
  'low_visibility_confirmed',
  'apparently_clear',
  'insufficient_information',
]);

export class ApiError extends Error {
  readonly status?: number;
  readonly details?: string[];

  constructor(message: string, options?: { status?: number; details?: string[] }) {
    super(message);
    this.name = 'ApiError';
    this.status = options?.status;
    this.details = options?.details;
  }
}

export interface SubmitObservationPayload extends NewObservationInput {
  reporterId: string;
  sourceType?: 'user_submission' | 'station';
}

export interface MistlineApiClient {
  baseUrl: string;
  fetchObservations(signal?: AbortSignal): Promise<FogObservation[]>;
  submitObservation(
    input: SubmitObservationPayload,
    signal?: AbortSignal,
  ): Promise<FogObservation>;
  fetchAreaAssessment(
    location: Coordinates,
    options?: {
      radiusKm?: number;
      maxAgeMinutes?: number;
      signal?: AbortSignal;
    },
  ): Promise<AreaAssessment>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNonNegativeInt(value: unknown): value is number {
  return isFiniteNumber(value) && Number.isInteger(value) && value >= 0;
}

export function normalizeApiBaseUrl(raw: string | undefined | null): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return trimmed;
  } catch {
    return null;
  }
}

export function parseObservation(value: unknown): FogObservation {
  if (!isRecord(value)) {
    throw new ApiError('Server returned an invalid observation object.');
  }

  const {
    id,
    latitude,
    longitude,
    visibilityCategory,
    visibilityRange,
    description,
    createdAt,
    sourceType,
    verificationStatus,
    reporterId,
  } = value;

  if (
    typeof id !== 'string' ||
    !id.trim() ||
    !isFiniteNumber(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    !isFiniteNumber(longitude) ||
    longitude < -180 ||
    longitude > 180 ||
    typeof visibilityCategory !== 'string' ||
    !VALID_CATEGORIES.has(visibilityCategory as VisibilityCategory) ||
    typeof visibilityRange !== 'string' ||
    !VALID_RANGES.has(visibilityRange as VisibilityRange) ||
    typeof createdAt !== 'string' ||
    Number.isNaN(Date.parse(createdAt)) ||
    typeof sourceType !== 'string' ||
    !VALID_SOURCES.has(sourceType as ObservationSourceType) ||
    typeof verificationStatus !== 'string' ||
    !VALID_VERIFICATION.has(verificationStatus as VerificationStatus) ||
    (description !== undefined && typeof description !== 'string') ||
    (reporterId !== undefined && typeof reporterId !== 'string')
  ) {
    throw new ApiError('Server returned an observation with missing or invalid fields.');
  }

  return {
    id,
    latitude,
    longitude,
    visibilityCategory: visibilityCategory as VisibilityCategory,
    visibilityRange: visibilityRange as VisibilityRange,
    ...(description !== undefined ? { description } : {}),
    createdAt,
    sourceType: sourceType as ObservationSourceType,
    verificationStatus: verificationStatus as VerificationStatus,
    ...(reporterId !== undefined ? { reporterId } : {}),
  };
}

export function parseObservationsResponse(value: unknown): FogObservation[] {
  if (!isRecord(value) || !Array.isArray(value.observations)) {
    throw new ApiError('Server returned an unexpected observations response.');
  }
  return value.observations.map(parseObservation);
}

function parseCategoryCounts(value: unknown, fieldName: string): CategoryCounts {
  if (
    !isRecord(value) ||
    !isNonNegativeInt(value.low_visibility) ||
    !isNonNegativeInt(value.moderate_visibility) ||
    !isNonNegativeInt(value.apparently_clear)
  ) {
    throw new ApiError(`Server returned invalid ${fieldName} in assessment response.`);
  }

  return {
    low_visibility: value.low_visibility,
    moderate_visibility: value.moderate_visibility,
    apparently_clear: value.apparently_clear,
  };
}

export function parseAreaAssessment(value: unknown): AreaAssessment {
  if (!isRecord(value)) {
    throw new ApiError('Server returned an invalid assessment object.');
  }

  const target = value.targetLocation;
  if (
    typeof value.outcome !== 'string' ||
    !VALID_OUTCOMES.has(value.outcome as AssessmentOutcome) ||
    !isRecord(target) ||
    !isFiniteNumber(target.lat) ||
    target.lat < -90 ||
    target.lat > 90 ||
    !isFiniteNumber(target.lng) ||
    target.lng < -180 ||
    target.lng > 180 ||
    !isFiniteNumber(value.radiusKm) ||
    value.radiusKm <= 0 ||
    !isFiniteNumber(value.maxAgeMinutes) ||
    value.maxAgeMinutes <= 0 ||
    typeof value.assessedAt !== 'string' ||
    Number.isNaN(Date.parse(value.assessedAt)) ||
    typeof value.corroborationReached !== 'boolean' ||
    !isNonNegativeInt(value.minimumInstallations) ||
    !isNonNegativeInt(value.eligibleReportsCount) ||
    !isNonNegativeInt(value.distinctInstallationsCount) ||
    !isNonNegativeInt(value.duplicateReportsCollapsed) ||
    !isNonNegativeInt(value.unattributedReportsCount) ||
    !isNonNegativeInt(value.staleExcludedCount) ||
    !isNonNegativeInt(value.futureExcludedCount) ||
    !isNonNegativeInt(value.invalidTimestampExcludedCount) ||
    !isNonNegativeInt(value.outsideRadiusExcludedCount) ||
    !isNonNegativeInt(value.simulatedExcludedCount) ||
    !isNonNegativeInt(value.conflictingInstallationsCount) ||
    !(value.latestEligibleAt === null || typeof value.latestEligibleAt === 'string') ||
    typeof value.reason !== 'string' ||
    !Array.isArray(value.notes) ||
    !value.notes.every((note) => typeof note === 'string')
  ) {
    throw new ApiError('Server returned an assessment with missing or invalid fields.');
  }

  return {
    outcome: value.outcome as AssessmentOutcome,
    targetLocation: { lat: target.lat, lng: target.lng },
    radiusKm: value.radiusKm,
    maxAgeMinutes: value.maxAgeMinutes,
    assessedAt: value.assessedAt,
    corroborationReached: value.corroborationReached,
    minimumInstallations: value.minimumInstallations,
    eligibleReportsCount: value.eligibleReportsCount,
    distinctInstallationsCount: value.distinctInstallationsCount,
    duplicateReportsCollapsed: value.duplicateReportsCollapsed,
    unattributedReportsCount: value.unattributedReportsCount,
    staleExcludedCount: value.staleExcludedCount,
    futureExcludedCount: value.futureExcludedCount,
    invalidTimestampExcludedCount: value.invalidTimestampExcludedCount,
    outsideRadiusExcludedCount: value.outsideRadiusExcludedCount,
    simulatedExcludedCount: value.simulatedExcludedCount,
    conflictingInstallationsCount: value.conflictingInstallationsCount,
    categoryCounts: parseCategoryCounts(value.categoryCounts, 'categoryCounts'),
    eligibleCategoryCounts: parseCategoryCounts(
      value.eligibleCategoryCounts,
      'eligibleCategoryCounts',
    ),
    latestEligibleAt: value.latestEligibleAt,
    reason: value.reason,
    notes: value.notes as string[],
  };
}

async function readErrorPayload(response: Response): Promise<ApiError> {
  try {
    const body: unknown = await response.json();
    if (isRecord(body) && typeof body.error === 'string') {
      const details = Array.isArray(body.details)
        ? body.details.filter((item): item is string => typeof item === 'string')
        : undefined;
      return new ApiError(body.error, { status: response.status, details });
    }
  } catch {
    // Fall through to generic HTTP error when the server body is not JSON.
  }
  return new ApiError(`Request failed with status ${response.status}.`, {
    status: response.status,
  });
}

async function requestJson(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetchFn(url, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    throw new ApiError('Could not reach the MISTLINE backend. Check that the server is running.');
  }

  if (!response.ok) {
    throw await readErrorPayload(response);
  }

  try {
    return await response.json();
  } catch {
    throw new ApiError('Server returned invalid JSON.', { status: response.status });
  }
}

export function createMistlineApi(
  baseUrl: string,
  fetchFn: typeof fetch = (...args) => globalThis.fetch(...args),
): MistlineApiClient {
  const normalized = normalizeApiBaseUrl(baseUrl);
  if (!normalized) {
    throw new ApiError('Invalid VITE_MISTLINE_API_BASE_URL value.');
  }

  return {
    baseUrl: normalized,

    async fetchObservations(signal?: AbortSignal): Promise<FogObservation[]> {
      const data = await requestJson(fetchFn, `${normalized}/observations`, {
        method: 'GET',
        signal,
      });
      return parseObservationsResponse(data);
    },

    async submitObservation(
      input: SubmitObservationPayload,
      signal?: AbortSignal,
    ): Promise<FogObservation> {
      const sourceType = input.sourceType ?? 'user_submission';
      // Guard against sending simulated events to the real submission endpoint.
      if ((sourceType as string) === 'simulated') {
        throw new ApiError('Simulated observations cannot be submitted to the real observations endpoint.');
      }

      const reporterId = input.reporterId.trim();
      if (!reporterId) {
        throw new ApiError('A reporter installation ID is required to submit an observation.');
      }

      const trimmedDescription = input.description?.trim();
      const body: Record<string, unknown> = {
        latitude: input.latitude,
        longitude: input.longitude,
        visibilityCategory: input.visibilityCategory,
        visibilityRange: input.visibilityRange,
        sourceType,
        reporterId,
      };
      if (trimmedDescription) {
        body.description = trimmedDescription;
      }

      const data = await requestJson(fetchFn, `${normalized}/observations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      });
      return parseObservation(data);
    },

    async fetchAreaAssessment(
      location: Coordinates,
      options?: {
        radiusKm?: number;
        maxAgeMinutes?: number;
        signal?: AbortSignal;
      },
    ): Promise<AreaAssessment> {
      const params = new URLSearchParams({
        lat: String(location.lat),
        lng: String(location.lng),
      });
      if (options?.radiusKm !== undefined) {
        params.set('radiusKm', String(options.radiusKm));
      }
      if (options?.maxAgeMinutes !== undefined) {
        params.set('maxAgeMinutes', String(options.maxAgeMinutes));
      }

      const data = await requestJson(fetchFn, `${normalized}/assess?${params.toString()}`, {
        method: 'GET',
        signal: options?.signal,
      });
      return parseAreaAssessment(data);
    },
  };
}

// Guard import.meta.env so this module can also be imported directly by Node's test runner.
const rawEnvBaseUrl = (
  import.meta as ImportMeta & { env?: Record<string, string | undefined> }
).env?.VITE_MISTLINE_API_BASE_URL;

export const API_BASE_URL = normalizeApiBaseUrl(rawEnvBaseUrl);

export const API_CONFIG = {
  isConfigured: API_BASE_URL !== null,
  baseUrl: API_BASE_URL,
};

export const mistlineApi = API_BASE_URL ? createMistlineApi(API_BASE_URL) : null;
