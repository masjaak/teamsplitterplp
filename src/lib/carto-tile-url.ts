// CARTO raster tiles need a free key since 2026-09-25 (watermark otherwise). Without one the URL
// stays as before; the key is public and should be host-restricted in the CARTO dashboard.
export function cartoTileUrl(key?: string) {
  return key
    ? `https://basemaps.cartocdn.com/rastertiles/light_all/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(key)}`
    : "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png";
}
