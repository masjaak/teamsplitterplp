// OpenFreeMap: free, keyless vector basemap (https://openfreemap.org). No SLA, so the map
// keeps working without it: markers render on the plain background and a notice offers retry.
export const OPENFREEMAP_POSITRON_STYLE = "https://tiles.openfreemap.org/styles/positron";

/** Required credit (openfreemap.org "Attribution"); set explicitly because the adapter's automatic
 *  attribution is read before the style's sources load and can miss the first render. */
export const OPENFREEMAP_ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> ' +
  '<a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">&copy; OpenMapTiles</a> ' +
  'Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

/** A style that has not loaded by then is treated as unavailable (slow or blocked network). */
export const BASEMAP_TIMEOUT_MS = 12_000;

export type BasemapStatus = "loading" | "ready" | "unavailable";

/** Only style-level errors make the basemap unusable; single tile errors are retried by MapLibre. */
export function isFatalBasemapError(event: { sourceId?: string; tile?: unknown }): boolean {
  return !event.sourceId && !event.tile;
}
