import { describe, expect, it } from "vitest";
import { parseRuntimeRequest } from "../../supabase/runtime/http_api";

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
