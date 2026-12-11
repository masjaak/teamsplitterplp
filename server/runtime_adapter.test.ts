import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { createRuntimeNodeAdapter } from "./runtime_adapter";
import { runtimeDatabaseConfiguration } from "./runtime_config";

function response() {
  return { headers: {} as Record<string, string>, statusCode: 0, body: "", setHeader(k: string,v: string){this.headers[k]=v;}, end(v?: string){this.body=v??"";} };
}

describe("Vercel runtime node adapter", () => {
  it("requires the Neon pooled endpoint in Vercel and never includes the URL in errors", () => {
    expect(runtimeDatabaseConfiguration({}).error).toBe("Runtime database is not configured.");
    expect(runtimeDatabaseConfiguration({ RUNTIME_DATABASE_URL: "bad-secret" }).error).toBe("Runtime database URL is invalid.");
    expect(runtimeDatabaseConfiguration({ VERCEL_ENV: "production", RUNTIME_DATABASE_URL: "postgres://u:p@ep-host.neon.tech/db" }).error)
      .toBe("Runtime database must use the pooled Neon endpoint.");
    expect(runtimeDatabaseConfiguration({ VERCEL_ENV: "production", RUNTIME_DATABASE_URL: "postgres://u:p@ep-host-pooler.us-east-2.aws.neon.tech/db?sslmode=require" }).url)
      .toContain("ep-host-pooler");
  });
  it("returns a clear 503 without opening a database connection", async () => {
    const runtime = vi.fn();
    const handler = createRuntimeNodeAdapter({ databaseUrl: () => undefined, runtime });
    const req = Object.assign(new EventEmitter(), { method: "POST", url: "/api/plp-runtime", headers: {}, body: {} });
    const res = response();
    await handler(req as never, res as never);
    expect(res.statusCode).toBe(503);
    expect(JSON.parse(res.body)).toMatchObject({ status: "error", errorMessage: "Runtime database is not configured." });
    expect(runtime).not.toHaveBeenCalled();
  });

  it("preserves the web runtime request and response envelope", async () => {
    const runtime = vi.fn(async (request: Request) => {
      expect(request.url).toBe("https://pakloginpak.web.id/api/plp-runtime");
      expect(await request.json()).toEqual({ kind: "query", path: "rooms:listRooms", args: {} });
      return Response.json({ status: "success", value: [], tables: ["rooms"] }, { headers: { "x-runtime": "ok" } });
    });
    const handler = createRuntimeNodeAdapter({ databaseUrl: () => "postgres://pooled", runtime });
    const req = Object.assign(new EventEmitter(), { method: "POST", url: "/api/plp-runtime", headers: { host: "pakloginpak.web.id", "content-type": "application/json" }, body: { kind: "query", path: "rooms:listRooms", args: {} } });
    const res = response();
    await handler(req as never, res as never);
    expect(res.statusCode).toBe(200);
    expect(res.headers["x-runtime"]).toBe("ok");
    expect(JSON.parse(res.body)).toMatchObject({ status: "success", value: [], tables: ["rooms"] });
  });
});

describe("runtime function region", () => {
  // Regression: functions defaulted to iad1 while Neon is ap-southeast-1; each SQL round trip crossed the Pacific.
  it("runs functions in sin1, next to the Neon database", async () => {
    const { readFileSync } = await import("node:fs");
    expect(JSON.parse(readFileSync("vercel.json", "utf8")).regions).toEqual(["sin1"]);
  });
});
