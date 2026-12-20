import type {
  AreaAssessment,
  Coordinates,
  FogObservation,
} from '../types/mistline';
import {
  ASSESSMENT_MAX_AGE_MINUTES,
  ASSESSMENT_RADIUS_KM,
  MIN_DISTINCT_INSTALLATIONS,
  assessSimulatedObservations,
} from './confidenceEngine.ts';

export type SimulationScenarioId =
  | 'dense_fog_band'
  | 'sparse_coverage_gap'
  | 'stale_report_decay';

export interface SimulationScenarioDefinition {
  id: SimulationScenarioId;
  name: string;
  shortLabel: string;
  summary: string;
  expectedLesson: string;
}

export interface SimulationRunResult {
  scenario: SimulationScenarioDefinition;
  referenceTimeIso: string;
  referenceLocation: Coordinates;
  observations: FogObservation[];
  observationAgesMinutes: Record<string, number>;
  assessment: AreaAssessment;
  excludedCount: number;
}

// Fixed sandbox anchor and timestamp keep every simulation run deterministic across devices and tests.
export const SIMULATION_REFERENCE_ISO = '2026-01-15T07:30:00.000Z';
export const SIMULATION_REFERENCE_MS = Date.parse(SIMULATION_REFERENCE_ISO);
export const SIMULATION_ANCHOR: Coordinates = { lat: 51.5074, lng: -0.1278 };

export const SIMULATION_SCENARIOS: ReadonlyArray<SimulationScenarioDefinition> = [
  {
    id: 'dense_fog_band',
    name: 'Dense fog band',
    shortLabel: 'Dense fog',
    summary:
      'Three distinct simulated installations report low visibility inside 1 km, plus one repeat report from an existing installation.',
    expectedLesson:
      'Confirms low visibility once 3 distinct installations agree (2/3+); collapses the repeat vote.',
  },
  {
    id: 'sparse_coverage_gap',
    name: 'Sparse coverage gap',
    shortLabel: 'Sparse gap',
    summary:
      'Only two distinct simulated installations report low visibility within 1 km and 30 minutes.',
    expectedLesson:
      'Remains insufficient_information because fewer than 3 distinct installations reported.',
  },
  {
    id: 'stale_report_decay',
    name: 'Stale report decay',
    shortLabel: 'Stale decay',
    summary:
      'Three distinct simulated installations reported low visibility earlier, all older than the 30-minute cutoff.',
    expectedLesson:
      'Excludes all 3 stale reports and returns insufficient_information — never clear weather.',
  },
];

function minutesBeforeReference(minutes: number): string {
  return new Date(SIMULATION_REFERENCE_MS - minutes * 60_000).toISOString();
}

function buildSimulatedObservation(params: {
  id: string;
  latOffset: number;
  lngOffset: number;
  ageMinutes: number;
  reporterId: string;
  description: string;
  visibilityRange: FogObservation['visibilityRange'];
}): { obs: FogObservation; ageMinutes: number } {
  return {
    ageMinutes: params.ageMinutes,
    obs: {
      id: params.id,
      latitude: Number((SIMULATION_ANCHOR.lat + params.latOffset).toFixed(5)),
      longitude: Number((SIMULATION_ANCHOR.lng + params.lngOffset).toFixed(5)),
      visibilityCategory: 'low_visibility',
      visibilityRange: params.visibilityRange,
      description: `[SIMULATED] ${params.description}`,
      createdAt: minutesBeforeReference(params.ageMinutes),
      sourceType: 'simulated',
      verificationStatus: 'unverified',
      reporterId: params.reporterId,
    },
  };
}

