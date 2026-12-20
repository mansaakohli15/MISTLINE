import {
  AlertCircle,
  Clock,
  Crosshair,
  Loader2,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { AreaAssessment, AssessmentOutcome } from '../types/mistline';
import {
  ASSESSMENT_MAX_AGE_MINUTES,
  ASSESSMENT_RADIUS_KM,
  MIN_DISTINCT_INSTALLATIONS,
} from '../utils/confidenceEngine';
import { formatTimestamp } from '../utils/visibility';
import { SectionCard } from './SectionCard';

interface ConfidencePanelProps {
  assessment: AreaAssessment | null;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  sourceLabel?: string;
}

const OUTCOME_DISPLAY: Record<
  AssessmentOutcome,
  {
    label: string;
    badgeTone: 'amber' | 'teal' | 'dashed';
    cardClass: string;
    icon: typeof ShieldAlert;
  }
> = {
  low_visibility_confirmed: {
    label: 'Confirmed low visibility',
    badgeTone: 'amber',
    cardClass: 'border-l-amber-warn bg-amber-surface/60',
    icon: ShieldAlert,
  },
  apparently_clear: {
    label: 'Apparently clear',
    badgeTone: 'teal',
    cardClass: 'border-l-teal-muted bg-teal-muted/10',
    icon: ShieldCheck,
  },
  insufficient_information: {
    label: 'Insufficient information',
    badgeTone: 'dashed',
    cardClass: 'border-l-sage-strong bg-mist/60 mist-hatch',
    icon: ShieldAlert,
  },
};

export function ConfidencePanel({
  assessment,
  isLoading = false,
  error = null,
  onRetry,
  sourceLabel,
}: ConfidencePanelProps) {
  const halfWindow = Math.round(ASSESSMENT_MAX_AGE_MINUTES * 0.5);

  if (error && !assessment) {
    return (
      <SectionCard
        id="confidence-panel"
        eyebrow="Explainable Assessment Engine"
        title="Confidence & Data Freshness"
        subtitle={`Groups non-simulated reports within ${ASSESSMENT_RADIUS_KM} km and ${ASSESSMENT_MAX_AGE_MINUTES} min using Haversine distance.`}
        icon={ShieldAlert}
        badgeText="Assessment error"
        badgeTone="amber"
        className="h-full"
      >
        <div
          role="alert"
          className="space-y-2.5 rounded-sm border border-amber-border bg-amber-surface p-4 text-xs text-amber-warn"
        >
          <p className="flex items-start gap-2 font-medium">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </p>
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="rounded-sm border border-amber-border bg-mist-light px-2.5 py-1 font-mono text-[10px] font-medium text-midnight uppercase hover:bg-sage"
            >
              Retry assessment
            </button>
          ) : null}
        </div>
      </SectionCard>
    );
  }

  if (isLoading && !assessment) {
    return (
      <SectionCard
        id="confidence-panel"
        eyebrow="Explainable Assessment Engine"
        title="Confidence & Data Freshness"
        subtitle={`Groups non-simulated reports within ${ASSESSMENT_RADIUS_KM} km and ${ASSESSMENT_MAX_AGE_MINUTES} min using Haversine distance.`}
        icon={ShieldAlert}
        badgeText="Loading"
        badgeTone="neutral"
        className="h-full"
      >
        <div className="flex items-center gap-2.5 rounded-sm border border-sage bg-mist/60 px-4 py-5 text-xs text-slate-ink">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-teal-deep" aria-hidden="true" />
          <span>Fetching area assessment from backend...</span>
        </div>
      </SectionCard>
    );
  }

  if (!assessment) {
    return (
      <SectionCard
        id="confidence-panel"
        eyebrow="Explainable Assessment Engine"
        title="Confidence & Data Freshness"
        subtitle={`Groups non-simulated reports within ${ASSESSMENT_RADIUS_KM} km and ${ASSESSMENT_MAX_AGE_MINUTES} min using Haversine distance.`}
        icon={ShieldAlert}
        badgeText="Select location"
        badgeTone="dashed"
        bodyClassName="p-0 flex flex-col divide-y divide-sage"
        className="h-full"
      >
        <div className="p-5">
          <div className="flex items-start gap-3 rounded-sm border border-dashed border-sage-strong bg-mist/60 p-4 mist-hatch">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm border border-sage-strong bg-mist-light text-teal-deep">
              <Crosshair className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-xs font-semibold text-midnight">
                No map location selected for assessment
              </h3>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-ink">
                Click any point on the map (opens near Jabalpur, India), enter
                coordinates, or focus a saved report to evaluate visibility,
                corroboration, freshness, and coverage. Blank areas mean missing
                data, not clear weather.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 divide-y divide-sage bg-mist/40 text-[11px] text-slate-ink sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="px-4 py-3">
            <p className="font-mono text-[10px] font-semibold tracking-[0.08em] text-teal-deep uppercase">
              Radius
            </p>
            <p className="mt-0.5 text-midnight">{ASSESSMENT_RADIUS_KM} km Haversine</p>
          </div>
          <div className="px-4 py-3">
            <p className="font-mono text-[10px] font-semibold tracking-[0.08em] text-teal-deep uppercase">
              Freshness window
            </p>
            <p className="mt-0.5 text-midnight">
              Up to {ASSESSMENT_MAX_AGE_MINUTES} minutes old
            </p>
          </div>
          <div className="px-4 py-3">
            <p className="font-mono text-[10px] font-semibold tracking-[0.08em] text-teal-deep uppercase">
              Corroboration
            </p>
            <p className="mt-0.5 text-midnight">
              {MIN_DISTINCT_INSTALLATIONS}+ installations &amp; 2/3 agreement
            </p>
          </div>
        </div>
      </SectionCard>
    );
  }

  const outcomeDisplay = OUTCOME_DISPLAY[assessment.outcome];
  const OutcomeIcon = outcomeDisplay.icon;
  const futureOrInvalidCount =
    assessment.futureExcludedCount + assessment.invalidTimestampExcludedCount;

  return (
    <SectionCard
      id="confidence-panel"
      eyebrow={
        sourceLabel
          ? `Explainable Assessment Engine · ${sourceLabel}`
          : 'Explainable Assessment Engine'
      }
      title="Confidence & Data Freshness"
      subtitle="Rule-based assessment with no invented confidence percentages or hidden assumptions."
      icon={OutcomeIcon}
      badgeText={isLoading ? 'Refreshing...' : outcomeDisplay.label}
      badgeTone={isLoading ? 'neutral' : outcomeDisplay.badgeTone}
      bodyClassName="p-0 flex flex-col divide-y divide-sage"
      className="h-full"
    >
      {error ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 border-b border-amber-border bg-amber-surface px-5 py-2 text-[11px] text-amber-warn"
        >
          <span>{error}</span>
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="shrink-0 font-mono text-[10px] font-semibold uppercase hover:underline"
            >
              Retry
            </button>
          ) : null}
        </div>
      ) : null}

      {/* 1. Current Visibility */}
      <div className={`border-l-4 px-5 py-4 ${outcomeDisplay.cardClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono text-[10px] font-semibold tracking-[0.12em] text-teal-deep uppercase">
            Current Visibility
          </p>
          <span className="font-mono text-[10px] tracking-[0.06em] text-slate-ink uppercase">
            {assessment.corroborationReached
              ? 'Corroboration reached'
              : 'Corroboration not reached'}
          </span>
        </div>
        <h3 className="mt-1 text-base font-semibold text-midnight">
          {outcomeDisplay.label}
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-slate-ink">
          {assessment.reason}
        </p>

        {assessment.notes.length > 0 ? (
          <ul className="mt-2.5 space-y-1 border-t border-sage-strong/70 pt-2 text-[11px] text-slate-ink">
            {assessment.notes.map((note) => (
              <li key={note} className="flex items-start gap-1.5">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-teal-deep" aria-hidden="true" />
                <span>{note}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {/* 2–4. Keep evidence/corroboration, freshness, and geographic coverage visually distinct. */}
      <div className="grid grid-cols-1 divide-y divide-sage md:grid-cols-3 md:divide-x md:divide-y-0">
        {/* Evidence & Corroboration */}
        <div className="min-w-0 p-4">
          <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-[0.1em] text-teal-deep uppercase">
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Evidence &amp; Corroboration</span>
          </div>

          <dl className="mt-3 space-y-1.5 text-[11px]">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-ink">Eligible reports</dt>
              <dd className="font-mono font-semibold tabular-nums text-midnight">
                {assessment.eligibleReportsCount}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-ink">Distinct installations</dt>
              <dd className="font-mono font-semibold tabular-nums text-midnight">
                {assessment.distinctInstallationsCount} /{' '}
                {assessment.minimumInstallations} min
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-ink">Conflicting votes</dt>
              <dd className="font-mono font-semibold tabular-nums text-midnight">
                {assessment.conflictingInstallationsCount}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-ink">Corroborated (2/3)</dt>
              <dd
                className={`font-mono font-semibold uppercase ${
                  assessment.corroborationReached
                    ? 'text-teal-deep'
                    : 'text-amber-warn'
                }`}
              >
                {assessment.corroborationReached ? 'Yes' : 'No'}
              </dd>
            </div>
          </dl>

          <div className="mt-3 grid grid-cols-3 divide-x divide-sage rounded-sm border border-sage bg-mist/60 text-center">
            <div className="py-1.5">
              <p className="font-mono text-[9px] text-slate-ink uppercase">Low</p>
              <p className="font-mono text-xs font-semibold tabular-nums text-amber-warn">
                {assessment.categoryCounts.low_visibility}
              </p>
            </div>
            <div className="py-1.5">
              <p className="font-mono text-[9px] text-slate-ink uppercase">Mod</p>
              <p className="font-mono text-xs font-semibold tabular-nums text-midnight">
                {assessment.categoryCounts.moderate_visibility}
              </p>
            </div>
            <div className="py-1.5">
              <p className="font-mono text-[9px] text-slate-ink uppercase">Clear</p>
              <p className="font-mono text-xs font-semibold tabular-nums text-teal-deep">
                {assessment.categoryCounts.apparently_clear}
              </p>
            </div>
          </div>

          <p className="mt-2.5 text-[10px] leading-snug text-slate-ink/85">
            Votes count once per random browser installation ID — not verified
            human identity.
          </p>
        </div>

        {/* Data Freshness */}
        <div className="min-w-0 p-4">
          <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-[0.1em] text-teal-deep uppercase">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Data Freshness</span>
          </div>

          <div className="mt-3">
            <div className="flex overflow-hidden rounded-[2px] border border-sage-strong font-mono text-[9px] font-medium tracking-[0.06em] uppercase">
              <div className="flex-1 bg-teal-muted/15 px-2 py-1 text-teal-deep">
                Fresh
              </div>
              <div className="flex-1 border-l border-sage-strong bg-amber-surface/65 px-2 py-1 text-amber-warn">
                Aging
              </div>
              <div className="flex-1 border-l border-sage-strong bg-midnight/8 px-2 py-1 text-midnight/75">
                Excluded
              </div>
            </div>
            <div className="mt-1 flex justify-between font-mono text-[10px] tabular-nums text-slate-ink">
              <span>0m</span>
              <span>{halfWindow}m</span>
              <span>&gt;{assessment.maxAgeMinutes}m</span>
            </div>
          </div>

          <dl className="mt-3 space-y-1.5 text-[11px]">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-ink">Stale excluded</dt>
              <dd className="font-mono font-semibold tabular-nums text-midnight">
                {assessment.staleExcludedCount}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-ink">Future / invalid</dt>
              <dd className="font-mono font-semibold tabular-nums text-midnight">
                {futureOrInvalidCount}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-ink">Latest eligible</dt>
              <dd className="text-right font-mono text-[10px] text-midnight">
                {assessment.latestEligibleAt
                  ? formatTimestamp(assessment.latestEligibleAt)
                  : 'None'}
              </dd>
            </div>
          </dl>
        </div>

        {/* Geographic Coverage */}
        <div className="min-w-0 p-4">
          <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-[0.1em] text-teal-deep uppercase">
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Geographic Coverage</span>
          </div>

          <dl className="mt-3 space-y-1.5 text-[11px]">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-ink">Center</dt>
              <dd className="font-mono text-[10px] tabular-nums text-midnight">
                {assessment.targetLocation.lat.toFixed(4)},{' '}
                {assessment.targetLocation.lng.toFixed(4)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-ink">Grouping radius</dt>
              <dd className="font-mono font-semibold tabular-nums text-midnight">
                {assessment.radiusKm.toFixed(1)} km
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-ink">Outside radius</dt>
              <dd className="font-mono font-semibold tabular-nums text-midnight">
                {assessment.outsideRadiusExcludedCount}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-ink">Simulated excluded</dt>
              <dd className="font-mono font-semibold tabular-nums text-midnight">
                {assessment.simulatedExcludedCount}
              </dd>
            </div>
          </dl>

          <p className="mt-3 text-[10px] leading-snug text-slate-ink/85">
            Missing reports never mean clear conditions. Simulated data is
            always excluded from assessments.
          </p>
        </div>
      </div>
    </SectionCard>
  );
}
