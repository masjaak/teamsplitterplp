import { describe, expect, it } from "vitest";
import { parseRuntimeRequest, publicErrorMessage, slowRequestLog, createPublicMapCache, isDatabaseFreeQuery } from "../../supabase/runtime/http_api";

describe("Convex HTTP API compatibility (Hermes bridge)", () => {
  it("maps /api/<kind> with convex_encoded_json args arrays", () => {
    expect(
      parseRuntimeRequest("/functions/v1/plp-runtime/api/action", {
        path: "hermesOps:heartbeat",
        format: "convex_encoded_json",
        args: [{ a: 1 }],
      }),
    ).toEqual({ kind: "action", path: "hermesOps:heartbeat", args: { a: 1 } });
    expect(parseRuntimeRequest("/plp-runtime/api/query", { path: "x:y", args: [] })).toEqual({
      kind: "query",
      path: "x:y",
      args: {},
    });
  });
  it("keeps the native body format and rejects anything else", () => {
    expect(
      parseRuntimeRequest("/plp-runtime", { kind: "mutation", path: "a:b", args: { z: 2 } }),
    ).toEqual({ kind: "mutation", path: "a:b", args: { z: 2 } });
    expect(parseRuntimeRequest("/plp-runtime/api/admin", { path: "a:b", args: [] })).toBeNull();
    expect(parseRuntimeRequest("/plp-runtime", { kind: "drop", path: "a:b" })).toBeNull();
    expect(parseRuntimeRequest("/plp-runtime/api/action", { path: 3, args: [] })).toBeNull();
  });
});

describe("publicErrorMessage", () => {
  it("explains transient database failures in Indonesian and keeps the correlation id", () => {
    for (const message of [
      "remaining connection slots are reserved for roles with the SUPERUSER attribute",
      "sorry, too many clients already",
      "could not serialize access due to read/write dependencies among transactions",
      "write CONNECT_TIMEOUT aws-1-ap-southeast-1.pooler.supabase.com:6543",
    ]) {
      const text = publicErrorMessage(message, "3846e56a-5b73-40ab", true);
      expect(text).toMatch(/^Server sedang sibuk/);
      expect(text).toContain("3846e56a");
    }
  });

  it("keeps the generic production message for other failures and the raw one on DEV", () => {
    expect(publicErrorMessage("boom", "abc", true)).toBe("Server Error [abc]");
    expect(publicErrorMessage("boom", "abc", false)).toBe("boom");
    expect(publicErrorMessage("Room not found", "abc", true)).toBe("Room not found");
  });
});

describe("slowRequestLog", () => {
  const stats = { calls: 3, rows: 10, ms: 12, loadedRows: 0 };
  it("stays quiet for fast, small requests", () => {
    expect(slowRequestLog("rooms:getRoomByCode", "query", "cid", 80, stats)).toBeNull();
  });

  it("reports slow requests and whole-table loads without arguments or payloads", () => {
    expect(slowRequestLog("admin:overview", "query", "cid", 900, stats)).toEqual({
      slow: "admin:overview",
      kind: "query",
      correlationId: "cid",
      ms: 900,
      calls: 3,
      rows: 10,
      dbMs: 12,
      loadedRows: 0,
    });
    expect(
      slowRequestLog("profiles:list", "query", "cid", 50, { ...stats, loadedRows: 5000 })?.slow,
    ).toBe("profiles:list");
  });
});

describe("public map cache egress guard", () => {
  const path = "memberDirectory:getLiveMemberDistribution";
  it("coalesces concurrent map reads and refreshes after TTL", async () => {
    let time = 0;
    let loads = 0;
    const cache = createPublicMapCache<{ value: number; tables: string[] }>(60_000, () => time);
    const load = async () => ({ value: ++loads, tables: ["profiles", "signedUsers"] });
    const results = await Promise.all(Array.from({ length: 10 }, () => cache("query", path, {}, load)));
    expect(loads).toBe(1);
    expect(results.every((r) => r.value === 1 && r.tables.includes("profiles"))).toBe(true);
    time = 59_999;
    expect((await cache("query", path, {}, load)).value).toBe(1);
    time = 60_000;
    expect((await cache("query", path, {}, load)).value).toBe(2);
  });

  it("never caches private queries, writes, or invalid map arguments", async () => {
    let loads = 0;
    const cache = createPublicMapCache<number>();
    const load = async () => ++loads;
    for (const [kind, name, args] of [
      ["query", "profiles:getMyProfile", {}],
      ["mutation", path, {}],
      ["query", path, { unexpected: true }],
    ] as const) {
      await cache(kind, name, args, load);
      await cache(kind, name, args, load);
    }
    expect(loads).toBe(6);
  });

  it("does not cache errors or poison later reads", async () => {
    const cache = createPublicMapCache<number>();
    await expect(cache("query", path, {}, async () => { throw new Error("DB unavailable"); })).rejects.toThrow("DB unavailable");
    await expect(cache("query", path, {}, async () => 42)).resolves.toBe(42);
    await expect(cache("query", path, {}, async () => 43)).resolves.toBe(42);
  });
});

describe("database-free query allowlist", () => {
  it("only bypasses read transactions for verified pure VAPID public configuration", () => {
    expect(isDatabaseFreeQuery("query", "push:getVapidConfig")).toBe(true);
    expect(isDatabaseFreeQuery("query", "push:getVapidPublicKey")).toBe(true);
    expect(isDatabaseFreeQuery("query", "profiles:getMyProfile")).toBe(false);
    expect(isDatabaseFreeQuery("query", "push:getMyPushStatus")).toBe(false);
    expect(isDatabaseFreeQuery("mutation", "push:getVapidConfig")).toBe(false);
  });
});
