import {
  isGeocodeEntryFresh,
  pruneGeocodeCache,
  type GeocodeCacheV2,
  type GeocodeEntry,
} from "./geocodeCache";

// V1 cache (legacy): Record<string, [lat, lon]> — coords only, no metadata.
// V2 cache: Record<string, { coord: [lat, lon] | null, cachedAt: number }>.
// Reads silently migrate v1 entries on the fly (treated as fresh-on-read);
// writes always upgrade to v2.
const CACHE_KEY_V1 = "tsplp-geocode-cache-v1";
const CACHE_KEY_V2 = "tsplp-geocode-cache-v2";

function loadCache(): GeocodeCacheV2 {
  if (typeof localStorage === "undefined") return {};
  // V2 first.
  try {
    const v2Raw = localStorage.getItem(CACHE_KEY_V2);
    if (v2Raw) {
      const parsed = JSON.parse(v2Raw) as unknown;
      if (parsed && typeof parsed === "object") {
        return pruneGeocodeCache(parsed as GeocodeCacheV2, Date.now());
      }
    }
  } catch {
    /* fall through to v1 */
  }
  // V1 fallback — auto-migrate.
  try {
    const v1Raw = localStorage.getItem(CACHE_KEY_V1);
    if (v1Raw) {
      const v1 = JSON.parse(v1Raw) as Record<string, [number, number]>;
      const v2: GeocodeCacheV2 = {};
      const now = Date.now();
      for (const key of Object.keys(v1)) {
        const tuple = v1[key];
        if (Array.isArray(tuple) && tuple.length === 2) {
          v2[key] = { coord: [tuple[0], tuple[1]], cachedAt: now };
        }
      }
      return v2;
    }
  } catch {
    /* ignore */
  }
  return {};
}

function saveCache(cache: GeocodeCacheV2) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(CACHE_KEY_V2, JSON.stringify(cache));
    // Best-effort: clear v1 once v2 is established.
    localStorage.removeItem(CACHE_KEY_V1);
  } catch {
    /* quota exceeded — ignore */
  }
}

/**
 * Resolve a city to coordinates using a cached OpenStreetMap Nominatim lookup.
 * Returns null on failure so callers can keep their fallback position.
 *
 * Cache layers:
 *   1. fresh hit  → return coord without network call
 *   2. fresh miss → return null without network call
 *   3. stale/no   → call Nominatim, cache outcome (hit or miss), return
 */
export async function geocodeCity(
  city: string,
  province: string,
): Promise<[number, number] | null> {
  const key = `${city},${province}`.toLowerCase().trim();
  const cache = loadCache();
  const existing = cache[key];
  const now = Date.now();
  if (existing && isGeocodeEntryFresh(existing, now)) {
    return existing.coord ? [...existing.coord] : null;
  }

  try {
    const region = province && province.toLowerCase() !== "unknown" ? province : "";
    const q = encodeURIComponent([city, region, "Indonesia"].filter(Boolean).join(", "));
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${q}`,
      { headers: { Accept: "application/json" } },
    );
    if (!res.ok) {
      // Don't poison the cache on transient HTTP errors — let next call retry.
      return null;
    }
    const json = (await res.json()) as Array<{ lat: string; lon: string }>;
    if (json[0]) {
      const lat = parseFloat(json[0].lat);
      const lon = parseFloat(json[0].lon);
      // Reject results outside Indonesia's bounding box (Nominatim
      // sometimes matches a wrong/offshore place for ambiguous names).
      const inIndonesia =
        Number.isFinite(lat) &&
        Number.isFinite(lon) &&
        lat >= -11.5 &&
        lat <= 6.5 &&
        lon >= 94 &&
        lon <= 141.5;
      if (inIndonesia) {
        const entry: GeocodeEntry = {
          coord: [lat, lon] as [number, number],
          cachedAt: now,
        };
        cache[key] = entry;
        saveCache(cache);
        return [...entry.coord!];
      }
    }
    // Negative result — cache as a miss so we don't hammer Nominatim
    // for the same un-resolvable input. Short TTL via miss-TTL.
    cache[key] = { coord: null, cachedAt: now };
    saveCache(cache);
    return null;
  } catch {
    /* network/parse error — don't cache (transient) */
  }
  return null;
}
