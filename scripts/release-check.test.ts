import { describe, expect, it, vi } from "vitest";
import { RELEASE_STEPS, runReleaseSteps } from "./release-check-lib.mjs";

describe("release gate", () => {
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

  it("runs the complete unit suite serially for stable release validation", () => {
    expect(RELEASE_STEPS.find((step) => step.name === "unit and component tests")).toEqual({
      name: "unit and component tests",
      command: "npm",
      args: ["test", "--", "--maxWorkers=1"],
    });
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
