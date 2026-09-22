import { describe, expect, it } from "vitest";
import {
  assertArtifactContract,
  assertDeploymentIdentity,
  assertPublicSourceContract,
  assertReleaseScope,
  assertSingleRootRoute,
} from "./release-guard-lib.mjs";

const contract = {
  canonicalWorktree: "/canonical/plp",
  canonicalBranch: "production/plp-canonical",
  remote: "https://github.com/masjaak/teamsplitterplp.git",
  vercel: { orgId: "team", projectId: "project" },
  public: {
    artifactMarkers: ["data-landing-v3-structure", "plp-public", "Mabar rapi, turnamen jalan."],
    forbiddenLegacyTokens: ["landing-shell", "SISTEM KOMUNITAS YANG TERASA RAPI."],
  },
};

describe("PLP release guard", () => {
  it("A: permits exactly one generated root route", () => {
    expect(() =>
      assertSingleRootRoute({
        routeTreeSource: 'import { Route as IndexRouteImport } from "./routes/index"',
        routeFiles: ["src/routes/index.tsx"],
        legacyPaths: [],
      }),
    ).not.toThrow();
  });

  it("B: rejects a legacy homepage path", () => {
    expect(() =>
      assertSingleRootRoute({
        routeTreeSource: 'import { Route as IndexRouteImport } from "./routes/index"',
        routeFiles: ["src/routes/index.tsx"],
        legacyPaths: ["src/routes/index 2.tsx"],
      }),
    ).toThrow("legacy root route");
  });

  it("C: blocks public changes in HERMES_ONLY scope", () => {
    expect(() => assertReleaseScope("HERMES_ONLY", ["src/routes/admin_.hermes.tsx"])).not.toThrow();
    expect(() => assertReleaseScope("HERMES_ONLY", ["src/styles.css"])).toThrow(
      "Hermes-only release modifies public homepage surface",
    );
  });

  it("D: accepts an unchanged canonical artifact after a Hermes-only change", () => {
    expect(() => assertReleaseScope("HERMES_ONLY", ["convex/hermesOps.ts"])).not.toThrow();
    expect(() =>
      assertArtifactContract({
        indexHtml: '<main data-landing-v3-structure="true">Mabar rapi, turnamen jalan.</main>',
        artifactText: 'data-landing-v3-structure plp-public Mabar rapi, turnamen jalan.',
        contract,
      }),
    ).not.toThrow();
  });

  it("E: fails closed from a noncanonical worktree", () => {
    expect(() =>
      assertDeploymentIdentity({
        cwd: "/tmp/stale-release",
        contract,
        remote: contract.remote,
        branch: contract.canonicalBranch,
        project: { orgId: "team", projectId: "project" },
      }),
    ).toThrow("production release must run from");
  });

  it("F: fails closed for the wrong Vercel project", () => {
    expect(() =>
      assertDeploymentIdentity({
        cwd: contract.canonicalWorktree,
        contract,
        remote: contract.remote,
        branch: contract.canonicalBranch,
        project: { orgId: "team", projectId: "wrong" },
      }),
    ).toThrow("wrong Vercel production project");
  });

  it("G: rejects a dirty public file in Hermes-only scope", () => {
    expect(() => assertReleaseScope("HERMES_ONLY", ["src/features/landing/LandingPage.tsx"])).toThrow(
      "Hermes-only release modifies public homepage surface",
    );
  });

  it("H: rejects an old homepage reintroduced into the build artifact", () => {
    expect(() =>
      assertArtifactContract({
        indexHtml: '<main data-landing-v3-structure="true">Mabar rapi, turnamen jalan. SISTEM KOMUNITAS YANG TERASA RAPI.</main>',
        artifactText: 'data-landing-v3-structure plp-public Mabar rapi, turnamen jalan. SISTEM KOMUNITAS YANG TERASA RAPI.',
        contract,
      }),
    ).toThrow("legacy homepage token");
  });

  it("rejects a public source that does not expose the V3 route contract", () => {
    expect(() =>
      assertPublicSourceContract({
        routeSource: "export function Route() { return null; }",
        componentSource: "",
        stylesheet: "",
        legacyPaths: [],
      }),
    ).toThrow("canonical PublicLanding");
  });
});
