import { useCallback, useEffect, useMemo, useState } from 'react';
import { Header } from '../components/Header';
import { FogMap } from '../components/FogMap';
import { ObservationsPanel } from '../components/ObservationsPanel';
import { ConfidencePanel } from '../components/ConfidencePanel';
import { SimulatorPlaceholder } from '../components/SimulatorPlaceholder';
import type { SubmitObservationResult } from '../components/ObservationForm';
import { ApiError, mistlineApi } from '../services/api';
import {
  createObservation,
  getOrCreateReporterId,
  loadObservations,
  saveObservations,
} from '../services/observationStorage';
import type {
  AreaAssessment,
  AssessmentOutcome,
  Coordinates,
  FogObservation,
  NewObservationInput,
} from '../types/mistline';
import { assessAreaConfidence } from '../utils/confidenceEngine';

const TAGLINE = "Know where the fog is. Know what you don't know.";
const STORAGE_MODE: 'api' | 'local' = mistlineApi ? 'api' : 'local';

const OUTCOME_SUMMARY: Record<
  AssessmentOutcome,
  { value: string; tone: string }
> = {
  low_visibility_confirmed: {
    value: 'Confirmed low visibility',
    tone: 'text-amber-warn',
  },
  apparently_clear: {
    value: 'Apparently clear',
    tone: 'text-teal-deep',
  },
  insufficient_information: {
    value: 'Insufficient info',
    tone: 'text-slate-ink',
  },
};

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

