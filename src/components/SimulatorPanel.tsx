import { useState } from 'react';
import { FlaskConical, Play, RotateCcw } from 'lucide-react';
import type { AssessmentOutcome } from '../types/mistline';
import {
  SIMULATION_SCENARIOS,
  type SimulationRunResult,
  type SimulationScenarioId,
  runSimulationScenario,
} from '../utils/simulation';
import { getRangeLabel } from '../utils/visibility';
import { SectionCard } from './SectionCard';

const OUTCOME_LABELS: Record<
  AssessmentOutcome,
  { label: string; badgeClass: string }
> = {
  low_visibility_confirmed: {
    label: 'Confirmed low visibility',
    badgeClass: 'border-amber-border bg-amber-surface text-amber-warn',
  },
  apparently_clear: {
    label: 'Apparently clear',
    badgeClass: 'border-teal-muted/40 bg-teal-muted/12 text-teal-deep',
  },
  insufficient_information: {
    label: 'Insufficient information',
    badgeClass: 'border-dashed border-sage-strong bg-mist text-slate-ink',
  },
};

function formatUtcShort(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

export function SimulatorPanel() {
  const [selectedId, setSelectedId] =
    useState<SimulationScenarioId>('dense_fog_band');
  const [result, setResult] = useState<SimulationRunResult | null>(null);

  const selectedScenario =
    SIMULATION_SCENARIOS.find((item) => item.id === selectedId) ??
    SIMULATION_SCENARIOS[0];

  function handleRun(scenarioId: SimulationScenarioId) {
    setSelectedId(scenarioId);
    setResult(runSimulationScenario(scenarioId));
  }

  function handleReset() {
    setResult(null);
  }

  return (
    <SectionCard
      id="simulator-panel"
      eyebrow="Local Sandbox · Simulated Only"
      title="Fog Event Simulator"
      subtitle="Run deterministic scenarios in isolation — never sent to the API or mixed with live data."
      icon={FlaskConical}
      badgeText={result ? 'Simulated active' : 'Isolated'}
      badgeTone={result ? 'amber' : 'dashed'}
      bodyClassName="flex flex-col gap-3.5 p-4"
      className="h-full"
    >
      <div className="space-y-3 rounded-sm border border-dashed border-sage-strong bg-mist/60 p-3.5 mist-hatch">
        <fieldset>
          <legend className="mb-1.5 font-mono text-[10px] font-semibold tracking-[0.08em] text-teal-deep uppercase">
            Select scenario
          </legend>
          <div className="grid grid-cols-3 gap-1.5">
            {SIMULATION_SCENARIOS.map((scenario) => {
              const active = selectedId === scenario.id;
              return (
                <button
                  key={scenario.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleRun(scenario.id)}
                  className={`rounded-sm border px-2 py-1.5 text-[11px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-muted ${
                    active
                      ? 'border-midnight bg-midnight text-mist'
                      : 'border-sage-strong bg-mist-light text-midnight hover:bg-sage/60'
                  }`}
                >
                  {scenario.shortLabel}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="space-y-1">
          <p className="text-[11px] leading-relaxed text-slate-ink">
            <strong className="font-semibold text-midnight">
              {selectedScenario.name}:
            </strong>{' '}
            {selectedScenario.summary}
          </p>
          <p className="text-[10px] leading-snug text-teal-deep">
            Expected outcome: {selectedScenario.expectedLesson}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleRun(selectedId)}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-sm bg-midnight px-3 py-1.5 text-xs font-semibold text-mist transition-colors hover:bg-midnight-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-muted sm:flex-none"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{result ? 'Re-run scenario' : 'Run simulation'}</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            disabled={!result}
            className="inline-flex items-center justify-center gap-1.5 rounded-sm border border-sage-strong bg-mist-light px-3 py-1.5 text-xs font-medium text-midnight transition-colors hover:bg-sage disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {result ? (
        <div
          aria-live="polite"
          className="space-y-3 rounded-sm border border-amber-border/90 border-l-4 border-l-amber-warn bg-mist-light p-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[9px] font-semibold tracking-[0.1em] text-amber-warn uppercase">
              Simulated Result · Not Live Data
            </span>
            <span
              className={`rounded-sm border px-2 py-0.5 font-mono text-[9px] font-semibold uppercase ${OUTCOME_LABELS[result.assessment.outcome].badgeClass}`}
            >
              {OUTCOME_LABELS[result.assessment.outcome].label}
            </span>
          </div>

          <p className="text-[11px] leading-relaxed text-midnight">
            {result.assessment.reason}
          </p>

          <p className="font-mono text-[10px] text-slate-ink">
            Simulated ref clock:{' '}
            <strong className="text-midnight">
              {formatUtcShort(result.assessment.assessedAt)}
            </strong>{' '}
            · {result.referenceLocation.lat.toFixed(4)},{' '}
            {result.referenceLocation.lng.toFixed(4)}
          </p>

          <dl className="grid grid-cols-3 divide-x divide-sage rounded-sm border border-sage bg-mist/60 text-center">
            <div className="px-2 py-1.5">
              <dt className="font-mono text-[9px] text-slate-ink uppercase">
                Generated
              </dt>
              <dd className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-midnight">
                {result.observations.length}
              </dd>
            </div>
            <div className="px-2 py-1.5">
              <dt className="font-mono text-[9px] text-slate-ink uppercase">
                Eligible
              </dt>
              <dd className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-teal-deep">
                {result.assessment.eligibleReportsCount}
              </dd>
            </div>
            <div className="px-2 py-1.5">
              <dt className="font-mono text-[9px] text-slate-ink uppercase">
                Excluded
              </dt>
              <dd className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-amber-warn">
                {result.excludedCount}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] text-slate-ink">
            <span>
              Installations:{' '}
              <strong className="text-midnight">
                {result.assessment.distinctInstallationsCount}/
                {result.assessment.minimumInstallations}
              </strong>
            </span>
            <span>
              Stale:{' '}
              <strong className="text-midnight">
                {result.assessment.staleExcludedCount}
              </strong>
            </span>
            <span>
              Collapsed:{' '}
              <strong className="text-midnight">
                {result.assessment.duplicateReportsCollapsed}
              </strong>
            </span>
          </div>

          <ul className="max-h-[180px] divide-y divide-sage overflow-y-auto rounded-sm border border-sage bg-mist/40">
            {result.observations.map((obs) => {
              const age = result.observationAgesMinutes[obs.id];
              const isStale = age > result.assessment.maxAgeMinutes;
              return (
                <li key={obs.id} className="space-y-1 px-2.5 py-2 text-[10px]">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1 rounded-sm border border-dashed border-amber-border bg-amber-surface px-1.5 py-0.5 font-mono text-[9px] font-semibold text-amber-warn uppercase">
                      Simulated
                    </span>
                    <span
                      className={`font-mono ${isStale ? 'font-semibold text-amber-warn' : 'text-slate-ink'}`}
                    >
                      {obs.createdAt.slice(11, 16)} UTC ({age}m old)
                      {isStale ? ' · Stale' : ''}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-midnight">
                    <span className="font-medium">
                      Low vis · {getRangeLabel(obs.visibilityRange)}
                    </span>
                    <span className="font-mono text-[9px] text-slate-ink">
                      {obs.reporterId}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <p className="rounded-sm border border-sage bg-mist/40 px-3 py-2.5 text-[11px] leading-relaxed text-slate-ink">
          Choose a scenario and click <strong className="text-midnight">Run simulation</strong>{' '}
          to preview how corroboration, sparse coverage, and stale decay affect
          the assessment. Nothing here is saved or transmitted.
        </p>
      )}

      <p className="mt-auto text-[10px] leading-snug text-slate-ink/85">
        Local sandbox only: uses the same 1 km, 30-minute, 3-installation, and
        2/3 agreement rules in isolation. Never written to{' '}
        <code className="font-mono text-midnight">localStorage</code>, DynamoDB,
        or the live API.
      </p>
    </SectionCard>
  );
}
