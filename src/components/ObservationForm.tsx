import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Crosshair, Loader2, Send } from 'lucide-react';
import type {
  Coordinates,
  NewObservationInput,
  VisibilityCategory,
  VisibilityRange,
} from '../types/mistline';
import { VISIBILITY_CATEGORIES, VISIBILITY_RANGES } from '../utils/visibility';

export interface SubmitObservationResult {
  ok: boolean;
  error?: string;
  details?: string[];
}

interface ObservationFormProps {
  storageMode: 'api' | 'local';
  mapSelection: { coords: Coordinates; nonce: number } | null;
  onDraftLocationChange: (coords: Coordinates | null) => void;
  onSubmitObservation: (
    input: NewObservationInput,
  ) => Promise<SubmitObservationResult> | SubmitObservationResult;
}

function parseCoordinate(raw: string, min: number, max: number): number | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < min || value > max) {
    return null;
  }
  return value;
}

export function ObservationForm({
  storageMode,
  mapSelection,
  onDraftLocationChange,
  onSubmitObservation,
}: ObservationFormProps) {
  const [category, setCategory] = useState<VisibilityCategory>('low_visibility');
  const [range, setRange] = useState<VisibilityRange>('200_to_500m');
  const [latInput, setLatInput] = useState('');
  const [lngInput, setLngInput] = useState('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<{ lat?: string; lng?: string }>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<{
    message: string;
    details?: string[];
  } | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  // Sync only on map clicks so manual typing like "-" or "12." is never overwritten.
  useEffect(() => {
    if (!mapSelection) {
      return;
    }
    setLatInput(mapSelection.coords.lat.toFixed(5));
    setLngInput(mapSelection.coords.lng.toFixed(5));
    setErrors({});
    setSavedNotice(false);
  }, [mapSelection]);

  function updateDraftPin(nextLat: string, nextLng: string) {
    const lat = parseCoordinate(nextLat, -90, 90);
    const lng = parseCoordinate(nextLng, -180, 180);
    onDraftLocationChange(lat !== null && lng !== null ? { lat, lng } : null);
  }

  function handleLatChange(value: string) {
    setLatInput(value);
    setSavedNotice(false);
    if (errors.lat) {
      setErrors((prev) => ({ ...prev, lat: undefined }));
    }
    updateDraftPin(value, lngInput);
  }

  function handleLngChange(value: string) {
    setLngInput(value);
    setSavedNotice(false);
    if (errors.lng) {
      setErrors((prev) => ({ ...prev, lng: undefined }));
    }
    updateDraftPin(latInput, value);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    const lat = parseCoordinate(latInput, -90, 90);
    const lng = parseCoordinate(lngInput, -180, 180);
    const nextErrors: { lat?: string; lng?: string } = {};

    if (lat === null) {
      nextErrors.lat = 'Enter a latitude between -90 and 90.';
    }
    if (lng === null) {
      nextErrors.lng = 'Enter a longitude between -180 and 180.';
    }

    if (nextErrors.lat || nextErrors.lng) {
      setErrors(nextErrors);
      setSubmitError(null);
      setSavedNotice(false);
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    setSavedNotice(false);

    try {
      const result = await onSubmitObservation({
        latitude: lat!,
        longitude: lng!,
        visibilityCategory: category,
        visibilityRange: range,
        description,
      });

      if (!result.ok) {
        setSubmitError({
          message: result.error ?? 'Could not save observation.',
          details: result.details,
        });
        return;
      }

      setLatInput('');
      setLngInput('');
      setDescription('');
      setErrors({});
      setSavedNotice(true);
      onDraftLocationChange(null);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3.5 p-5">
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-midnight">
            Log visibility report
          </h3>
          <span className="inline-flex items-center gap-1 font-mono text-[9px] tracking-[0.06em] text-amber-warn uppercase">
            <Crosshair className="h-3 w-3" aria-hidden="true" />
            <span>Click map or enter</span>
          </span>
        </div>
        <p className="text-[11px] leading-snug text-slate-ink">
          1. Select a point on the map or enter coordinates · 2. Choose
          observed visibility · 3. Submit report.
        </p>
      </div>

      <fieldset>
        <legend className="mb-1.5 block text-[11px] font-medium text-slate-ink">
          Visibility category
        </legend>
        <div className="grid grid-cols-3 gap-1.5">
          {VISIBILITY_CATEGORIES.map((option) => {
            const active = category === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setCategory(option.value);
                  setSavedNotice(false);
                }}
                className={`flex flex-col items-center gap-1 rounded-sm border px-2 py-2 text-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-muted ${
                  active
                    ? 'border-midnight bg-midnight text-mist'
                    : 'border-sage-strong bg-mist/70 text-midnight hover:bg-sage/60'
                }`}
              >
                <span
                  className={`h-2.5 w-2.5 shrink-0 ${option.swatchClass}`}
                  aria-hidden="true"
                />
                <span className="text-[11px] leading-tight font-medium">
                  {option.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div>
        <label
          htmlFor="obs-range"
          className="mb-1 block text-[11px] font-medium text-slate-ink"
        >
          Estimated visibility range
        </label>
        <select
          id="obs-range"
          value={range}
          onChange={(event) => {
            setRange(event.target.value as VisibilityRange);
            setSavedNotice(false);
          }}
          className="w-full rounded-sm border border-sage-strong bg-white/80 px-3 py-2 text-xs text-midnight focus:border-teal-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-muted/30"
        >
          {VISIBILITY_RANGES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label
            htmlFor="obs-lat"
            className="mb-1 block text-[11px] font-medium text-slate-ink"
          >
            Latitude
          </label>
          <input
            id="obs-lat"
            type="text"
            inputMode="decimal"
            value={latInput}
            onChange={(event) => handleLatChange(event.target.value)}
            placeholder="-90 to 90"
            aria-invalid={Boolean(errors.lat)}
            aria-describedby={errors.lat ? 'obs-lat-error' : undefined}
            className={`w-full rounded-sm border bg-white/80 px-2.5 py-2 font-mono text-xs tabular-nums text-midnight placeholder:font-sans placeholder:text-slate-ink/50 focus:outline-none focus-visible:ring-2 ${
              errors.lat
                ? 'border-amber-warn focus-visible:ring-amber-warn/30'
                : 'border-sage-strong focus:border-teal-muted focus-visible:ring-teal-muted/30'
            }`}
          />
          {errors.lat ? (
            <p
              id="obs-lat-error"
              className="mt-1 text-[10px] leading-snug text-amber-warn"
            >
              {errors.lat}
            </p>
          ) : null}
        </div>

        <div>
          <label
            htmlFor="obs-lng"
            className="mb-1 block text-[11px] font-medium text-slate-ink"
          >
            Longitude
          </label>
          <input
            id="obs-lng"
            type="text"
            inputMode="decimal"
            value={lngInput}
            onChange={(event) => handleLngChange(event.target.value)}
            placeholder="-180 to 180"
            aria-invalid={Boolean(errors.lng)}
            aria-describedby={errors.lng ? 'obs-lng-error' : undefined}
            className={`w-full rounded-sm border bg-white/80 px-2.5 py-2 font-mono text-xs tabular-nums text-midnight placeholder:font-sans placeholder:text-slate-ink/50 focus:outline-none focus-visible:ring-2 ${
              errors.lng
                ? 'border-amber-warn focus-visible:ring-amber-warn/30'
                : 'border-sage-strong focus:border-teal-muted focus-visible:ring-teal-muted/30'
            }`}
          />
          {errors.lng ? (
            <p
              id="obs-lng-error"
              className="mt-1 text-[10px] leading-snug text-amber-warn"
            >
              {errors.lng}
            </p>
          ) : null}
        </div>
      </div>

      <div>
        <label
          htmlFor="obs-description"
          className="mb-1 block text-[11px] font-medium text-slate-ink"
        >
          Description <span className="font-normal text-slate-ink/65">(optional)</span>
        </label>
        <textarea
          id="obs-description"
          rows={2}
          maxLength={280}
          value={description}
          onChange={(event) => {
            setDescription(event.target.value);
            setSavedNotice(false);
          }}
          placeholder="Visible landmarks, sudden drift, local conditions..."
          className="w-full resize-none rounded-sm border border-sage-strong bg-white/80 px-3 py-2 text-xs text-midnight placeholder:text-slate-ink/50 focus:border-teal-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-muted/30"
        />
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        aria-busy={isSubmitting}
        className="inline-flex w-full items-center justify-center gap-2 rounded-sm bg-midnight px-3.5 py-2.5 text-xs font-semibold text-mist transition-colors hover:bg-midnight-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-muted disabled:cursor-not-allowed disabled:opacity-65"
      >
        {isSubmitting ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        <span>
          {isSubmitting
            ? storageMode === 'api'
              ? 'Submitting to backend...'
              : 'Saving report...'
            : storageMode === 'api'
              ? 'Submit report to backend'
              : 'Save local report'}
        </span>
      </button>

      <p className="rounded-sm border border-sage bg-mist/55 px-2.5 py-2 text-[10px] leading-snug text-slate-ink">
        {storageMode === 'api' ? (
          <>
            Sent to the configured backend API and marked{' '}
            <strong className="font-semibold text-amber-warn">unverified</strong>.
            Reports are personal visibility estimates — not certified
            measurements or verified human identity.
          </>
        ) : (
          <>
            Stored in this browser&apos;s{' '}
            <code className="font-mono text-midnight">localStorage</code> and
            marked{' '}
            <strong className="font-semibold text-amber-warn">unverified</strong>.
            Reports are personal visibility estimates — not certified
            measurements or verified human identity.
          </>
        )}
      </p>

      {submitError ? (
        <div
          role="alert"
          className="space-y-1 rounded-sm border border-amber-border bg-amber-surface px-3 py-2 text-[11px] text-amber-warn"
        >
          <p className="flex items-start gap-1.5 font-medium">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{submitError.message}</span>
          </p>
          {submitError.details && submitError.details.length > 0 ? (
            <ul className="ml-5 list-disc space-y-0.5 text-[10px]">
              {submitError.details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {savedNotice ? (
        <p
          role="status"
          className="flex items-start gap-1.5 rounded-sm border border-teal-muted/35 bg-teal-muted/10 px-2.5 py-2 text-[11px] font-medium text-teal-deep"
        >
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {storageMode === 'api'
              ? 'Submitted to backend as unverified and plotted on the map.'
              : 'Saved locally as unverified and plotted on the map.'}
          </span>
        </p>
      ) : null}
    </form>
  );
}
