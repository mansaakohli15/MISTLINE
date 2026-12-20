import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ApiError, createMistlineApi } from '../services/api.ts';
import type { FogObservation } from '../types/mistline.ts';
import {
  assessAreaConfidence,
  assessSimulatedObservations,
} from './confidenceEngine.ts';
import {
  SIMULATION_ANCHOR,
  SIMULATION_REFERENCE_MS,
  SIMULATION_SCENARIOS,
  runSimulationScenario,
} from './simulation.ts';

describe('Fog Event Simulator scenarios', () => {
  it('runs dense_fog_band deterministically and confirms low visibility with deduplication', () => {
    const first = runSimulationScenario('dense_fog_band');
    const second = runSimulationScenario('dense_fog_band');

    assert.deepEqual(first, second);
    assert.equal(first.observations.length, 4);
    assert.ok(first.observations.every((obs) => obs.sourceType === 'simulated'));
    assert.ok(first.observations.every((obs) => obs.description?.startsWith('[SIMULATED]')));
    assert.equal(first.assessment.outcome, 'low_visibility_confirmed');
    assert.equal(first.assessment.assessedAt, first.referenceTimeIso);
    assert.equal(first.assessment.corroborationReached, true);
    assert.equal(first.assessment.eligibleReportsCount, 4);
    assert.equal(first.assessment.distinctInstallationsCount, 3);
    assert.equal(first.assessment.duplicateReportsCollapsed, 1);
    assert.equal(first.assessment.staleExcludedCount, 0);
    assert.equal(first.excludedCount, 0);
  });

  it('uses the fixed reference clock consistently for every scenario timestamp', () => {
    for (const scenario of SIMULATION_SCENARIOS) {
      const result = runSimulationScenario(scenario.id);
      assert.equal(result.assessment.assessedAt, result.referenceTimeIso);
      for (const obs of result.observations) {
        const expectedIso = new Date(
          SIMULATION_REFERENCE_MS - result.observationAgesMinutes[obs.id] * 60_000,
        ).toISOString();
        assert.equal(obs.createdAt, expectedIso);
      }
    }
  });

  it('keeps sparse_coverage_gap as insufficient_information below 3 distinct installations', () => {
    const result = runSimulationScenario('sparse_coverage_gap');

    assert.equal(result.observations.length, 2);
    assert.ok(result.observations.every((obs) => obs.sourceType === 'simulated'));
    assert.equal(result.assessment.outcome, 'insufficient_information');
    assert.equal(result.assessment.corroborationReached, false);
    assert.equal(result.assessment.eligibleReportsCount, 2);
    assert.equal(result.assessment.distinctInstallationsCount, 2);
    assert.equal(result.excludedCount, 0);
  });

  it('excludes all stale reports in stale_report_decay and never returns clear', () => {
    const result = runSimulationScenario('stale_report_decay');

    assert.equal(result.observations.length, 3);
    assert.ok(result.observations.every((obs) => obs.sourceType === 'simulated'));
    assert.equal(result.assessment.outcome, 'insufficient_information');
    assert.equal(result.assessment.corroborationReached, false);
    assert.equal(result.assessment.eligibleReportsCount, 0);
    assert.equal(result.assessment.distinctInstallationsCount, 0);
    assert.equal(result.assessment.staleExcludedCount, 3);
    assert.equal(result.excludedCount, 3);
    assert.match(result.assessment.reason, /never indicate clear/i);
  });
});

describe('Simulation isolation guarantees', () => {
  it('excludes every simulated scenario observation from production assessAreaConfidence', () => {
    for (const scenario of SIMULATION_SCENARIOS) {
      const sim = runSimulationScenario(scenario.id);
      const prodAssessment = assessAreaConfidence(
        sim.observations,
        SIMULATION_ANCHOR,
        { nowMs: SIMULATION_REFERENCE_MS },
      );

      assert.equal(prodAssessment.outcome, 'insufficient_information');
      assert.equal(prodAssessment.eligibleReportsCount, 0);
      assert.equal(prodAssessment.distinctInstallationsCount, 0);
      assert.equal(prodAssessment.simulatedExcludedCount, sim.observations.length);
    }
  });

  it('rejects non-simulated observations inside assessSimulatedObservations', () => {
    const liveObservation: FogObservation = {
      id: 'live-1',
      latitude: SIMULATION_ANCHOR.lat,
      longitude: SIMULATION_ANCHOR.lng,
      visibilityCategory: 'low_visibility',
      visibilityRange: '50_to_200m',
      createdAt: new Date(SIMULATION_REFERENCE_MS - 60_000).toISOString(),
      sourceType: 'user_submission',
      verificationStatus: 'unverified',
      reporterId: 'inst-real',
    };

    assert.throws(
      () =>
        assessSimulatedObservations([liveObservation], SIMULATION_ANCHOR, {
          nowMs: SIMULATION_REFERENCE_MS,
        }),
      /sourceType="simulated"/,
    );
  });

  it('blocks simulated observations from entering live API submissions', async () => {
    let fetchCalled = false;
    const api = createMistlineApi('http://127.0.0.1:8000', async () => {
      fetchCalled = true;
      return new Response('{}', { status: 201 });
    });

    for (const scenario of SIMULATION_SCENARIOS) {
      const sim = runSimulationScenario(scenario.id);
      for (const obs of sim.observations) {
        await assert.rejects(
          () =>
            api.submitObservation({
              latitude: obs.latitude,
              longitude: obs.longitude,
              visibilityCategory: obs.visibilityCategory,
              visibilityRange: obs.visibilityRange,
              description: obs.description,
              reporterId: obs.reporterId ?? 'sim-inst',
              sourceType: obs.sourceType as 'user_submission',
            }),
          ApiError,
        );
      }
    }

    assert.equal(fetchCalled, false);
  });
});
