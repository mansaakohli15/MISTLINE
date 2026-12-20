import { useEffect, useState } from 'react';
import L from 'leaflet';
import { Crosshair, Info, LocateFixed, Map as MapIcon } from 'lucide-react';
import {
  Circle,
  MapContainer,
  Marker,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import type {
  AssessmentOutcome,
  Coordinates,
  FogObservation,
  VisibilityCategory,
} from '../types/mistline';
import { ASSESSMENT_RADIUS_KM } from '../utils/confidenceEngine';
import {
  SOURCE_TYPE_LABELS,
  VERIFICATION_LABELS,
  VISIBILITY_CATEGORIES,
  formatCoordinate,
  formatTimestamp,
  getCategoryMeta,
  getRangeLabel,
} from '../utils/visibility';
import { SectionCard } from './SectionCard';

// Centered near Jabalpur, India so the default viewport opens on a useful regional view.
const DEFAULT_CENTER: [number, number] = [23.1815, 79.9864];
const DEFAULT_ZOOM = 5;

interface ViewportState {
  lat: number;
  lng: number;
  zoom: number;
}

interface FogMapProps {
  observations: FogObservation[];
  storageMode?: 'api' | 'local';
  selectedLocation: Coordinates | null;
  assessmentLocation: Coordinates | null;
  assessmentOutcome: AssessmentOutcome | null;
  focusTarget: { coords: Coordinates; nonce: number } | null;
  onSelectLocation: (coords: Coordinates) => void;
}

const RADIUS_RING_STYLE: Record<
  AssessmentOutcome,
  { color: string; fillColor: string; dashArray?: string }
> = {
  low_visibility_confirmed: {
    color: '#9f6720',
    fillColor: '#9f6720',
  },
  apparently_clear: {
    color: '#526f76',
    fillColor: '#526f76',
  },
  insufficient_information: {
    color: '#526f76',
    fillColor: '#526f76',
    dashArray: '5 4',
  },
};

// DivIcons avoid Vite's broken default Leaflet PNG paths and give each category a distinct shape.
const CATEGORY_ICONS: Record<VisibilityCategory, L.DivIcon> = {
  low_visibility: L.divIcon({
    className: 'mistline-marker',
    html: '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><polygon points="12,2 22,12 12,22 2,12" fill="#9f6720" stroke="#101c25" stroke-width="1.75"/><circle cx="12" cy="12" r="2.75" fill="#f3f7f6"/></svg>',
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    popupAnchor: [0, -11],
  }),
  moderate_visibility: L.divIcon({
    className: 'mistline-marker',
    html: '<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r="8.5" fill="#d9be94" stroke="#395056" stroke-width="2.25"/><circle cx="11" cy="11" r="2.75" fill="#101c25"/></svg>',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    popupAnchor: [0, -10],
  }),
  apparently_clear: L.divIcon({
    className: 'mistline-marker',
    html: '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5" fill="#526f76" stroke="#f3f7f6" stroke-width="2"/><circle cx="10" cy="10" r="8.5" fill="none" stroke="#101c25" stroke-width="1"/></svg>',
    iconSize: [20, 20],
    iconAnchor: [10, 10],
    popupAnchor: [0, -9],
  }),
};

const DRAFT_PIN_ICON = L.divIcon({
  className: 'mistline-marker',
  html: '<svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="10.5" fill="rgba(82,111,118,0.14)" stroke="#101c25" stroke-width="1.5" stroke-dasharray="3 2.5"/><line x1="14" y1="1.5" x2="14" y2="7" stroke="#101c25" stroke-width="1.5"/><line x1="14" y1="21" x2="14" y2="26.5" stroke="#101c25" stroke-width="1.5"/><line x1="1.5" y1="14" x2="7" y2="14" stroke="#101c25" stroke-width="1.5"/><line x1="21" y1="14" x2="26.5" y2="14" stroke="#101c25" stroke-width="1.5"/><circle cx="14" cy="14" r="2.2" fill="#101c25"/></svg>',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

function MapInteraction({
  onViewportChange,
  onSelectLocation,
}: {
  onViewportChange: (next: ViewportState) => void;
  onSelectLocation: (coords: Coordinates) => void;
}) {
  const map = useMapEvents({
    moveend() {
      const center = map.getCenter();
      onViewportChange({ lat: center.lat, lng: center.lng, zoom: map.getZoom() });
    },
    zoomend() {
      const center = map.getCenter();
      onViewportChange({ lat: center.lat, lng: center.lng, zoom: map.getZoom() });
    },
    click(event) {
      // Wrap longitude so clicks past the dateline still satisfy -180..180 validation.
      const wrapped = event.latlng.wrap();
      onSelectLocation({ lat: wrapped.lat, lng: wrapped.lng });
    },
  });

  return null;
}

function FocusController({
  focusTarget,
}: {
  focusTarget: { coords: Coordinates; nonce: number } | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (!focusTarget) {
      return;
    }
    const targetZoom = Math.max(map.getZoom(), 9);
    map.flyTo([focusTarget.coords.lat, focusTarget.coords.lng], targetZoom, {
      duration: 0.65,
    });
  }, [focusTarget, map]);

  return null;
}

function ResetViewControl() {
  const map = useMap();

  return (
    <div className="absolute right-3 bottom-7 z-[400]">
      <button
        type="button"
        onClick={() => map.setView(DEFAULT_CENTER, DEFAULT_ZOOM)}
        title="Reset map to India view centered near Jabalpur"
        className="inline-flex items-center gap-1.5 rounded-sm border border-sage-strong bg-mist-light/95 px-2.5 py-1.5 font-mono text-[10px] font-medium tracking-[0.06em] text-midnight uppercase shadow-[0_1px_4px_rgba(16,28,37,0.08)] transition-colors hover:bg-sage focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-muted"
      >
        <LocateFixed className="h-3.5 w-3.5 text-teal-deep" aria-hidden="true" />
        <span>Reset view</span>
      </button>
    </div>
  );
}

export function FogMap({
  observations,
  storageMode = 'local',
  selectedLocation,
  assessmentLocation,
  assessmentOutcome,
  focusTarget,
  onSelectLocation,
}: FogMapProps) {
  const [viewport, setViewport] = useState<ViewportState>({
    lat: DEFAULT_CENTER[0],
    lng: DEFAULT_CENTER[1],
    zoom: DEFAULT_ZOOM,
  });

  const labelUnit = storageMode === 'api' ? 'report' : 'local report';
  const reportBadge =
    observations.length === 1
      ? `1 ${labelUnit}`
      : `${observations.length} ${labelUnit}s`;

  return (
    <SectionCard
      id="map-panel"
      eyebrow="Cartographic View"
      title="Visibility Map"
      subtitle="Click anywhere on the map to pick coordinates for a new report, or click a marker for details."
      icon={MapIcon}
      badgeText={reportBadge}
      badgeTone={observations.length > 0 ? 'teal' : 'dashed'}
      bodyClassName="p-0 flex flex-col"
      className="h-full"
      headerRight={
        <span className="hidden font-mono text-[11px] tabular-nums text-slate-ink sm:inline">
          {formatCoordinate(viewport.lat, 'N', 'S', 2)} ·{' '}
          {formatCoordinate(viewport.lng, 'E', 'W', 2)} · Z{viewport.zoom}
        </span>
      }
    >
      <div className="mistline-map-select relative h-[440px] w-full bg-[#dbe5e3] sm:h-[520px] lg:h-[560px]">
        <MapContainer
          center={DEFAULT_CENTER}
          zoom={DEFAULT_ZOOM}
          minZoom={2}
          scrollWheelZoom={true}
          className="z-0 h-full w-full"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            className="mistline-map-tiles"
          />

          <MapInteraction
            onViewportChange={setViewport}
            onSelectLocation={onSelectLocation}
          />
          <FocusController focusTarget={focusTarget} />
          <ResetViewControl />

          {assessmentLocation && assessmentOutcome ? (
            <Circle
              center={[assessmentLocation.lat, assessmentLocation.lng]}
              radius={ASSESSMENT_RADIUS_KM * 1000}
              pathOptions={{
                ...RADIUS_RING_STYLE[assessmentOutcome],
                weight: 1.5,
                fillOpacity: 0.1,
              }}
              interactive={false}
            />
          ) : null}

          {selectedLocation ? (
            <Marker
              position={[selectedLocation.lat, selectedLocation.lng]}
              icon={DRAFT_PIN_ICON}
              interactive={false}
            />
          ) : null}

          {observations.map((obs) => {
            const category = getCategoryMeta(obs.visibilityCategory);
            return (
              <Marker
                key={obs.id}
                position={[obs.latitude, obs.longitude]}
                icon={CATEGORY_ICONS[obs.visibilityCategory]}
              >
                <Popup maxWidth={260}>
                  <div className="min-w-[210px] space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span
                        className={`inline-flex items-center rounded-sm border px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase ${category.badgeClass}`}
                      >
                        {category.label}
                      </span>
                      <span className="inline-flex items-center rounded-sm border border-dashed border-amber-border bg-amber-surface px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-warn uppercase">
                        {VERIFICATION_LABELS[obs.verificationStatus]}
                      </span>
                    </div>

                    <dl className="space-y-1 border-y border-sage py-2 text-[11px]">
                      <div className="flex justify-between gap-3">
                        <dt className="text-slate-ink">Estimated range</dt>
                        <dd className="font-medium text-midnight">
                          {getRangeLabel(obs.visibilityRange)}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-slate-ink">Coordinates</dt>
                        <dd className="font-mono tabular-nums text-midnight">
                          {obs.latitude.toFixed(4)}, {obs.longitude.toFixed(4)}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-slate-ink">Reported</dt>
                        <dd className="text-midnight">
                          {formatTimestamp(obs.createdAt)}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-3">
                        <dt className="text-slate-ink">Source</dt>
                        <dd className="text-slate-ink">
                          {SOURCE_TYPE_LABELS[obs.sourceType]}
                        </dd>
                      </div>
                    </dl>

                    {obs.description ? (
                      <p className="text-[11px] leading-relaxed text-slate-ink">
                        {obs.description}
                      </p>
                    ) : null}
                  </div>
                </Popup>
              </Marker>
            );
          })}
        </MapContainer>

        {/* Non-blocking status pill reflecting selection or missing coverage without hiding the map. */}
        <div className="pointer-events-none absolute top-3 right-3 left-14 z-[400] flex justify-end">
          {selectedLocation ? (
            <div className="flex max-w-sm items-center gap-2 rounded-sm border border-midnight/25 bg-midnight px-3 py-1.5 font-mono text-[10px] tracking-[0.04em] text-mist shadow-[0_2px_6px_rgba(16,28,37,0.16)]">
              <Crosshair className="h-3.5 w-3.5 shrink-0 text-[#e7c99d]" aria-hidden="true" />
              <span>
                Selected: {selectedLocation.lat.toFixed(4)},{' '}
                {selectedLocation.lng.toFixed(4)}
              </span>
            </div>
          ) : (
            <div className="flex max-w-sm items-start gap-2 rounded-sm border border-sage-strong bg-mist-light/92 px-3 py-2 text-[11px] leading-snug text-slate-ink shadow-[0_1px_4px_rgba(16,28,37,0.06)] backdrop-blur-xs">
              <Info
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-deep"
                aria-hidden="true"
              />
              <span>
                {observations.length === 0 ? (
                  <>
                    <strong className="font-semibold text-midnight">
                      Coverage unknown.
                    </strong>{' '}
                    Click the map to select a location for assessment or report
                    submission.
                  </>
                ) : (
                  <>
                    <strong className="font-semibold text-midnight">
                      Unverified reports.
                    </strong>{' '}
                    Blank areas indicate missing data, not clear weather.
                  </>
                )}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Cartographic legend bar sits outside the interactive canvas so dragging stays unobstructed. */}
      <div className="grid grid-cols-2 divide-x divide-y divide-sage border-t border-sage bg-mist/70 sm:grid-cols-4 sm:divide-y-0">
        {VISIBILITY_CATEGORIES.map((item) => (
          <div key={item.value} className="flex items-center gap-2.5 px-3.5 py-2.5">
            <span
              className={`h-3 w-3 shrink-0 ${item.swatchClass}`}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="truncate text-[11px] font-semibold text-midnight">
                {item.label}
              </p>
              <p className="truncate text-[10px] text-slate-ink">Unverified pin</p>
            </div>
          </div>
        ))}
        <div className="flex items-center gap-2.5 px-3.5 py-2.5">
          <span
            className="h-3 w-3 shrink-0 rounded-[2px] border border-dashed border-teal-muted bg-mist mist-hatch"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="truncate text-[11px] font-semibold text-midnight">
              Insufficient info
            </p>
            <p className="truncate text-[10px] text-slate-ink">No local reports</p>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-sage bg-mist-light px-4 py-1.5 font-mono text-[10px] tracking-[0.04em] text-slate-ink sm:hidden">
        <span>
          {formatCoordinate(viewport.lat, 'N', 'S', 2)} ·{' '}
          {formatCoordinate(viewport.lng, 'E', 'W', 2)}
        </span>
        <span>Zoom {viewport.zoom}</span>
      </div>
    </SectionCard>
  );
}
