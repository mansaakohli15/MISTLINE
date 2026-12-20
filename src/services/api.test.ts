import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ApiError,
  createMistlineApi,
  normalizeApiBaseUrl,
  parseAreaAssessment,
  parseObservation,
} from './api.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const VALID_OBSERVATION = {
  id: 'obs-123',
  latitude: 51.5074,
  longitude: -0.1278,
  visibilityCategory: 'low_visibility',
  visibilityRange: '50_to_200m',
  description: 'Dense bank near river',
  createdAt: '2026-12-20T06:00:00.000Z',
  sourceType: 'user_submission',
  verificationStatus: 'unverified',
  reporterId: 'inst-abc',
};

const VALID_ASSESSMENT = {
  outcome: 'insufficient_information',
  targetLocation: { lat: 51.5074, lng: -0.1278 },
  radiusKm: 1,
  maxAgeMinutes: 30,
  assessedAt: '2026-12-20T06:05:00.000Z',
  corroborationReached: false,
  minimumInstallations: 3,
  eligibleReportsCount: 1,
  distinctInstallationsCount: 1,
  duplicateReportsCollapsed: 0,
  unattributedReportsCount: 0,
  staleExcludedCount: 0,
  futureExcludedCount: 0,
  invalidTimestampExcludedCount: 0,
  outsideRadiusExcludedCount: 0,
  simulatedExcludedCount: 0,
  conflictingInstallationsCount: 0,
  categoryCounts: {
    low_visibility: 1,
    moderate_visibility: 0,
    apparently_clear: 0,
  },
  eligibleCategoryCounts: {
    low_visibility: 1,
    moderate_visibility: 0,
    apparently_clear: 0,
  },
  latestEligibleAt: '2026-12-20T06:00:00.000Z',
  reason: 'Only 1 distinct installation reported within 1 km; at least 3 are required for corroboration.',
  notes: [],
};

describe('normalizeApiBaseUrl', () => {
  it('normalizes valid http/https URLs and rejects invalid values', () => {
    assert.equal(normalizeApiBaseUrl('  http://127.0.0.1:8000///  '), 'http://127.0.0.1:8000');
    assert.equal(normalizeApiBaseUrl('https://example.lambda-url.us-east-1.on.aws/'), 'https://example.lambda-url.us-east-1.on.aws');
    assert.equal(normalizeApiBaseUrl(''), null);
    assert.equal(normalizeApiBaseUrl('   '), null);
    assert.equal(normalizeApiBaseUrl('ftp://example.com'), null);
    assert.equal(normalizeApiBaseUrl('not-a-url'), null);
  });
});

describe('response validators', () => {
  it('validates observations and rejects malformed fields', () => {
    const parsed = parseObservation(VALID_OBSERVATION);
    assert.equal(parsed.id, 'obs-123');
    assert.equal(parsed.reporterId, 'inst-abc');

    assert.throws(
      () => parseObservation({ ...VALID_OBSERVATION, latitude: 120 }),
      ApiError,
    );
    assert.throws(
      () => parseObservation({ ...VALID_OBSERVATION, visibilityCategory: 'unknown' }),
      ApiError,
    );
    assert.throws(
      () => parseObservation({ ...VALID_OBSERVATION, createdAt: 'not-a-date' }),
      ApiError,
    );
  });

  it('validates assessments and rejects invalid outcomes or counts', () => {
    const parsed = parseAreaAssessment(VALID_ASSESSMENT);
    assert.equal(parsed.outcome, 'insufficient_information');
    assert.equal(parsed.categoryCounts.low_visibility, 1);

    assert.throws(
      () => parseAreaAssessment({ ...VALID_ASSESSMENT, outcome: 'maybe_clear' }),
      ApiError,
    );
    assert.throws(
      () => parseAreaAssessment({ ...VALID_ASSESSMENT, staleExcludedCount: -1 }),
      ApiError,
    );
    assert.throws(
      () => parseAreaAssessment({ ...VALID_ASSESSMENT, categoryCounts: {} }),
      ApiError,
    );
  });
});

