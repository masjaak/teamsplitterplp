import { describe, it, expect } from "vitest";
import {
  isGeocodeEntryFresh,
  pruneGeocodeCache,
  GEOCODE_HIT_TTL_MS,
  GEOCODE_MISS_TTL_MS,
  type GeocodeEntry,
} from "./geocodeCache";

describe("isGeocodeEntryFresh", () => {
  const NOW = 1_700_000_000_000;

  it("treats hit entries within hit TTL as fresh", () => {
    const entry: GeocodeEntry = {
      coord: [-6.2, 106.8],
      cachedAt: NOW - GEOCODE_HIT_TTL_MS + 1,
    };
    expect(isGeocodeEntryFresh(entry, NOW)).toBe(true);
  });

  it("treats hit entries past hit TTL as stale", () => {
    const entry: GeocodeEntry = {
      coord: [-6.2, 106.8],
      cachedAt: NOW - GEOCODE_HIT_TTL_MS - 1,
    };
    expect(isGeocodeEntryFresh(entry, NOW)).toBe(false);
  });

  it("treats miss entries within miss TTL as fresh", () => {
    const entry: GeocodeEntry = {
      coord: null,
      cachedAt: NOW - GEOCODE_MISS_TTL_MS + 1,
    };
    expect(isGeocodeEntryFresh(entry, NOW)).toBe(true);
  });

  it("treats miss entries past miss TTL as stale", () => {
    const entry: GeocodeEntry = {
      coord: null,
      cachedAt: NOW - GEOCODE_MISS_TTL_MS - 1,
    };
    expect(isGeocodeEntryFresh(entry, NOW)).toBe(false);
  });

  it("treats entry without cachedAt (legacy v1) as fresh", () => {
    // Migrating gracefully — treat tuple-only entries as fresh-on-read,
    // they'll get a cachedAt stamp on next write.
    const entry = { coord: [-6.2, 106.8] } as unknown as GeocodeEntry;
    expect(isGeocodeEntryFresh(entry, NOW)).toBe(true);
  });

  it("handles non-finite cachedAt as stale", () => {
    const entry = { coord: [-6.2, 106.8], cachedAt: Number.NaN } as GeocodeEntry;
    expect(isGeocodeEntryFresh(entry, NOW)).toBe(false);
  });
});

describe("pruneGeocodeCache", () => {
  const NOW = 1_700_000_000_000;

  it("removes stale entries", () => {
    const cache: Record<string, GeocodeEntry> = {
      "jakarta,dki": { coord: [-6.2, 106.8], cachedAt: NOW - 1_000 },
      "old,city": { coord: [1, 1], cachedAt: NOW - GEOCODE_HIT_TTL_MS - 1 },
    };
    const pruned = pruneGeocodeCache(cache, NOW);
    expect(Object.keys(pruned)).toEqual(["jakarta,dki"]);
  });

  it("returns same object shape when nothing is stale", () => {
    const cache: Record<string, GeocodeEntry> = {
      "jakarta,dki": { coord: [-6.2, 106.8], cachedAt: NOW - 1_000 },
    };
    const pruned = pruneGeocodeCache(cache, NOW);
    expect(pruned).toEqual(cache);
  });

  it("respects different TTLs for hits vs misses", () => {
    const cache: Record<string, GeocodeEntry> = {
      // Hit cached 30 days ago — still fresh (TTL is much longer)
      "fresh-hit,prov": { coord: [-6, 106], cachedAt: NOW - 30 * 24 * 60 * 60 * 1000 },
      // Miss cached 30 days ago — stale (miss TTL is much shorter)
      "stale-miss,prov": { coord: null, cachedAt: NOW - 30 * 24 * 60 * 60 * 1000 },
    };
    const pruned = pruneGeocodeCache(cache, NOW);
    expect(Object.keys(pruned).sort()).toEqual(["fresh-hit,prov"]);
  });
});
