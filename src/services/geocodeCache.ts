// Pure helpers for the geocode cache. Kept separate from
// `geocodingService.ts` so the logic is unit-testable without
// stubbing localStorage / fetch.
//
// State machine:
//   no entry            → fetch Nominatim, cache result (hit or miss)
//   fresh hit entry     → return cached coord
//   fresh miss entry    → return null without re-fetching
//   stale entry         → fetch Nominatim again, refresh cache
//
// "miss" entries are deliberately cached with a SHORTER TTL so a city
// that was once typo'd → null isn't permanently shadow-banned. Once the
// admin fixes the spelling we want the next dataset upload to pick up
// the corrected coordinates within a week.

export type Coord = readonly [number, number];

export type GeocodeEntry = {
  /** null = "Nominatim returned no Indonesian match" cached negative result. */
  coord: Coord | null;
  /** Date.now() when this entry was written. */
  cachedAt: number;
};

export type GeocodeCacheV2 = Record<string, GeocodeEntry>;

/** Hit (positive) entries stay valid for 90 days. */
export const GEOCODE_HIT_TTL_MS = 90 * 24 * 60 * 60 * 1000;
/** Miss (negative) entries stay valid for 7 days — saves repeated bad lookups
 *  while still letting typo fixes flow through within a week. */
export const GEOCODE_MISS_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function isGeocodeEntryFresh(
  entry: GeocodeEntry,
  nowMs: number,
): boolean {
  // Legacy v1 entries (the old tuple-only shape) won't have a cachedAt
  // field. Treat them as fresh-on-read; the next write will stamp them.
  if (entry.cachedAt === undefined) return true;
  if (!Number.isFinite(entry.cachedAt)) return false;
  const ttl =
    entry.coord === null ? GEOCODE_MISS_TTL_MS : GEOCODE_HIT_TTL_MS;
  return nowMs - entry.cachedAt <= ttl;
}

export function pruneGeocodeCache(
  cache: GeocodeCacheV2,
  nowMs: number,
): GeocodeCacheV2 {
  const out: GeocodeCacheV2 = {};
  for (const key of Object.keys(cache)) {
    const entry = cache[key];
    if (isGeocodeEntryFresh(entry, nowMs)) {
      out[key] = entry;
    }
  }
  return out;
}
