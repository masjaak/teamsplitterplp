import { useEffect } from "react";
import { useMap } from "react-leaflet";
import { setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { maplibreGL } from "@maplibre/maplibre-gl-leaflet";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  BASEMAP_TIMEOUT_MS,
  OPENFREEMAP_ATTRIBUTION,
  OPENFREEMAP_POSITRON_STYLE,
  isFatalBasemapError,
  type BasemapStatus,
} from "@/lib/openfreemap";

// Same-origin worker URL (OpenFreeMap quick start, Vite); allowed by CSP worker-src 'self'.
setWorkerUrl(workerUrl);

/** OpenFreeMap Positron as a Leaflet layer via the official MapLibre GL Leaflet adapter. */
export function OpenFreeMapLayer({ onStatus }: { onStatus: (status: BasemapStatus) => void }) {
  const map = useMap();
  useEffect(() => {
    onStatus("loading");
    let layer: ReturnType<typeof maplibreGL>;
    try {
      layer = maplibreGL({
        style: OPENFREEMAP_POSITRON_STYLE,
        attributionControl: { customAttribution: OPENFREEMAP_ATTRIBUTION },
      }).addTo(map);
    } catch {
      // No WebGL (old device, disabled GPU): keep the markers, report the basemap as unavailable.
      onStatus("unavailable");
      return;
    }
    const gl = layer.getMaplibreMap();
    const timer = window.setTimeout(() => onStatus("unavailable"), BASEMAP_TIMEOUT_MS);
    const onLoad = () => {
      window.clearTimeout(timer);
      onStatus("ready");
    };
    // Tile/source errors carry sourceId/tile; MapLibre's ErrorEvent type does not declare them.
    const onError = (event: object) => {
      if (!isFatalBasemapError(event as { sourceId?: string; tile?: unknown })) return;
      window.clearTimeout(timer);
      onStatus("unavailable");
    };
    gl.once("load", onLoad);
    gl.on("error", onError);
    return () => {
      window.clearTimeout(timer);
      gl.off("load", onLoad);
      gl.off("error", onError);
      layer.remove();
    };
  }, [map, onStatus]);
  return null;
}
