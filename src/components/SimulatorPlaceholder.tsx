import { FlaskConical, Play } from 'lucide-react';
import { SectionCard } from './SectionCard';

const PLANNED_SCENARIOS = [
  'Dense fog band',
  'Stale report decay',
  'Sparse coverage gap',
];

export function SimulatorPlaceholder() {
  return (
    <SectionCard
      id="simulator-panel"
      eyebrow="Sandbox Environment"
      title="Fog Event Simulator"
      subtitle="Kept separate from field data so test events cannot be mistaken for live reports."
      icon={FlaskConical}
      badgeText="Unavailable"
      badgeTone="dashed"
      className="h-full"
    >
      <div className="flex h-full flex-col justify-between gap-4 rounded-sm border border-dashed border-sage-strong bg-mist/60 p-4 mist-hatch">
        <div>
          <h3 className="text-xs font-semibold text-midnight">
            Scenario controls not yet active
          </h3>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-ink">
            Planned scenarios will let you verify how the map key, staleness
            warnings, and confidence indicators behave under changing conditions
            without altering real observations.
          </p>

          <div className="mt-3.5 flex flex-wrap gap-2">
            {PLANNED_SCENARIOS.map((scenario) => (
              <span
                key={scenario}
                className="rounded-sm border border-sage-strong bg-mist-light/90 px-2.5 py-1 font-mono text-[10px] text-slate-ink"
              >
                {scenario}
              </span>
            ))}
          </div>
        </div>

        <button
          type="button"
          disabled
          className="inline-flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-sm border border-sage-strong bg-mist-light px-3.5 py-2 text-xs font-semibold text-slate-ink/70 sm:w-fit"
        >
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Run simulation (coming later)</span>
        </button>
      </div>
    </SectionCard>
  );
}
