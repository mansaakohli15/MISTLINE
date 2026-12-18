export type VisibilityCategory =
  | 'low_visibility'
  | 'moderate_visibility'
  | 'apparently_clear';

export type VisibilityRange =
  | 'under_50m'
  | '50_to_200m'
  | '200_to_500m'
  | '500_to_1000m'
  | '1_to_5km'
  | 'over_5km';

export type ObservationSourceType = 'user_submission' | 'simulated' | 'station';

export type VerificationStatus = 'unverified' | 'corroborated' | 'disputed';

export type FreshnessState = 'fresh' | 'aging' | 'stale' | 'unknown';

export type ConfidenceLevel = 'high' | 'medium' | 'low' | 'insufficient_data';

export interface Coordinates {
  lat: number;
  lng: number;
}

export type AssessmentOutcome =
  | 'low_visibility_confirmed'
  | 'apparently_clear'
  | 'insufficient_information';

export interface FogObservation {
  id: string;
  latitude: number;
  longitude: number;
  visibilityCategory: VisibilityCategory;
  visibilityRange: VisibilityRange;
  description?: string;
  createdAt: string;
  sourceType: ObservationSourceType;
  verificationStatus: VerificationStatus;
  // Random browser installation identifier, optional so older saved reports still load safely.
  reporterId?: string;
}

export interface CategoryCounts {
  low_visibility: number;
  moderate_visibility: number;
  apparently_clear: number;
}

export interface AreaAssessment {
  outcome: AssessmentOutcome;
  targetLocation: Coordinates;
  radiusKm: number;
  maxAgeMinutes: number;
  assessedAt: string;
  corroborationReached: boolean;
  minimumInstallations: number;
  eligibleReportsCount: number;
  distinctInstallationsCount: number;
  duplicateReportsCollapsed: number;
  unattributedReportsCount: number;
  staleExcludedCount: number;
  futureExcludedCount: number;
  invalidTimestampExcludedCount: number;
  outsideRadiusExcludedCount: number;
  simulatedExcludedCount: number;
  conflictingInstallationsCount: number;
  categoryCounts: CategoryCounts;
  eligibleCategoryCounts: CategoryCounts;
  latestEligibleAt: string | null;
  reason: string;
  notes: string[];
}

export interface NewObservationInput {
  latitude: number;
  longitude: number;
  visibilityCategory: VisibilityCategory;
  visibilityRange: VisibilityRange;
  description?: string;
}

export interface ConfidenceSummary {
  level: ConfidenceLevel;
  observationCount: number;
  freshCount: number;
  staleCount: number;
  lastUpdatedAt: string | null;
}

export interface SimulationScenario {
  id: string;
  name: string;
  description: string;
  isActive: boolean;
}
