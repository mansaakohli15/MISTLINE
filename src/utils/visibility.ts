import type {
  ObservationSourceType,
  VerificationStatus,
  VisibilityCategory,
  VisibilityRange,
} from '../types/mistline';

export const VISIBILITY_CATEGORIES: ReadonlyArray<{
  value: VisibilityCategory;
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
  swatchClass: string;
}> = [
  {
    value: 'low_visibility',
    label: 'Low visibility',
    shortLabel: 'Low',
    description: 'Heavy fog or severely restricted sightlines',
    badgeClass: 'border-amber-border bg-amber-surface text-amber-warn',
    swatchClass: 'rotate-45 border border-midnight bg-amber-warn',
  },
  {
    value: 'moderate_visibility',
    label: 'Moderate visibility',
    shortLabel: 'Moderate',
    description: 'Patchy mist or reduced mid-range sightlines',
    badgeClass: 'border-teal-muted/45 bg-amber-surface/65 text-midnight',
    swatchClass: 'rounded-full border-2 border-teal-deep bg-[#d9be94]',
  },
  {
    value: 'apparently_clear',
    label: 'Apparently clear',
    shortLabel: 'Clear',
    description: 'Clear sightlines from the observer location',
    badgeClass: 'border-teal-muted/40 bg-teal-muted/12 text-teal-deep',
    swatchClass: 'rounded-full border border-teal-deep bg-teal-muted',
  },
];

export const VISIBILITY_RANGES: ReadonlyArray<{
  value: VisibilityRange;
  label: string;
}> = [
  { value: 'under_50m', label: 'Under 50 m' },
  { value: '50_to_200m', label: '50 – 200 m' },
  { value: '200_to_500m', label: '200 – 500 m' },
  { value: '500_to_1000m', label: '500 m – 1 km' },
  { value: '1_to_5km', label: '1 – 5 km' },
  { value: 'over_5km', label: 'Over 5 km' },
];

export const SOURCE_TYPE_LABELS: Record<ObservationSourceType, string> = {
  user_submission: 'User submission (local)',
  simulated: 'Simulated event',
  station: 'Weather station',
};

export const VERIFICATION_LABELS: Record<VerificationStatus, string> = {
  unverified: 'Unverified',
  corroborated: 'Corroborated',
  disputed: 'Disputed',
};

export function getCategoryMeta(category: VisibilityCategory) {
  return (
    VISIBILITY_CATEGORIES.find((item) => item.value === category) ??
    VISIBILITY_CATEGORIES[0]
  );
}

export function getRangeLabel(range: VisibilityRange): string {
  return VISIBILITY_RANGES.find((item) => item.value === range)?.label ?? range;
}

export function formatCoordinate(
  value: number,
  positive: string,
  negative: string,
  precision = 4,
): string {
  const dir = value >= 0 ? positive : negative;
  return `${Math.abs(value).toFixed(precision)}° ${dir}`;
}

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return 'Unknown time';
  }
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
