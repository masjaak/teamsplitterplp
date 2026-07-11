import { useEffect, useMemo, useState } from "react";
import { GeoJSON } from "react-leaflet";
import type { Layer, LeafletMouseEvent, PathOptions } from "leaflet";
import type { Feature, GeoJsonObject } from "geojson";
import {
  loadProvinceGeoJSON,
  featureProvinceName,
  canonProvince,
  choroplethColor,
  type ProvinceGeoJSON,
} from "@/services/provinceGeo";

interface ProvinceChoroplethProps {
  /** province (canonical) -> member count */
  membersByProvince: Map<string, number>;
  onSelectProvince: (province: string) => void;
}

export function ProvinceChoropleth({
  membersByProvince,
  onSelectProvince,
}: ProvinceChoroplethProps) {
  const [geo, setGeo] = useState<ProvinceGeoJSON | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadProvinceGeoJSON()
      .then((g) => !cancelled && setGeo(g))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const countFor = useMemo(
    () => (name: string) => membersByProvince.get(canonProvince(name)) ?? 0,
    [membersByProvince],
  );

  if (!geo) return null;

  const style = (feature?: Feature): PathOptions => {
    const name = feature ? featureProvinceName(feature.properties as Record<string, unknown>) : "";
    return {
      fillColor: choroplethColor(countFor(name)),
      fillOpacity: 0.78,
      color: "#ffffff",
      weight: 1,
    };
  };

  const onEachFeature = (feature: Feature, layer: Layer) => {
    const name = featureProvinceName(feature.properties as Record<string, unknown>);
    const count = countFor(name);
    layer.on({
      mouseover: (e: LeafletMouseEvent) =>
        (e.target as { setStyle: (o: PathOptions) => void }).setStyle({
          fillOpacity: 0.92,
          weight: 2,
        }),
      mouseout: (e: LeafletMouseEvent) =>
        (e.target as { setStyle: (o: PathOptions) => void }).setStyle({
          fillOpacity: 0.78,
          weight: 1,
        }),
      click: () => {
        // Map back to the canonical key our data uses for selection.
        onSelectProvince(canonProvince(name));
      },
    });
    const title = name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
    layer.bindTooltip(`${title} · ${count} members`, { sticky: true });
  };

  return (
    <GeoJSON
      key={membersByProvince.size}
      data={geo as unknown as GeoJsonObject}
      style={style}
      onEachFeature={onEachFeature}
    />
  );
}
