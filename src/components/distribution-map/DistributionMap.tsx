import { MapContainer, TileLayer, CircleMarker, Popup } from "react-leaflet";
import { type CityData, getMarkerColor, getMarkerRadius } from "@/services/locationAggregator";
import "leaflet/dist/leaflet.css";

interface DistributionMapProps {
  data: CityData[];
}

export function DistributionMap({ data }: DistributionMapProps) {
  const maxCount = data.length > 0 ? data[0].count : 1;

  return (
    <div className="relative overflow-hidden rounded-xl border border-white/10">
      <MapContainer
        center={[-2.5, 118]}
        zoom={5}
        scrollWheelZoom
        className="h-[500px] w-full md:h-[600px]"
        style={{ background: "#1a1a2e" }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>'
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        />
        {data.map((city) => {
          const color = getMarkerColor(city.count);
          const radius = getMarkerRadius(city.count, maxCount);
          return (
            <CircleMarker
              key={`${city.city}-${city.lat}`}
              center={[city.lat, city.lng]}
              radius={radius}
              pathOptions={{
                color,
                fillColor: color,
                fillOpacity: 0.35,
                weight: 2,
              }}
            >
              <Popup>
                <div className="text-sm">
                  <p className="font-bold capitalize">{city.city}</p>
                  <p className="text-gray-600">{city.province}</p>
                  <p className="mt-1 font-semibold">{city.count} members</p>
                </div>
              </Popup>
            </CircleMarker>
          );
        })}
      </MapContainer>
      <style>{`
        .leaflet-interactive {
          animation: pulse 2s ease-in-out infinite;
        }
        @keyframes pulse {
          0%, 100% { opacity: 0.8; }
          50% { opacity: 1; }
        }
      `}</style>
    </div>
  );
}
