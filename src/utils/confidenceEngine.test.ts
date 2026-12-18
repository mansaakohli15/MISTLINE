import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { FogObservation } from '../types/mistline.ts';
import {
  assessAreaConfidence,
  haversineDistanceKm,
} from './confidenceEngine.ts';

const NOW_ISO = '2026-12-19T06:00:00.000Z';
const NOW_MS = Date.parse(NOW_ISO);
const TARGET = { lat: 51.5074, lng: -0.1278 };

function minutesAgo(minutes: number): string {
  return new Date(NOW_MS - minutes * 60_000).toISOString();
}

function makeReport(overrides: Partial<FogObservation> = {}): FogObservation {
  return {
    id: overrides.id ?? 'obs-1',
    latitude: overrides.latitude ?? TARGET.lat,
    longitude: overrides.longitude ?? TARGET.lng,
    visibilityCategory: overrides.visibilityCategory ?? 'low_visibility',
    visibilityRange: overrides.visibilityRange ?? '50_to_200m',
    createdAt: overrides.createdAt ?? minutesAgo(5),
    sourceType: overrides.sourceType ?? 'user_submission',
    verificationStatus: overrides.verificationStatus ?? 'unverified',
    reporterId: overrides.reporterId,
    description: overrides.description,
  };
}

describe('haversineDistanceKm', () => {
  it('computes near-zero distance for identical points', () => {
    assert.equal(haversineDistanceKm(TARGET, TARGET), 0);
  });

  it('distinguishes inside and outside a 1 km radius', () => {
    // ~0.0045 degrees latitude is roughly 0.5 km; ~0.0135 degrees is roughly 1.5 km.
    const halfKmAway = { lat: TARGET.lat + 0.0045, lng: TARGET.lng };
    const oneAndHalfKmAway = { lat: TARGET.lat + 0.0135, lng: TARGET.lng };

    assert.ok(haversineDistanceKm(TARGET, halfKmAway) < 1);
    assert.ok(haversineDistanceKm(TARGET, oneAndHalfKmAway) > 1);
  });
});

