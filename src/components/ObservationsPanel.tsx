import { ClipboardList } from 'lucide-react';
import type {
  Coordinates,
  FogObservation,
  NewObservationInput,
} from '../types/mistline';
import { ObservationForm } from './ObservationForm';
import { ObservationList } from './ObservationList';
import { SectionCard } from './SectionCard';

interface ObservationsPanelProps {
  observations: FogObservation[];
  mapSelection: { coords: Coordinates; nonce: number } | null;
  onDraftLocationChange: (coords: Coordinates | null) => void;
  onSubmitObservation: (input: NewObservationInput) => void;
  onFocusLocation: (coords: Coordinates) => void;
  onDeleteObservation: (id: string) => void;
  onClearAll: () => void;
}

export function ObservationsPanel({
  observations,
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
      eyebrow="Field Reports · Local Browser"
      title="Observation Status"
      subtitle="Submit and inspect unverified visibility reports stored in this browser."
      icon={ClipboardList}
      badgeText={`${observations.length} local`}
      badgeTone={observations.length > 0 ? 'teal' : 'neutral'}
      bodyClassName="flex flex-col divide-y divide-sage p-0"
      className="h-full"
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
        mapSelection={mapSelection}
        onDraftLocationChange={onDraftLocationChange}
        onSubmitObservation={onSubmitObservation}
      />

      <ObservationList
        observations={observations}
        onFocusLocation={onFocusLocation}
        onDeleteObservation={onDeleteObservation}
        onClearAll={onClearAll}
      />
    </SectionCard>
  );
}
