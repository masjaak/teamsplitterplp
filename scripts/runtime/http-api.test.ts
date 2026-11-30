import { describe, expect, it } from "vitest";
import { parseRuntimeRequest, publicErrorMessage, slowRequestLog } from "../../supabase/runtime/http_api";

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