function buildScenarioEntries(
  scenarioId: SimulationScenarioId,
): Array<{ obs: FogObservation; ageMinutes: number }> {
  switch (scenarioId) {
    case 'dense_fog_band':
      return [
        buildSimulatedObservation({
          id: 'sim-dense-1',
          latOffset: 0.0012,
          lngOffset: -0.0015,
          ageMinutes: 4,
          reporterId: 'sim-inst-alpha',
          visibilityRange: '50_to_200m',
          description: 'Synthetic bank across test sector A.',
        }),
        buildSimulatedObservation({
          id: 'sim-dense-2',
          latOffset: -0.0018,
          lngOffset: 0.0021,
          ageMinutes: 9,
          reporterId: 'sim-inst-beta',
          visibilityRange: 'under_50m',
          description: 'Synthetic dense layer across test sector B.',
        }),
        buildSimulatedObservation({
          id: 'sim-dense-3',
          latOffset: 0.0024,
          lngOffset: 0.0011,
          ageMinutes: 14,
          reporterId: 'sim-inst-gamma',
          visibilityRange: '50_to_200m',
          description: 'Synthetic low-visibility sighting across test sector C.',
        }),
        buildSimulatedObservation({
          id: 'sim-dense-4-repeat',
          latOffset: 0.0011,
          lngOffset: -0.0012,
          ageMinutes: 18,
          reporterId: 'sim-inst-alpha',
          visibilityRange: '50_to_200m',
          description: 'Repeat report from sim-inst-alpha (collapsed to 1 vote).',
        }),
      ];

    case 'sparse_coverage_gap':
      return [
        buildSimulatedObservation({
          id: 'sim-sparse-1',
          latOffset: 0.001,
          lngOffset: 0.001,
          ageMinutes: 5,
          reporterId: 'sim-inst-alpha',
          visibilityRange: '50_to_200m',
          description: 'Synthetic isolated sighting in sparse grid.',
        }),
        buildSimulatedObservation({
          id: 'sim-sparse-2',
          latOffset: -0.0014,
          lngOffset: -0.0012,
          ageMinutes: 12,
          reporterId: 'sim-inst-beta',
          visibilityRange: '200_to_500m',
          description: 'Second synthetic sighting; still below 3-installation quorum.',
        }),
      ];

    case 'stale_report_decay':
      return [
        buildSimulatedObservation({
          id: 'sim-stale-1',
          latOffset: 0.0013,
          lngOffset: -0.0008,
          ageMinutes: 38,
          reporterId: 'sim-inst-alpha',
          visibilityRange: '50_to_200m',
          description: 'Older synthetic report past the 30-minute window.',
        }),
        buildSimulatedObservation({
          id: 'sim-stale-2',
          latOffset: -0.0011,
          lngOffset: 0.0017,
          ageMinutes: 47,
          reporterId: 'sim-inst-beta',
          visibilityRange: 'under_50m',
          description: 'Expired synthetic report from sector B.',
        }),
        buildSimulatedObservation({
          id: 'sim-stale-3',
          latOffset: 0.002,
          lngOffset: 0.0009,
          ageMinutes: 62,
          reporterId: 'sim-inst-gamma',
          visibilityRange: '50_to_200m',
          description: 'Expired synthetic report from sector C.',
        }),
      ];
  }
}

export function runSimulationScenario(
  scenarioId: SimulationScenarioId,
): SimulationRunResult {
  const scenario = SIMULATION_SCENARIOS.find((item) => item.id === scenarioId);
  if (!scenario) {
    throw new Error(`Unknown simulation scenario: ${scenarioId}`);
  }

  const entries = buildScenarioEntries(scenarioId);
  const observations = entries.map((entry) => entry.obs);
  const observationAgesMinutes: Record<string, number> = {};
  for (const entry of entries) {
    observationAgesMinutes[entry.obs.id] = entry.ageMinutes;
  }

  const assessment = assessSimulatedObservations(observations, SIMULATION_ANCHOR, {
    nowMs: SIMULATION_REFERENCE_MS,
    radiusKm: ASSESSMENT_RADIUS_KM,
    maxAgeMinutes: ASSESSMENT_MAX_AGE_MINUTES,
    minInstallations: MIN_DISTINCT_INSTALLATIONS,
  });

  const excludedCount =
    assessment.staleExcludedCount +
    assessment.futureExcludedCount +
    assessment.invalidTimestampExcludedCount +
    assessment.outsideRadiusExcludedCount +
    assessment.simulatedExcludedCount;

  return {
    scenario,
    referenceTimeIso: SIMULATION_REFERENCE_ISO,
    referenceLocation: SIMULATION_ANCHOR,
    observations,
    observationAgesMinutes,
    assessment,
    excludedCount,
  };
}