describe('assessAreaConfidence', () => {
  it('returns insufficient_information when there are no observations', () => {
    const result = assessAreaConfidence([], TARGET, { nowMs: NOW_MS });

    assert.equal(result.outcome, 'insufficient_information');
    assert.equal(result.corroborationReached, false);
    assert.equal(result.eligibleReportsCount, 0);
    assert.equal(result.distinctInstallationsCount, 0);
    assert.match(result.reason, /Missing reports never indicate clear/i);
  });

  it('returns insufficient_information for a single low visibility report', () => {
    const reports = [makeReport({ id: 'a', reporterId: 'inst-1' })];
    const result = assessAreaConfidence(reports, TARGET, { nowMs: NOW_MS });

    assert.equal(result.outcome, 'insufficient_information');
    assert.equal(result.corroborationReached, false);
    assert.equal(result.eligibleReportsCount, 1);
    assert.equal(result.distinctInstallationsCount, 1);
  });

  it('confirms low visibility when three distinct installations agree', () => {
    const reports = [
      makeReport({ id: '1', reporterId: 'inst-1', visibilityCategory: 'low_visibility' }),
      makeReport({ id: '2', reporterId: 'inst-2', visibilityCategory: 'low_visibility' }),
      makeReport({ id: '3', reporterId: 'inst-3', visibilityCategory: 'low_visibility' }),
    ];
    const result = assessAreaConfidence(reports, TARGET, { nowMs: NOW_MS });

    assert.equal(result.outcome, 'low_visibility_confirmed');
    assert.equal(result.corroborationReached, true);
    assert.equal(result.distinctInstallationsCount, 3);
    assert.equal(result.conflictingInstallationsCount, 0);
  });

  it('returns apparently_clear when three distinct installations agree on clear', () => {
    const reports = [
      makeReport({ id: '1', reporterId: 'inst-1', visibilityCategory: 'apparently_clear', visibilityRange: 'over_5km' }),
      makeReport({ id: '2', reporterId: 'inst-2', visibilityCategory: 'apparently_clear', visibilityRange: 'over_5km' }),
      makeReport({ id: '3', reporterId: 'inst-3', visibilityCategory: 'apparently_clear', visibilityRange: '1_to_5km' }),
    ];
    const result = assessAreaConfidence(reports, TARGET, { nowMs: NOW_MS });

    assert.equal(result.outcome, 'apparently_clear');
    assert.equal(result.corroborationReached, true);
    assert.equal(result.distinctInstallationsCount, 3);
    assert.equal(result.conflictingInstallationsCount, 0);
  });

  it('counts multiple reports from one installation only once', () => {
    const soloSpam = [
      makeReport({ id: '1', reporterId: 'inst-1', createdAt: minutesAgo(10) }),
      makeReport({ id: '2', reporterId: 'inst-1', createdAt: minutesAgo(6) }),
      makeReport({ id: '3', reporterId: 'inst-1', createdAt: minutesAgo(2) }),
    ];
    const soloResult = assessAreaConfidence(soloSpam, TARGET, { nowMs: NOW_MS });

    assert.equal(soloResult.outcome, 'insufficient_information');
    assert.equal(soloResult.eligibleReportsCount, 3);
    assert.equal(soloResult.distinctInstallationsCount, 1);
    assert.equal(soloResult.duplicateReportsCollapsed, 2);

    // Extra low reports from inst-1 must not outvote two distinct clear installations.
    const weightedCheck = [
      ...soloSpam,
      makeReport({ id: '4', reporterId: 'inst-2', visibilityCategory: 'apparently_clear' }),
      makeReport({ id: '5', reporterId: 'inst-3', visibilityCategory: 'apparently_clear' }),
    ];
    const weightedResult = assessAreaConfidence(weightedCheck, TARGET, { nowMs: NOW_MS });

    assert.equal(weightedResult.outcome, 'apparently_clear');
    assert.equal(weightedResult.distinctInstallationsCount, 3);
    assert.equal(weightedResult.categoryCounts.low_visibility, 1);
    assert.equal(weightedResult.categoryCounts.apparently_clear, 2);
    assert.equal(weightedResult.duplicateReportsCollapsed, 2);
  });

  it('excludes reports older than 30 minutes while keeping exact 30-minute reports', () => {
    const reports = [
      makeReport({ id: '1', reporterId: 'inst-1', createdAt: minutesAgo(30) }),
      makeReport({ id: '2', reporterId: 'inst-2', createdAt: minutesAgo(31) }),
      makeReport({ id: '3', reporterId: 'inst-3', createdAt: minutesAgo(90) }),
    ];
    const result = assessAreaConfidence(reports, TARGET, { nowMs: NOW_MS });

    assert.equal(result.outcome, 'insufficient_information');
    assert.equal(result.eligibleReportsCount, 1);
    assert.equal(result.staleExcludedCount, 2);
  });

  it('excludes future and invalid timestamps', () => {
    const reports = [
      makeReport({ id: '1', reporterId: 'inst-1', createdAt: minutesAgo(-5) }),
      makeReport({ id: '2', reporterId: 'inst-2', createdAt: 'not-a-timestamp' }),
      makeReport({ id: '3', reporterId: 'inst-3', createdAt: minutesAgo(4) }),
      makeReport({ id: '4', reporterId: 'inst-4', createdAt: minutesAgo(3) }),
    ];
    const result = assessAreaConfidence(reports, TARGET, { nowMs: NOW_MS });

    assert.equal(result.outcome, 'insufficient_information');
    assert.equal(result.futureExcludedCount, 1);
    assert.equal(result.invalidTimestampExcludedCount, 1);
    assert.equal(result.eligibleReportsCount, 2);
  });

  it('returns insufficient_information on conflicting reports below 2/3 agreement', () => {
    const tieReports = [
      makeReport({ id: '1', reporterId: 'inst-1', visibilityCategory: 'low_visibility' }),
      makeReport({ id: '2', reporterId: 'inst-2', visibilityCategory: 'low_visibility' }),
      makeReport({ id: '3', reporterId: 'inst-3', visibilityCategory: 'apparently_clear' }),
      makeReport({ id: '4', reporterId: 'inst-4', visibilityCategory: 'apparently_clear' }),
    ];
    const tieResult = assessAreaConfidence(tieReports, TARGET, { nowMs: NOW_MS });

    assert.equal(tieResult.outcome, 'insufficient_information');
    assert.equal(tieResult.corroborationReached, false);
    assert.equal(tieResult.conflictingInstallationsCount, 2);

    const splitThreeWay = [
      makeReport({ id: 'a', reporterId: 'inst-1', visibilityCategory: 'low_visibility' }),
      makeReport({ id: 'b', reporterId: 'inst-2', visibilityCategory: 'moderate_visibility' }),
      makeReport({ id: 'c', reporterId: 'inst-3', visibilityCategory: 'apparently_clear' }),
    ];
    const splitResult = assessAreaConfidence(splitThreeWay, TARGET, { nowMs: NOW_MS });

    assert.equal(splitResult.outcome, 'insufficient_information');
    assert.equal(splitResult.corroborationReached, false);
    assert.equal(splitResult.conflictingInstallationsCount, 2);
  });

  it('keeps moderate-only reports as evidence without confirming clear or low visibility', () => {
    const reports = [
      makeReport({ id: '1', reporterId: 'inst-1', visibilityCategory: 'moderate_visibility' }),
      makeReport({ id: '2', reporterId: 'inst-2', visibilityCategory: 'moderate_visibility' }),
      makeReport({ id: '3', reporterId: 'inst-3', visibilityCategory: 'moderate_visibility' }),
    ];
    const result = assessAreaConfidence(reports, TARGET, { nowMs: NOW_MS });

    assert.equal(result.outcome, 'insufficient_information');
    assert.equal(result.corroborationReached, false);
    assert.equal(result.categoryCounts.moderate_visibility, 3);
    assert.match(result.reason, /moderate/i);
  });

  it('excludes simulated reports mixed with real observations', () => {
    const reports = [
      makeReport({ id: '1', reporterId: 'inst-1', sourceType: 'user_submission' }),
      makeReport({ id: '2', reporterId: 'inst-2', sourceType: 'simulated' }),
      makeReport({ id: '3', reporterId: 'inst-3', sourceType: 'simulated' }),
    ];
    const result = assessAreaConfidence(reports, TARGET, { nowMs: NOW_MS });

    assert.equal(result.outcome, 'insufficient_information');
    assert.equal(result.eligibleReportsCount, 1);
    assert.equal(result.distinctInstallationsCount, 1);
    assert.equal(result.simulatedExcludedCount, 2);
  });

  it('excludes reports outside the 1 km radius', () => {
    const reports = [
      makeReport({ id: '1', reporterId: 'inst-1', latitude: TARGET.lat, longitude: TARGET.lng }),
      makeReport({ id: '2', reporterId: 'inst-2', latitude: TARGET.lat + 0.004, longitude: TARGET.lng }),
      makeReport({ id: '3', reporterId: 'inst-3', latitude: TARGET.lat + 0.015, longitude: TARGET.lng }),
    ];
    const result = assessAreaConfidence(reports, TARGET, { nowMs: NOW_MS });

    assert.equal(result.outcome, 'insufficient_information');
    assert.equal(result.eligibleReportsCount, 2);
    assert.equal(result.outsideRadiusExcludedCount, 1);
  });

  it('keeps legacy reports without reporterId visible without counting them as independent corroboration', () => {
    const reports = [
      makeReport({ id: '1', reporterId: undefined }),
      makeReport({ id: '2', reporterId: undefined }),
      makeReport({ id: '3', reporterId: undefined }),
    ];
    const result = assessAreaConfidence(reports, TARGET, { nowMs: NOW_MS });

    assert.equal(result.outcome, 'insufficient_information');
    assert.equal(result.eligibleReportsCount, 3);
    assert.equal(result.distinctInstallationsCount, 0);
    assert.equal(result.unattributedReportsCount, 3);
  });
});