export function DashboardPage() {
  const [observations, setObservations] = useState<FogObservation[]>(() =>
    STORAGE_MODE === 'local' ? loadObservations() : [],
  );
  const [isLoadingObservations, setIsLoadingObservations] = useState(
    STORAGE_MODE === 'api',
  );
  const [observationsError, setObservationsError] = useState<string | null>(null);
  const [observationsRefreshNonce, setObservationsRefreshNonce] = useState(0);

  const [selectedLocation, setSelectedLocation] = useState<Coordinates | null>(
    null,
  );
  const [assessmentLocation, setAssessmentLocation] =
    useState<Coordinates | null>(null);
  const [apiAssessment, setApiAssessment] = useState<AreaAssessment | null>(null);
  const [isLoadingAssessment, setIsLoadingAssessment] = useState(false);
  const [assessmentError, setAssessmentError] = useState<string | null>(null);
  const [assessmentRefreshNonce, setAssessmentRefreshNonce] = useState(0);

  const [nowMs, setNowMs] = useState(() => Date.now());
  // Nonces let repeated clicks at the same spot or refocusing the same report re-trigger effects.
  const [mapSelection, setMapSelection] = useState<{
    coords: Coordinates;
    nonce: number;
  } | null>(null);
  const [focusTarget, setFocusTarget] = useState<{
    coords: Coordinates;
    nonce: number;
  } | null>(null);

  useEffect(() => {
    if (STORAGE_MODE === 'local') {
      saveObservations(observations);
    }
  }, [observations]);

  useEffect(() => {
    if (!mistlineApi) {
      return;
    }

    const controller = new AbortController();
    setIsLoadingObservations(true);
    setObservationsError(null);

    mistlineApi
      .fetchObservations(controller.signal)
      .then((items) => {
        setObservations(items);
        setObservationsError(null);
      })
      .catch((error: unknown) => {
        if (isAbortError(error)) {
          return;
        }
        setObservationsError(
          error instanceof Error
            ? error.message
            : 'Could not load observations from backend.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingObservations(false);
        }
      });

    return () => controller.abort();
  }, [observationsRefreshNonce]);

  // Refresh the clock periodically so reports crossing the 30-minute cutoff age out in both modes.
  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
      if (STORAGE_MODE === 'api') {
        setAssessmentRefreshNonce((n) => n + 1);
      }
    }, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!mistlineApi || !assessmentLocation) {
      setApiAssessment(null);
      setAssessmentError(null);
      setIsLoadingAssessment(false);
      return;
    }

    const controller = new AbortController();
    setIsLoadingAssessment(true);
    setAssessmentError(null);

    mistlineApi
      .fetchAreaAssessment(assessmentLocation, { signal: controller.signal })
      .then((result) => {
        setApiAssessment(result);
        setAssessmentError(null);
      })
      .catch((error: unknown) => {
        if (isAbortError(error)) {
          return;
        }
        setAssessmentError(
          error instanceof Error
            ? error.message
            : 'Could not load area assessment from backend.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingAssessment(false);
        }
      });

    return () => controller.abort();
  }, [assessmentLocation, assessmentRefreshNonce]);

  const localAssessment = useMemo(
    () =>
      STORAGE_MODE === 'local' && assessmentLocation
        ? assessAreaConfidence(observations, assessmentLocation, { nowMs })
        : null,
    [observations, assessmentLocation, nowMs],
  );

  const assessment = STORAGE_MODE === 'api' ? apiAssessment : localAssessment;

  const handleRefresh = useCallback(() => {
    if (STORAGE_MODE === 'api') {
      setObservationsRefreshNonce((n) => n + 1);
      setAssessmentRefreshNonce((n) => n + 1);
    } else {
      setNowMs(Date.now());
    }
  }, []);

  function handleMapSelect(coords: Coordinates) {
    setSelectedLocation(coords);
    setAssessmentLocation(coords);
    setNowMs(Date.now());
    setMapSelection((prev) => ({ coords, nonce: (prev?.nonce ?? 0) + 1 }));
  }

  function handleDraftLocationChange(coords: Coordinates | null) {
    setSelectedLocation(coords);
    if (coords) {
      setAssessmentLocation(coords);
      setNowMs(Date.now());
    }
  }

  async function handleAddObservation(
    input: NewObservationInput,
  ): Promise<SubmitObservationResult> {
    if (mistlineApi) {
      try {
        const saved = await mistlineApi.submitObservation({
          ...input,
          reporterId: getOrCreateReporterId(),
          sourceType: 'user_submission',
        });
        const coords = { lat: saved.latitude, lng: saved.longitude };
        setObservations((prev) => [
          saved,
          ...prev.filter((item) => item.id !== saved.id),
        ]);
        setObservationsError(null);
        setAssessmentLocation(coords);
        setAssessmentRefreshNonce((n) => n + 1);
        setFocusTarget((prev) => ({ coords, nonce: (prev?.nonce ?? 0) + 1 }));
        return { ok: true };
      } catch (error) {
        if (error instanceof ApiError) {
          return { ok: false, error: error.message, details: error.details };
        }
        return {
          ok: false,
          error:
            error instanceof Error
              ? error.message
              : 'Could not submit observation to backend.',
        };
      }
    }

    const observation = createObservation(input);
    const coords = { lat: observation.latitude, lng: observation.longitude };
    setObservations((prev) => [observation, ...prev]);
    setAssessmentLocation(coords);
    setNowMs(Date.now());
    setFocusTarget((prev) => ({ coords, nonce: (prev?.nonce ?? 0) + 1 }));
    return { ok: true };
  }

  function handleDeleteObservation(id: string) {
    setObservations((prev) => prev.filter((item) => item.id !== id));
    setNowMs(Date.now());
  }

  function handleClearAll() {
    setObservations([]);
    setNowMs(Date.now());
  }

  function handleFocusLocation(coords: Coordinates) {
    setAssessmentLocation(coords);
    setNowMs(Date.now());
    setFocusTarget((prev) => ({ coords, nonce: (prev?.nonce ?? 0) + 1 }));
  }

  const areaSummary = assessment
    ? OUTCOME_SUMMARY[assessment.outcome]
    : assessmentError
      ? { value: 'Unavailable', tone: 'text-amber-warn' }
      : { value: 'Select location', tone: 'text-slate-ink' };

  const hasApiError = Boolean(observationsError || assessmentError);
  const headerModeLabel =
    STORAGE_MODE === 'api'
      ? hasApiError
        ? 'API error · Check backend'
        : 'Backend API configured'
      : 'Local storage · No backend';
  const headerModeTone =
    STORAGE_MODE === 'api' && !hasApiError ? 'teal' : 'amber';

  const summaryItems = [
    {
      label: STORAGE_MODE === 'api' ? 'Backend Reports' : 'Local Reports',
      value: isLoadingObservations && observations.length === 0 ? '…' : String(observations.length),
      note:
        STORAGE_MODE === 'api'
          ? observationsError
            ? 'Fetch failed'
            : 'Fetched from configured API'
          : observations.length === 0
            ? 'No submissions saved'
            : 'Stored in this browser only',
      tone: observationsError ? 'text-amber-warn' : 'text-midnight',
    },
    {
      label: 'Area Visibility',
      value: areaSummary.value,
      note: assessment
        ? `${assessment.distinctInstallationsCount} distinct installation(s) in ${assessment.radiusKm} km`
        : assessmentError
          ? 'Could not reach /assess'
          : 'Click map to assess 1 km area',
      tone: areaSummary.tone,
    },
    {
      label: 'Stale Excluded',
      value: assessment ? String(assessment.staleExcludedCount) : '—',
      note: 'Cutoff: 30 min window',
      tone: 'text-teal-deep',
    },
    {
      label: 'Storage Mode',
      value: STORAGE_MODE === 'api' ? 'Backend API' : 'Browser localStorage',
      note:
        STORAGE_MODE === 'api'
          ? 'Via VITE_MISTLINE_API_BASE_URL'
          : 'Not a cloud database',
      tone: 'text-teal-deep',
    },
  ];

  return (
    <div id="top" className="flex min-h-screen flex-col bg-mist text-midnight">
      <Header
        tagline={TAGLINE}
        modeLabel={headerModeLabel}
        modeTone={headerModeTone}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 sm:px-6 lg:px-8">
        <section
          aria-label="System overview"
          className="mb-5 grid grid-cols-2 divide-y divide-sage overflow-hidden rounded-md border border-sage-strong/90 bg-mist-light sm:grid-cols-4 sm:divide-x sm:divide-y-0"
        >
          {summaryItems.map((item) => (
            <div key={item.label} className="px-4 py-3">
              <p className="font-mono text-[10px] tracking-[0.1em] text-slate-ink uppercase">
                {item.label}
              </p>
              <p className={`mt-1 text-sm font-semibold tabular-nums ${item.tone}`}>
                {item.value}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-ink/80">{item.note}</p>
            </div>
          ))}
        </section>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <FogMap
              observations={observations}
              storageMode={STORAGE_MODE}
              selectedLocation={selectedLocation}
              assessmentLocation={assessmentLocation}
              assessmentOutcome={assessment?.outcome ?? null}
              focusTarget={focusTarget}
              onSelectLocation={handleMapSelect}
            />
          </div>
          <div className="lg:col-span-4">
            <ObservationsPanel
              observations={observations}
              storageMode={STORAGE_MODE}
              isLoadingObservations={isLoadingObservations}
              observationsError={observationsError}
              onRefresh={STORAGE_MODE === 'api' ? handleRefresh : undefined}
              mapSelection={mapSelection}
              onDraftLocationChange={handleDraftLocationChange}
              onSubmitObservation={handleAddObservation}
              onFocusLocation={handleFocusLocation}
              onDeleteObservation={
                STORAGE_MODE === 'local' ? handleDeleteObservation : undefined
              }
              onClearAll={STORAGE_MODE === 'local' ? handleClearAll : undefined}
            />
          </div>
          <div className="lg:col-span-8">
            <ConfidencePanel
              assessment={assessment}
              isLoading={isLoadingAssessment}
              error={assessmentError}
              onRetry={
                STORAGE_MODE === 'api'
                  ? () => setAssessmentRefreshNonce((n) => n + 1)
                  : undefined
              }
              sourceLabel={
                STORAGE_MODE === 'api' ? 'Python backend' : 'Browser engine'
              }
            />
          </div>
          <div className="lg:col-span-4">
            <SimulatorPlaceholder />
          </div>
        </div>
      </main>

      <footer className="mt-6 border-t border-white/10 bg-midnight text-sage/75">
        <div className="mx-auto flex max-w-[1440px] flex-col items-start justify-between gap-2 px-4 py-3.5 text-[11px] sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <p>
            <span className="font-semibold tracking-[0.16em] text-mist uppercase">
              MISTLINE
            </span>{' '}
            <span className="mx-1.5 text-sage/40">·</span>
            Localized fog intelligence &amp; visibility monitoring interface
          </p>
          <p className="font-mono text-[10px] tracking-[0.06em] text-sage/60 uppercase">
            {STORAGE_MODE === 'api'
              ? 'Backend API mode · Not deployed to AWS'
              : 'Local browser storage · No backend connected'}
          </p>
        </div>
      </footer>
    </div>
  );
}