describe('createMistlineApi', () => {
  it('fetches and validates observations from GET /observations', async () => {
    const calls: string[] = [];
    const api = createMistlineApi('http://127.0.0.1:8000/', async (input) => {
      calls.push(String(input));
      return jsonResponse({ observations: [VALID_OBSERVATION], count: 1 });
    });

    const items = await api.fetchObservations();
    assert.deepEqual(calls, ['http://127.0.0.1:8000/observations']);
    assert.equal(items.length, 1);
    assert.equal(items[0].id, 'obs-123');
  });

  it('rejects malformed GET /observations payloads', async () => {
    const api = createMistlineApi('http://127.0.0.1:8000', async () =>
      jsonResponse({ items: [] }),
    );
    await assert.rejects(() => api.fetchObservations(), ApiError);
  });

  it('submits observations with reporterId and blocks simulated submissions', async () => {
    let sentUrl = '';
    let sentMethod = '';
    let sentBody: Record<string, unknown> = {};

    const api = createMistlineApi('http://127.0.0.1:8000', async (input, init) => {
      sentUrl = String(input);
      sentMethod = init?.method ?? '';
      sentBody = JSON.parse(String(init?.body ?? '{}'));
      return jsonResponse(VALID_OBSERVATION, 201);
    });

    const created = await api.submitObservation({
      latitude: 51.5074,
      longitude: -0.1278,
      visibilityCategory: 'low_visibility',
      visibilityRange: '50_to_200m',
      description: '  Dense bank near river  ',
      reporterId: '  inst-abc  ',
    });

    assert.equal(sentUrl, 'http://127.0.0.1:8000/observations');
    assert.equal(sentMethod, 'POST');
    assert.equal(sentBody.reporterId, 'inst-abc');
    assert.equal(sentBody.description, 'Dense bank near river');
    assert.equal(sentBody.sourceType, 'user_submission');
    assert.equal(created.verificationStatus, 'unverified');

    let calledOnBlocked = false;
    const guardApi = createMistlineApi('http://127.0.0.1:8000', async () => {
      calledOnBlocked = true;
      return jsonResponse({}, 201);
    });

    await assert.rejects(
      () =>
        guardApi.submitObservation({
          latitude: 51.5,
          longitude: -0.1,
          visibilityCategory: 'low_visibility',
          visibilityRange: '50_to_200m',
          reporterId: 'inst-abc',
          // Force runtime test of simulated submission guard.
          sourceType: 'simulated' as 'user_submission',
        }),
      ApiError,
    );
    await assert.rejects(
      () =>
        guardApi.submitObservation({
          latitude: 51.5,
          longitude: -0.1,
          visibilityCategory: 'low_visibility',
          visibilityRange: '50_to_200m',
          reporterId: '   ',
        }),
      ApiError,
    );
    assert.equal(calledOnBlocked, false);
  });

  it('fetches and validates area assessment from GET /assess', async () => {
    let requestedUrl = '';
    const api = createMistlineApi('http://127.0.0.1:8000', async (input) => {
      requestedUrl = String(input);
      return jsonResponse(VALID_ASSESSMENT);
    });

    const assessment = await api.fetchAreaAssessment(
      { lat: 51.5074, lng: -0.1278 },
      { radiusKm: 1, maxAgeMinutes: 30 },
    );
    assert.equal(
      requestedUrl,
      'http://127.0.0.1:8000/assess?lat=51.5074&lng=-0.1278&radiusKm=1&maxAgeMinutes=30',
    );
    assert.equal(assessment.outcome, 'insufficient_information');
  });

  it('surfaces backend validation errors and network failures', async () => {
    const errorApi = createMistlineApi('http://127.0.0.1:8000', async () =>
      jsonResponse(
        {
          error: 'Invalid observation payload.',
          details: ['latitude must be a finite number between -90 and 90.'],
        },
        400,
      ),
    );

    await assert.rejects(
      () =>
        errorApi.submitObservation({
          latitude: 51.5,
          longitude: -0.1,
          visibilityCategory: 'low_visibility',
          visibilityRange: '50_to_200m',
          reporterId: 'inst-abc',
        }),
      (err: unknown) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.status, 400);
        assert.equal(err.message, 'Invalid observation payload.');
        assert.deepEqual(err.details, ['latitude must be a finite number between -90 and 90.']);
        return true;
      },
    );

    const offlineApi = createMistlineApi('http://127.0.0.1:8000', async () => {
      throw new TypeError('Failed to fetch');
    });
    await assert.rejects(
      () => offlineApi.fetchObservations(),
      (err: unknown) => {
        assert.ok(err instanceof ApiError);
        assert.match(err.message, /Could not reach/i);
        return true;
      },
    );
  });
});
