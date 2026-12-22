import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { validateVercelBuildEnvironment } from "./vercel-build-environment.mjs";

const stagingBuild = {
  VERCEL_ENV: "preview",
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_preview_fixture",
  VITE_CONVEX_URL: "https://tournament-v2-staging.convex.cloud",
  VITE_CONVEX_SITE_URL: "https://tournament-v2-staging.convex.site",
  VITE_CLERK_PUBLISHABLE_KEY: `pk_test_${Buffer.from("plp-staging.clerk.accounts.example$").toString("base64url")}`,
  VITE_EXPECTED_CLERK_JWT_ISSUER_DOMAIN: "https://plp-staging.clerk.accounts.example",
};

describe("Vercel build environment contract", () => {
  it("accepts only an explicitly bound non-production Preview backend and Clerk test instance", () => {
    expect(validateVercelBuildEnvironment(stagingBuild)).toEqual({ environment: "staging" });
  });

  it.each([
    { VITE_SUPABASE_URL: "https://suvtgnqkjbafvaqcnpes.supabase.co" },
    { VITE_SUPABASE_URL: undefined },
    { VITE_SUPABASE_PUBLISHABLE_KEY: undefined },
    { VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_preview_fixture" },
    { VITE_PLP_BACKEND_SOURCE: "supabase_prod_core" },
  ])("rejects Preview builds with PROD or private Supabase bindings: %o", (overrides) => {
    expect(() => validateVercelBuildEnvironment({ ...stagingBuild, ...overrides })).toThrow();
  });

  it.each([
    { VITE_PLP_RUNTIME_ENVIRONMENT: undefined },
    { VITE_CONVEX_URL: "https://mellow-ermine-742.convex.cloud" },
    { VITE_CONVEX_SITE_URL: "https://mellow-ermine-742.convex.site" },
    {
      VITE_CLERK_PUBLISHABLE_KEY: stagingBuild.VITE_CLERK_PUBLISHABLE_KEY.replace(
        "pk_test_",
        "pk_live_",
      ),
    },
    { VITE_EXPECTED_CLERK_JWT_ISSUER_DOMAIN: "https://plp-production.clerk.accounts.example" },
  ])("rejects unsafe or incomplete Preview bindings: %o", (overrides) => {
    expect(() => validateVercelBuildEnvironment({ ...stagingBuild, ...overrides })).toThrow();
  });

  it("names every missing Preview variable and the lasting fix in one error", () => {
    const { VITE_SUPABASE_URL: _url, VITE_CONVEX_URL: _convex, ...partial } = stagingBuild;
    expect(() => validateVercelBuildEnvironment(partial)).toThrow(
      /missing: VITE_SUPABASE_URL, VITE_CONVEX_URL\..*all branches/,
    );
  });

  it("rejects production builds without the explicit Supabase core binding", () => {
    expect(() =>
      validateVercelBuildEnvironment({
        VERCEL_ENV: "production",
        VITE_PLP_RUNTIME_ENVIRONMENT: "production",
        VITE_CONVEX_URL: "https://mellow-ermine-742.convex.cloud",
        VITE_CONVEX_SITE_URL: "https://mellow-ermine-742.convex.site",
      }),
    ).toThrow("Production Vercel builds must use Supabase PROD core.");
  });

  it("runs the environment contract before production builds", () => {
    const packageJson = JSON.parse(readFileSync("package.json", "utf8"));
    expect(packageJson.scripts.prebuild).toBe("node scripts/vercel-build-environment.mjs");
    expect(packageJson.scripts["build:production"]).toContain("VERCEL_ENV=production");

    const prod = {
      ...process.env,
      VERCEL_ENV: "production",
      VITE_PLP_RUNTIME_ENVIRONMENT: "production",
      VITE_PLP_BACKEND_SOURCE: "supabase_prod_core",
      VITE_SUPABASE_URL: "https://suvtgnqkjbafvaqcnpes.supabase.co",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_build_test_key",
      VITE_CLERK_PUBLISHABLE_KEY: "pk_live_synthetic_build_test_key",
    };
    expect(
      spawnSync(process.execPath, ["scripts/vercel-build-environment.mjs"], {
        cwd: process.cwd(),
        env: prod,
        encoding: "utf8",
      }).status,
    ).toBe(0);
    expect(
      spawnSync(process.execPath, ["scripts/vercel-build-environment.mjs"], {
        cwd: process.cwd(),
        env: { ...prod, VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co" },
        encoding: "utf8",
      }).status,
    ).not.toBe(0);
  });

  it("accepts strict Supabase PROD core without requiring a disabled Convex URL", () => {
    const prod = {
      VERCEL_ENV: "production",
      VITE_PLP_RUNTIME_ENVIRONMENT: "production",
      VITE_PLP_BACKEND_SOURCE: "supabase_prod_core",
      VITE_SUPABASE_URL: "https://suvtgnqkjbafvaqcnpes.supabase.co",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_testfixture_public_key_only",
      VITE_CLERK_PUBLISHABLE_KEY: "pk_live_syntheticfixture",
    };
    expect(validateVercelBuildEnvironment(prod)).toEqual({
      environment: "production",
      backend: "supabase_prod_core",
    });
    for (const broken of [
      { VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co" },
      { VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_not_public" },
      { VITE_CLERK_PUBLISHABLE_KEY: "pk_test_wrong_environment" },
      { VITE_PLP_RUNTIME_ENVIRONMENT: "staging" },
    ]) {
      expect(() => validateVercelBuildEnvironment({ ...prod, ...broken })).toThrow();
    }
  });

  it("accepts the serverless runtime endpoint override and rejects arbitrary hosts", () => {
    const base = {
      VERCEL_ENV: "production",
      VITE_PLP_RUNTIME_ENVIRONMENT: "production",
      VITE_PLP_BACKEND_SOURCE: "supabase_prod_core",
      VITE_SUPABASE_URL: "https://suvtgnqkjbafvaqcnpes.supabase.co",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_testfixture_public_key_only",
      VITE_CLERK_PUBLISHABLE_KEY: "pk_live_syntheticfixture",
    };
    expect(validateVercelBuildEnvironment({
      ...base,
      VITE_PLP_RUNTIME_URL: "/api/plp-runtime",
      VITE_PLP_BACKEND_SOURCE: "vercel_neon",
      VITE_PLP_CONVEX_RUNTIME: "enabled",
    }).backend).toBe("vercel_neon");
    expect(() => validateVercelBuildEnvironment({ ...base, VITE_PLP_RUNTIME_URL: "https://attacker.example/api/plp-runtime" })).toThrow();
  });

  it("accepts the Neon runtime without Supabase production bindings", () => {
    const neon = {
      VERCEL_ENV: "production",
      VITE_PLP_RUNTIME_ENVIRONMENT: "production",
      VITE_PLP_RUNTIME_URL: "/api/plp-runtime",
      VITE_PLP_BACKEND_SOURCE: "vercel_neon",
      VITE_PLP_CONVEX_RUNTIME: "enabled",
      VITE_CLERK_PUBLISHABLE_KEY: "pk_live_neon_build_fixture",
    };
    expect(validateVercelBuildEnvironment(neon)).toEqual({
      environment: "production",
      backend: "vercel_neon",
    });
    expect(() =>
      validateVercelBuildEnvironment({ ...neon, VITE_PLP_CONVEX_RUNTIME: undefined }),
    ).toThrow("Production runtime or Clerk bindings are invalid.");
  });

  it("does not impose Vercel deployment bindings on local build and smoke modes", () => {
    expect(validateVercelBuildEnvironment({})).toEqual({ environment: "local" });
    expect(validateVercelBuildEnvironment({ PLP_ROUTE_SMOKE_MODE: "offline" })).toEqual({
      environment: "local",
    });
  });
});
