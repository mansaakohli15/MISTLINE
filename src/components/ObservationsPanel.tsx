import { ClipboardList, RefreshCw } from 'lucide-react';
import type {
  Coordinates,
  FogObservation,
  NewObservationInput,
} from '../types/mistline';
import {
  ObservationForm,
  type SubmitObservationResult,
} from './ObservationForm';
import { ObservationList } from './ObservationList';
import { SectionCard } from './SectionCard';

interface ObservationsPanelProps {
  observations: FogObservation[];
  storageMode: 'api' | 'local';
  isLoadingObservations?: boolean;
  observationsError?: string | null;
  onRefresh?: () => void;
  mapSelection: { coords: Coordinates; nonce: number } | null;
  onDraftLocationChange: (coords: Coordinates | null) => void;
  onSubmitObservation: (
    input: NewObservationInput,
  ) => Promise<SubmitObservationResult> | SubmitObservationResult;
  onFocusLocation: (coords: Coordinates) => void;
  onDeleteObservation?: (id: string) => void;
  onClearAll?: () => void;
}

export function ObservationsPanel({
  observations,
  storageMode,
  isLoadingObservations = false,
  observationsError = null,
  onRefresh,
  mapSelection,
  onDraftLocationChange,
  onSubmitObservation,
  onFocusLocation,
  onDeleteObservation,
  onClearAll,
}: ObservationsPanelProps) {
  const lowCount = observations.filter(
    (item) => item.visibilityCategory === 'low_visibility',
  ).length;
  const moderateCount = observations.filter(
    (item) => item.visibilityCategory === 'moderate_visibility',
  ).length;
  const clearCount = observations.filter(
    (item) => item.visibilityCategory === 'apparently_clear',
  ).length;

  return (
    <SectionCard
      id="observations-panel"
      eyebrow={
        storageMode === 'api'
          ? 'Field Reports · Backend API'
          : 'Field Reports · Local Browser'
      }
      title="Observation Status"
      subtitle={
        storageMode === 'api'
          ? 'Submit and inspect unverified visibility reports from the configured backend.'
          : 'Submit and inspect unverified visibility reports stored in this browser.'
      }
      icon={ClipboardList}
      badgeText={
        storageMode === 'api'
          ? `${observations.length} fetched`
          : `${observations.length} local`
      }
      badgeTone={observations.length > 0 ? 'teal' : 'neutral'}
      bodyClassName="flex flex-col divide-y divide-sage p-0"
      className="h-full"
      headerRight={
        storageMode === 'api' && onRefresh ? (
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoadingObservations}
            title="Refresh observations from backend"
            aria-label="Refresh observations from backend"
            className="inline-flex h-6 w-6 items-center justify-center rounded-sm border border-sage-strong bg-mist-light text-teal-deep transition-colors hover:bg-sage disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3 w-3 ${isLoadingObservations ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </button>
        ) : null
      }
    >
      <dl className="grid grid-cols-3 divide-x divide-sage bg-mist/50 text-center">
        <div className="px-2 py-2.5">
          <dt className="font-mono text-[9px] tracking-[0.08em] text-slate-ink uppercase">
            Low vis
          </dt>
          <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-amber-warn">
            {observations.length > 0 ? lowCount : '—'}
          </dd>
        </div>
        <div className="px-2 py-2.5">
          <dt className="font-mono text-[9px] tracking-[0.08em] text-slate-ink uppercase">
            Moderate
          </dt>
          <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-midnight">
            {observations.length > 0 ? moderateCount : '—'}
          </dd>
        </div>
        <div className="px-2 py-2.5">
          <dt className="font-mono text-[9px] tracking-[0.08em] text-slate-ink uppercase">
            Clear
          </dt>
          <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-teal-deep">
            {observations.length > 0 ? clearCount : '—'}
          </dd>
        </div>
      </dl>

      <ObservationForm
        storageMode={storageMode}
        mapSelection={mapSelection}
        onDraftLocationChange={onDraftLocationChange}
        onSubmitObservation={onSubmitObservation}
      />

      <ObservationList
        observations={observations}
        storageMode={storageMode}
        isLoading={isLoadingObservations}
        error={observationsError}
        onRetry={onRefresh}
        onFocusLocation={onFocusLocation}
        onDeleteObservation={onDeleteObservation}
        onClearAll={onClearAll}
      />
    </SectionCard>
  );
}
