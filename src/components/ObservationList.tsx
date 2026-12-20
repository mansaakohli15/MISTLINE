import { useState } from 'react';
import { AlertCircle, Inbox, Loader2, LocateFixed, Trash2 } from 'lucide-react';
import type { Coordinates, FogObservation } from '../types/mistline';
import {
  VERIFICATION_LABELS,
  formatTimestamp,
  getCategoryMeta,
  getRangeLabel,
} from '../utils/visibility';

interface ObservationListProps {
  observations: FogObservation[];
  storageMode: 'api' | 'local';
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onFocusLocation: (coords: Coordinates) => void;
  onDeleteObservation?: (id: string) => void;
  onClearAll?: () => void;
}

export function ObservationList({
  observations,
  storageMode,
  isLoading = false,
  error = null,
  onRetry,
  onFocusLocation,
  onDeleteObservation,
  onClearAll,
}: ObservationListProps) {
  const [confirmClear, setConfirmClear] = useState(false);

  if (isLoading && observations.length === 0) {
    return (
      <div className="p-5">
        <div className="flex items-center gap-2.5 rounded-sm border border-sage bg-mist/60 px-4 py-5 text-xs text-slate-ink">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-teal-deep" aria-hidden="true" />
          <span>Loading observations from backend...</span>
        </div>
      </div>
    );
  }

  if (error && observations.length === 0) {
    return (
      <div className="p-5">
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
              Retry fetch
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  if (observations.length === 0) {
    return (
      <div className="p-5">
        <div className="flex items-start gap-3 rounded-sm border border-dashed border-sage-strong bg-mist/60 p-4 mist-hatch">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm border border-sage-strong bg-mist-light text-teal-muted">
            <Inbox className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-xs font-semibold text-midnight">
              {storageMode === 'api'
                ? 'No backend observations yet'
                : 'No local observations yet'}
            </h3>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-ink">
              {storageMode === 'api'
                ? 'Click the map or enter coordinates above to submit a report to the configured backend. Nothing is pre-loaded or simulated.'
                : 'Click the map or enter coordinates above to record a report in this browser. Nothing is pre-loaded or simulated.'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      {error ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 border-b border-amber-border bg-amber-surface px-5 py-2 text-[11px] text-amber-warn"
        >
          <span className="truncate">{error}</span>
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

      <div className="flex items-center justify-between gap-2 bg-mist/50 px-5 py-2.5">
        <h3 className="flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-[0.1em] text-teal-deep uppercase">
          <span>
            {storageMode === 'api' ? 'Backend Reports' : 'Local Reports'} (
            {observations.length})
          </span>
          {isLoading ? (
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
          ) : null}
        </h3>
        {onClearAll ? (
          confirmClear ? (
            <div className="flex items-center gap-2 text-[10px]">
              <button
                type="button"
                onClick={() => {
                  onClearAll();
                  setConfirmClear(false);
                }}
                className="font-mono font-semibold text-amber-warn uppercase hover:underline"
              >
                Confirm clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="font-mono text-slate-ink uppercase hover:underline"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="font-mono text-[10px] text-slate-ink uppercase transition-colors hover:text-amber-warn"
            >
              Clear all
            </button>
          )
        ) : (
          <span className="font-mono text-[9px] text-slate-ink/80 uppercase">
            Managed by API
          </span>
        )}
      </div>

      <ul className="max-h-[300px] divide-y divide-sage overflow-y-auto border-t border-sage">
        {observations.map((obs) => {
          const category = getCategoryMeta(obs.visibilityCategory);
          return (
            <li key={obs.id} className="space-y-2 px-5 py-3.5 hover:bg-mist/40">
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-sm border px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase ${category.badgeClass}`}
                  >
                    <span
                      className={`h-2 w-2 shrink-0 ${category.swatchClass}`}
                      aria-hidden="true"
                    />
                    {category.label}
                  </span>
                  <span className="inline-flex items-center rounded-sm border border-dashed border-amber-border bg-amber-surface/75 px-1.5 py-0.5 font-mono text-[9px] font-medium text-amber-warn uppercase">
                    {VERIFICATION_LABELS[obs.verificationStatus]}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      onFocusLocation({ lat: obs.latitude, lng: obs.longitude })
                    }
                    title="Center map on this report"
                    aria-label="Center map on this report"
                    className="rounded-sm p-1 text-teal-deep transition-colors hover:bg-sage"
                  >
                    <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  {onDeleteObservation ? (
                    <button
                      type="button"
                      onClick={() => onDeleteObservation(obs.id)}
                      title="Remove local report"
                      aria-label="Remove local report"
                      className="rounded-sm p-1 text-slate-ink/70 transition-colors hover:bg-amber-surface hover:text-amber-warn"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px]">
                <span className="font-medium text-midnight">
                  {getRangeLabel(obs.visibilityRange)}
                </span>
                <span className="font-mono text-[10px] tabular-nums text-slate-ink">
                  {obs.latitude.toFixed(4)}, {obs.longitude.toFixed(4)}
                </span>
              </div>

              {obs.description ? (
                <p className="text-[11px] leading-relaxed text-slate-ink">
                  {obs.description}
                </p>
              ) : null}

              <p className="font-mono text-[10px] text-slate-ink/80">
                {formatTimestamp(obs.createdAt)} ·{' '}
                {storageMode === 'api' ? 'Backend record' : 'Local browser entry'}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
