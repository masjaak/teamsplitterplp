import { describe, expect, it, vi } from "vitest";
import { VERSIONED_QUERY_PATHS, createVersionedQueryCache } from "../../supabase/runtime/http_api";

const PATH = "hermesTournamentOps:_getState";

function setup() {
  let version = "v1";
  const fingerprint = vi.fn(async (_tables: string[]) => version);
  const cache = createVersionedQueryCache(new Set([PATH]), fingerprint);
  const store = { tablesRead: new Set<string>() };
  let loads = 0;
  const load = (tables: string[]) => async () => {
    loads++;
    tables.forEach((table) => store.tablesRead.add(table));
    return { loads };
  };
  return { cache, store, fingerprint, load, setVersion: (v: string) => (version = v), loads: () => loads };
}

describe("versioned query cache", () => {
  it("serves unchanged data from cache and reloads as soon as a source table changes", async () => {
    const s = setup();
    const read = () => s.cache(PATH, {}, s.store, s.load(["rooms", "tournaments"]));
    await read(); // first load learns which tables the query reads
    await read(); // second load is stamped with a pre-read fingerprint
    expect(s.loads()).toBe(2);
    expect(await read()).toEqual({ loads: 2 });
    expect(await read()).toEqual({ loads: 2 });
    expect(s.loads()).toBe(2);
    expect(s.fingerprint).toHaveBeenLastCalledWith(["rooms", "tournaments"], s.store);

    s.setVersion("v2"); // an admin edit
    expect(await read()).toEqual({ loads: 3 });
    expect(await read()).toEqual({ loads: 3 });
    expect(s.loads()).toBe(3);
  });

  it("never caches when a write lands between the fingerprint and the read", async () => {
    const s = setup();
    const read = () => s.cache(PATH, {}, s.store, s.load(["rooms"]));
    await read();
    s.fingerprint.mockImplementationOnce(async () => {
      s.setVersion("v2"); // write commits right after the pre-read fingerprint
      return "v1";
    });
    await read(); // stamped with v1 but saw v2 data
    expect(await read()).toEqual({ loads: 3 }); // v2 != v1 -> reload, never stale
  });

  it("keeps the request's table tracking intact on hits and misses", async () => {
    const s = setup();
    s.store.tablesRead.add("profiles");
    const read = () => s.cache(PATH, {}, s.store, s.load(["rooms"]));
    await read();
    await read();
    await read();
    expect([...s.store.tablesRead].sort()).toEqual(["profiles", "rooms"]);
  });

  it("bypasses paths not on the list, unknown tables and tables outside the documents store", async () => {
    const s = setup();
    for (let i = 0; i < 3; i++) await s.cache("other:query", {}, s.store, s.load(["rooms"]));
    for (let i = 0; i < 3; i++) await s.cache(PATH, {}, s.store, s.load(["*"]));
    for (let i = 0; i < 3; i++) await s.cache(PATH, { a: 1 }, s.store, s.load(["adminSessions"]));
    expect(s.loads()).toBe(9);
  });

  it("keys entries by arguments", async () => {
    const s = setup();
    for (let i = 0; i < 3; i++) await s.cache(PATH, { id: "a" }, s.store, s.load(["rooms"]));
    await s.cache(PATH, { id: "b" }, s.store, s.load(["rooms"]));
    expect(s.loads()).toBe(3);
  });

  it("lets a cold instance reuse a trusted entry from the regional cache", async () => {
    let version = "v1";
    const fingerprint = async () => version;
    const regionalStore = new Map<string, unknown>();
    const regional = {
      get: async (key: string) => regionalStore.get(key),
      set: async (key: string, value: unknown) => void regionalStore.set(key, value),
    };
    let loads = 0;
    const store = { tablesRead: new Set<string>() };
    const load = async () => {
      loads++;
      store.tablesRead.add("rooms");
      return { loads };
    };
    const warm = createVersionedQueryCache(new Set([PATH]), fingerprint, regional);
    await warm(PATH, {}, store, load);
    await warm(PATH, {}, store, load); // trusted (pre-read version) -> published regionally
    const cold = createVersionedQueryCache(new Set([PATH]), fingerprint, regional);
    expect(await cold(PATH, {}, store, load)).toEqual({ loads: 2 });
    expect(loads).toBe(2);
    version = "v2";
    expect(await cold(PATH, {}, store, load)).toEqual({ loads: 3 });
  });
});

describe("cached query list", () => {
  it("caches the landing's per-visit public reads, but not time-stamped ones", () => {
    for (const path of [
      "hermesTournamentOps:_getState",
      "hermesOnboarding:_exportMemberCache",
      "publicReviews:listApproved", // one profile point read per review
      "publicContent:publicTournamentList",
    ]) {
      expect(VERSIONED_QUERY_PATHS.has(path)).toBe(true);
    }
    // getLandingStats returns updatedAt: Date.now(); a cache hit would freeze it.
    expect(VERSIONED_QUERY_PATHS.has("landingStats:getLandingStats")).toBe(false);
  });
});

describe("version check connection", () => {
  // Regression 2026-12-12: public queries run inside sql.begin(), which holds the only pooled
  // connection (max: 1). A version check on the pool then waited forever (30 s function timeout).
  it("checks the version through the request's own store", async () => {
    const fingerprint = vi.fn(async (_tables: string[], _store: unknown) => "v1");
    const cache = createVersionedQueryCache(new Set([PATH]), fingerprint);
    const store = { tablesRead: new Set<string>() };
    const load = async () => {
      store.tablesRead.add("rooms");
      return 1;
    };
    await cache(PATH, {}, store, load);
    await cache(PATH, {}, store, load);
    expect(fingerprint).toHaveBeenCalledWith(["rooms"], store);
  });
});
