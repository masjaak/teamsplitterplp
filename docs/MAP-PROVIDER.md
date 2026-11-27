# Map basemap provider — OpenFreeMap (2026-11-27)

Both `/map` (member) and `/distribution-map` (public) render the shared, lazy-loaded
`src/components/distribution-map/DistributionMap.tsx`. The basemap is now **OpenFreeMap Positron**,
replacing CARTO `light_all` raster tiles, which serve an "API KEY REQUIRED" image since 2026-09-25.

## Why OpenFreeMap
- Free, no registration, no API key, no request limits, commercial use allowed (openfreemap.org, ToS 2026-11-24).
- No SLA ("as-is, as available"; may be discontinued without notice) → see fallback below.
- Self-hosting is possible later from their weekly planet images if availability ever becomes a problem.

## Implementation
- Kept Leaflet / react-leaflet, markers, popups, choropleth, centre `[-2.5, 118]` / zoom 5.
- Basemap = `@maplibre/maplibre-gl-leaflet@0.1.4` + `maplibre-gl@6.20.0` (the integration OpenFreeMap's
  quick start documents for Leaflet), in `OpenFreeMapLayer.tsx`; config in `src/lib/openfreemap.ts`.
- Worker loaded same-origin via Vite `?worker&url` + `setWorkerUrl` (CSP `worker-src 'self' blob:` already allows it).
- CSP: `connect-src` gained `https://tiles.openfreemap.org` (style, tiles, glyphs, sprites). Nothing else changed.
- Removed: `src/lib/carto-tile-url.ts` (+test), `VITE_CARTO_BASEMAPS_KEY` from `.env.example`. No CARTO requests remain.
- Not cached by the service worker (`public/sw.js` unchanged).

## Attribution (required)
Set explicitly (adapter auto-attribution raced on first render):
`OpenFreeMap © OpenMapTiles Data from OpenStreetMap`, with links; Leaflet's own credit stays.

## Fallback
- No WebGL, failed/blocked style, provider offline, or style not loaded 12 s after the map mounts →
  notice "Peta dasar belum termuat. Titik kota tetap bisa dipilih." + "Muat ulang peta" (remounts the layer).
  City markers keep working on the plain background; the member page also keeps its city list.
- Individual tile errors are retried by MapLibre and do not show the notice.

## Evidence (harness, real provider network, synthetic member counts)
- `node qa/member-redesign/shoot-maps.mjs after` — both maps at 320/390/768/1024/1440: canvas rendered,
  12/12 markers, attribution present, requests only to `tiles.openfreemap.org` (style, sprite, glyph, tile: all 200),
  0 console errors. Before/after: `qa/member-redesign/shots/cmp-map-provider-{map,distribution-map}-1440.png`.
- `node qa/member-redesign/map-failures.mjs` — style blocked → notice, retry recovers; tiles blocked → markers, no
  notice; provider offline → notice; style pending > 12 s → notice; no WebGL → notice; markers 12/12 in every case.
- `/distribution-map` at 320 px is 343 px wide with the old CARTO build too — pre-existing public layout, untouched.

## Bundle (production build, gzip)
| | before (9e046c4, CARTO) | after (OpenFreeMap) |
| --- | --- | --- |
| Initial entry | 193,239 B | 193,213 B (no MapLibre in entry) |
| DistributionMap chunk | 46,366 B | 345,650 B (only on the two map routes) |
| MapLibre worker | — | 162,431 B (only when a map mounts) |
| Map CSS | in global CSS | own chunk CSS (87 KB raw), global CSS unchanged |

Map readiness in headless Chromium with software WebGL was 6.6–10 s to a rendered basemap (dev server, SwiftShader);
not representative of real devices — real-device timing still to be measured.

## Visual differences vs CARTO Positron
OpenFreeMap Positron draws water slightly greyer and shows more place labels at country zoom. Markers, colours,
container, controls and layout are unchanged.
