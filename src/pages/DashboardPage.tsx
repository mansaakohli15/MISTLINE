import { useEffect, useMemo, useState } from 'react';
import { Header } from '../components/Header';
import { FogMap } from '../components/FogMap';
import { ObservationsPanel } from '../components/ObservationsPanel';
import { ConfidencePanel } from '../components/ConfidencePanel';
import { SimulatorPlaceholder } from '../components/SimulatorPlaceholder';
import {
  createObservation,
  loadObservations,
  saveObservations,
} from '../services/observationStorage';
import type {
  AssessmentOutcome,
  Coordinates,
  FogObservation,
  NewObservationInput,
} from '../types/mistline';
import { assessAreaConfidence } from '../utils/confidenceEngine';

const TAGLINE = "Know where the fog is. Know what you don't know.";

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

export function DashboardPage() {
  const [observations, setObservations] = useState<FogObservation[]>(() =>
    loadObservations(),
  );
  const [selectedLocation, setSelectedLocation] = useState<Coordinates | null>(
    null,
  );
  const [assessmentLocation, setAssessmentLocation] =
    useState<Coordinates | null>(null);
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
    saveObservations(observations);
  }, [observations]);

  // Refresh the assessment clock periodically so reports crossing the 30-minute cutoff age out live.
  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const assessment = useMemo(
    () =>
      assessmentLocation
        ? assessAreaConfidence(observations, assessmentLocation, { nowMs })
        : null,
    [observations, assessmentLocation, nowMs],
  );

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

  function handleAddObservation(input: NewObservationInput) {
    const observation = createObservation(input);
    const coords = { lat: observation.latitude, lng: observation.longitude };
    setObservations((prev) => [observation, ...prev]);
    setAssessmentLocation(coords);
    setNowMs(Date.now());
    setFocusTarget((prev) => ({ coords, nonce: (prev?.nonce ?? 0) + 1 }));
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
    : { value: 'Select location', tone: 'text-slate-ink' };

  const summaryItems = [
    {
      label: 'Local Reports',
      value: String(observations.length),
      note:
        observations.length === 0
          ? 'No submissions saved'
          : 'Stored in this browser only',
      tone: 'text-midnight',
    },
    {
      label: 'Area Visibility',
      value: areaSummary.value,
      note: assessment
        ? `${assessment.distinctInstallationsCount} distinct installation(s) in ${assessment.radiusKm} km`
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
      value: 'Browser localStorage',
      note: 'Not a cloud database',
      tone: 'text-teal-deep',
    },
  ];

  return (
    <div id="top" className="flex min-h-screen flex-col bg-mist text-midnight">
      <Header tagline={TAGLINE} />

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
              mapSelection={mapSelection}
              onDraftLocationChange={handleDraftLocationChange}
              onSubmitObservation={handleAddObservation}
              onFocusLocation={handleFocusLocation}
              onDeleteObservation={handleDeleteObservation}
              onClearAll={handleClearAll}
            />
          </div>
          <div className="lg:col-span-8">
            <ConfidencePanel assessment={assessment} />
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
            Local browser storage · No backend connected
          </p>
        </div>
      </footer>
    </div>
  );
}
