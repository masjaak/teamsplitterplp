// TDD for the env-safety guard rules used by scripts/check-env-safety.mjs.
// Pure: which tracked files count as committed-env offenders, and how to
// classify the active CONVEX_DEPLOYMENT line. No secret values involved.

import { describe, it, expect } from "vitest";
import { findTrackedEnvOffenders, classifyConvexDeployment } from "./env-safety";

describe("findTrackedEnvOffenders", () => {
  it("flags real env files but allows .env.example", () => {
    const offenders = findTrackedEnvOffenders([
      ".env",
      ".env.local",
      ".env.production",
      ".env.local.before-staging-switch",
      "src/app.ts",
      ".env.example",
      "config/.env.staging",
    ]);
    expect(offenders).toContain(".env");
    expect(offenders).toContain(".env.local");
    expect(offenders).toContain(".env.production");
    expect(offenders).toContain(".env.local.before-staging-switch");
    expect(offenders).toContain("config/.env.staging");
    expect(offenders).not.toContain(".env.example");
    expect(offenders).not.toContain("src/app.ts");
  });

  it("returns empty when only safe files are tracked", () => {
    expect(findTrackedEnvOffenders(["package.json", ".env.example", "README.md"])).toEqual([]);
  });
});

describe("classifyConvexDeployment", () => {
  it("classifies the active (uncommented) line", () => {
    expect(
      classifyConvexDeployment(
        ["# CONVEX_DEPLOYMENT=prod:x", "CONVEX_DEPLOYMENT=dev:exciting-goose-514"].join("\n"),
      ),
    ).toBe("dev");
    expect(
      classifyConvexDeployment(
        ["CONVEX_DEPLOYMENT=prod:mellow-ermine-742", "# CONVEX_DEPLOYMENT=dev:y"].join("\n"),
      ),
    ).toBe("prod");
  });

  it("ignores commented lines and returns none when unset", () => {
    expect(classifyConvexDeployment("# CONVEX_DEPLOYMENT=prod:x")).toBe("none");
    expect(classifyConvexDeployment("FOO=bar")).toBe("none");
  });
});
