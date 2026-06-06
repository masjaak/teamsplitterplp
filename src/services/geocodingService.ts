const CACHE_KEY = "tsplp-geocode-cache-v1";

type Cache = Record<string, [number, number]>;

function loadCache(): Cache {
  if (typeof localStorage === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
  } catch {
    return {};
  }
}

function saveCache(cache: Cache) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* quota exceeded — ignore */
  }
}

/**
 * Resolve a city to coordinates using a cached OpenStreetMap Nominatim lookup.
 * Returns null on failure so callers can keep their fallback position.
 */
export async function geocodeCity(
  city: string,
  province: string,
): Promise<[number, number] | null> {
  const key = `${city},${province}`.toLowerCase().trim();
  const cache = loadCache();
  if (cache[key]) return cache[key];

  try {
    const region = province && province.toLowerCase() !== "unknown" ? province : "";
    const q = encodeURIComponent([city, region, "Indonesia"].filter(Boolean).join(", "));
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${q}`,
      { headers: { Accept: "application/json" } },
    );
    if (!res.ok) return null;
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
      if (!inIndonesia) return null;
      const coord: [number, number] = [lat, lon];
      cache[key] = coord;
      saveCache(cache);
      return coord;
    }
  } catch {
    /* network/parse error — fall back */
  }
  return null;
}
