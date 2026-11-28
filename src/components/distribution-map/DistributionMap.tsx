import { useCallback, useEffect, useRef, useState } from "react";
import { MapContainer, CircleMarker, Popup, useMap } from "react-leaflet";
import type { CircleMarker as LeafletCircleMarker, LeafletMouseEvent } from "leaflet";
import { type CityData, getMarkerColor, getMarkerRadius } from "@/services/locationAggregator";
import { ProvinceChoropleth } from "./ProvinceChoropleth";
import { OpenFreeMapLayer } from "./OpenFreeMapLayer";
import type { BasemapStatus } from "@/lib/openfreemap";
import "leaflet/dist/leaflet.css";

export type MapMode = "markers" | "heatmap";

interface DistributionMapProps {
  data: CityData[];
  mode?: MapMode;
  membersByProvince?: Map<string, number>;
  focusCity?: CityData | null;
  onSelectCity: (city: CityData) => void;
  onSelectProvince?: (province: string) => void;
}

const keyOf = (c: CityData) =>
  c.locationId ?? `${c.provinceId ?? c.province}:${c.cityId ?? c.city}`;

/** Imperatively flies the map to the focused city. */
function MapController({ focus }: { focus?: CityData | null }) {
  const map = useMap();
  useEffect(() => {
    if (focus) map.flyTo([focus.lat, focus.lng], 9, { duration: 1.2 });
  }, [focus, map]);
  return null;
}

export function DistributionMap({
  data,
  mode = "markers",
  membersByProvince,
  focusCity,
  onSelectCity,
  onSelectProvince,
}: DistributionMapProps) {
  const maxCount = data[0]?.count ?? 1;
  const markerRefs = useRef<Record<string, LeafletCircleMarker>>({});
  const focusKey = focusCity ? keyOf(focusCity) : null;
  const [basemap, setBasemap] = useState<BasemapStatus>("loading");
  const [basemapAttempt, setBasemapAttempt] = useState(0);
  const onBasemapStatus = useCallback((status: BasemapStatus) => setBasemap(status), []);

  useEffect(() => {
    if (focusCity && mode === "markers") markerRefs.current[keyOf(focusCity)]?.openPopup();
  }, [focusCity, mode]);

  return (
    // isolate: keeps Leaflet pane z-indexes (400–1000) below portalled dropdowns (z-50).
    <div className="soft-card-flat relative isolate h-full min-h-[480px]">
      <MapContainer
        center={[-2.5, 118]}
        zoom={5}
        scrollWheelZoom
        zoomControl={false}
        className="h-full min-h-[480px] w-full"
        style={{ background: "#f1f1ee" }}
      >
        <OpenFreeMapLayer key={basemapAttempt} onStatus={onBasemapStatus} />
        <MapController focus={focusCity} />

        {mode === "heatmap" && membersByProvince ? (
          <ProvinceChoropleth
            membersByProvince={membersByProvince}
            onSelectProvince={(p) => onSelectProvince?.(p)}
          />
        ) : (
          data.map((city) => {
            const color = getMarkerColor(city.count);
            const radius = getMarkerRadius(city.count, maxCount);
            const k = keyOf(city);
            const focused = k === focusKey;
            return (
              <CircleMarker
                key={k}
                ref={(el) => {
                  if (el) markerRefs.current[k] = el;
                }}
                center={[city.lat, city.lng]}
                radius={focused ? radius + 4 : radius}
                pathOptions={{
                  color: focused ? "#0e0e12" : "#ffffff",
                  fillColor: color,
                  fillOpacity: focused ? 1 : 0.9,
                  weight: focused ? 3 : 2,
                }}
                eventHandlers={{
                  click: () => onSelectCity(city),
                  mouseover: (e: LeafletMouseEvent) =>
                    e.target.setStyle({ weight: 3, fillOpacity: 1 }),
                  mouseout: (e: LeafletMouseEvent) =>
                    e.target.setStyle({
                      weight: focused ? 3 : 2,
                      fillOpacity: focused ? 1 : 0.9,
                    }),
                }}
              >
                <Popup>
                  <div className="min-w-[140px] text-sm">
                    <p className="font-semibold text-[#111111] capitalize">{city.city}</p>
                    <p className="text-[#666666]">{city.province}</p>
                    <p className="mt-1 font-semibold text-[#111111]">{city.count} members</p>
                    <button
                      onClick={() => onSelectCity(city)}
                      className="mt-2 text-xs font-medium text-[#111111] underline-offset-2 hover:underline"
                    >
                      View details →
                    </button>
                  </div>
                </Popup>
              </CircleMarker>
            );
          })
        )}
      </MapContainer>
      {basemap === "unavailable" ? (
        <div
          data-map-fallback
          role="status"
          className="absolute top-3 right-3 left-3 z-[500] flex flex-wrap items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink-secondary)] sm:left-auto sm:max-w-sm"
        >
          <span className="flex-1">Peta dasar belum termuat. Titik kota tetap bisa dipilih.</span>
          <button
            type="button"
            onClick={() => setBasemapAttempt((n) => n + 1)}
            className="soft-button-secondary min-h-11 px-3 text-sm"
          >
            Muat ulang peta
          </button>
        </div>
      ) : null}

      <style>{`
        .leaflet-popup-content-wrapper { border-radius: 14px; box-shadow: 0 8px 24px rgba(15,23,42,0.12); }
        .leaflet-interactive { transition: fill-opacity 0.2s ease, stroke-width 0.2s ease; }
      `}</style>
    </div>
  );
}
