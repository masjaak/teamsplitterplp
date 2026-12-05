import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { RELEASE_STEPS, runReleaseSteps, releaseStepEnvironment } from "./release-check-lib.mjs";

describe("release gate", () => {
  it("isolates unit fixtures from public build bindings without changing build or guard environments", () => {
    const env = {
      VITE_SUPABASE_URL: "https://production.example",
      VITE_PLP_BACKEND_SOURCE: "supabase_prod_core",
      RELEASE_SCOPE: "PUBLIC_UI_CHANGE",
      CHROME_PATH: "/test/chrome",
    };
    const unit = RELEASE_STEPS.find((step) => step.name === "unit and component tests")!;
    expect(releaseStepEnvironment(unit, env)).toEqual({
      RELEASE_SCOPE: "PUBLIC_UI_CHANGE",
      CHROME_PATH: "/test/chrome",
    });
    for (const step of RELEASE_STEPS.filter((step) => step !== unit))
      expect(releaseStepEnvironment(step, env)).toBe(env);
    expect(env.VITE_SUPABASE_URL).toBe("https://production.example");
  });
  it("runs every mandatory check in deterministic order", () => {
    expect(RELEASE_STEPS.map((step) => step.name)).toEqual([
      "typecheck and Convex contract",
      "unit and component tests",
      "production build",
      "built public artifact contract",
      "desktop and mobile public visual contract",
      "Hermes-only build isolation",
      "stable route structure",
      "browser route smoke",
      "git diff validation",
      "production release guard",
    ]);
  });

  it("runs the complete unit suite with bounded workers for stable release validation", () => {
    expect(RELEASE_STEPS.find((step) => step.name === "unit and component tests")).toEqual({
      name: "unit and component tests",
      command: "npm",
      args: ["test", "--", "--maxWorkers=2"],
    });
  });

  it("preserves an explicitly selected production runtime while defaulting local builds to Supabase", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    expect(pkg.scripts["build:production"]).toContain("${VITE_PLP_BACKEND_SOURCE:-supabase_prod_core}");
  });

  it("stops immediately when typecheck fails", () => {
    const execute = vi.fn().mockReturnValueOnce({ status: 2 });
    expect(() => runReleaseSteps(RELEASE_STEPS, execute, vi.fn())).toThrow(
      "typecheck and Convex contract failed with exit code 2",
    );
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("returns successfully only after every step passes", () => {
    const execute = vi.fn(() => ({ status: 0 }));
    expect(() => runReleaseSteps(RELEASE_STEPS, execute, vi.fn())).not.toThrow();
    expect(execute).toHaveBeenCalledTimes(RELEASE_STEPS.length);
  });
});
