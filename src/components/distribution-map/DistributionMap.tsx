import { Fragment, useEffect, useRef } from "react";
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from "react-leaflet";
import type { CircleMarker as LeafletCircleMarker, LeafletMouseEvent } from "leaflet";
import { type CityData, getMarkerColor, getMarkerRadius } from "@/services/locationAggregator";
import "leaflet/dist/leaflet.css";

interface DistributionMapProps {
  data: CityData[];
  focusCity?: CityData | null;
  onSelectCity: (city: CityData) => void;
}

const keyOf = (c: CityData) => `${c.city}-${c.lat.toFixed(3)}-${c.lng.toFixed(3)}`;

/** Imperatively flies the map to the focused city. */
function MapController({ focus }: { focus?: CityData | null }) {
  const map = useMap();
  useEffect(() => {
    if (focus) map.flyTo([focus.lat, focus.lng], 9, { duration: 1.2 });
  }, [focus, map]);
  return null;
}

export function DistributionMap({ data, focusCity, onSelectCity }: DistributionMapProps) {
  const maxCount = data[0]?.count ?? 1;
  const markerRefs = useRef<Record<string, LeafletCircleMarker>>({});

  useEffect(() => {
    if (focusCity) markerRefs.current[keyOf(focusCity)]?.openPopup();
  }, [focusCity]);

  return (
    <div className="relative h-full overflow-hidden rounded-2xl border border-white/10 shadow-2xl shadow-black/40">
      <MapContainer
        center={[-2.5, 118]}
        zoom={5}
        scrollWheelZoom
        zoomControl={false}
        className="h-full w-full"
        style={{ background: "#0b1020" }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; CARTO'
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        />
        <MapController focus={focusCity} />

        {data.map((city) => {
          const color = getMarkerColor(city.count);
          const radius = getMarkerRadius(city.count, maxCount);
          const k = keyOf(city);
          return (
            <Fragment key={k}>
              {/* Heat glow layer (non-interactive) */}
              <CircleMarker
                center={[city.lat, city.lng]}
                radius={radius * 2.1}
                interactive={false}
                pathOptions={{ stroke: false, fillColor: color, fillOpacity: 0.1 }}
              />
              <CircleMarker
                ref={(el) => {
                  if (el) markerRefs.current[k] = el;
                }}
                center={[city.lat, city.lng]}
                radius={radius}
                pathOptions={{ color, fillColor: color, fillOpacity: 0.42, weight: 1.5 }}
                eventHandlers={{
                  click: () => onSelectCity(city),
                  mouseover: (e: LeafletMouseEvent) =>
                    e.target.setStyle({ fillOpacity: 0.7, weight: 3 }),
                  mouseout: (e: LeafletMouseEvent) =>
                    e.target.setStyle({ fillOpacity: 0.42, weight: 1.5 }),
                }}
              >
                <Popup>
                  <div className="min-w-[140px] text-sm">
                    <p className="font-bold text-gray-900 capitalize">{city.city}</p>
                    <p className="text-gray-500">{city.province}</p>
                    <p className="mt-1 font-semibold text-gray-900">{city.count} members</p>
                    <button
                      onClick={() => onSelectCity(city)}
                      className="mt-2 text-xs font-medium text-emerald-600 hover:underline"
                    >
                      View details →
                    </button>
                  </div>
                </Popup>
              </CircleMarker>
            </Fragment>
          );
        })}
      </MapContainer>

      <style>{`
        .leaflet-popup-content-wrapper { border-radius: 12px; }
        .leaflet-fade-anim .leaflet-popup { transition: opacity 0.25s ease; }
        .leaflet-interactive { transition: fill-opacity 0.2s ease, stroke-width 0.2s ease; }
      `}</style>
    </div>
  );
}
