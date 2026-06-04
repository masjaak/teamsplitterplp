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
      const coord: [number, number] = [parseFloat(json[0].lat), parseFloat(json[0].lon)];
      cache[key] = coord;
      saveCache(cache);
      return coord;
    }
  } catch {
    /* network/parse error — fall back */
  }
  return null;
}
