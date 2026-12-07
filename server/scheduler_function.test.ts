import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

const handler = vi.fn(async (_request: Request) => Response.json({ status: "success", value: {} }));
vi.mock("../server/neon_runtime.bundle.mjs", () => ({ getNeonRuntime: async () => ({ handler }) }));

describe("api/plp-scheduler", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    handler.mockClear();
  });

  it("runs one scheduler tick through the runtime with PLP_SCHEDULER_SECRET", async () => {
    vi.stubEnv("PLP_SCHEDULER_SECRET", "test-scheduler-secret");
    const { POST } = await import("../api/plp-scheduler.ts");
    const response = await POST();
    expect(response.status).toBe(200);
    const request = handler.mock.calls[0][0];
    expect(request.method).toBe("POST");
    expect(request.headers.get("x-plp-scheduler-secret")).toBe("test-scheduler-secret");
    expect(await request.json()).toEqual({ kind: "runScheduled" });
  });

  it("fails without calling the runtime when the secret is missing", async () => {
    vi.stubEnv("PLP_SCHEDULER_SECRET", "");
    const { POST } = await import("../api/plp-scheduler.ts");
    expect((await POST()).status).toBe(500);
    expect(handler).not.toHaveBeenCalled();
  });

  it("is a private schedule target in vercel.json", () => {
    const config = JSON.parse(readFileSync("vercel.json", "utf8"));
    expect(config.functions["api/plp-scheduler.ts"].experimentalTriggers).toEqual([{ type: "schedule/v1beta" }]);
    expect(config.schedules["plp-runtime-tick"]).toMatchObject({ function: "api/plp-scheduler" });
    expect(JSON.stringify(config.rewrites)).not.toContain("plp-scheduler");
  });
});
