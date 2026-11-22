import { describe, expect, it } from "vitest";
import { validateVercelBuildEnvironment } from "./vercel-build-environment.mjs";

const stagingBuild = {
  VERCEL_ENV: "preview",
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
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

  it("requires production builds to state and match the existing production Convex binding", () => {
    expect(
      validateVercelBuildEnvironment({
        VERCEL_ENV: "production",
        VITE_PLP_RUNTIME_ENVIRONMENT: "production",
        VITE_CONVEX_URL: "https://mellow-ermine-742.convex.cloud",
        VITE_CONVEX_SITE_URL: "https://mellow-ermine-742.convex.site",
      }),
    ).toEqual({ environment: "production" });
    expect(() =>
      validateVercelBuildEnvironment({
        VERCEL_ENV: "production",
        VITE_CONVEX_URL: "https://tournament-v2-staging.convex.cloud",
        VITE_CONVEX_SITE_URL: "https://tournament-v2-staging.convex.site",
      }),
    ).toThrow();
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
      environment: "production", backend: "supabase_prod_core",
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

  it("does not impose Vercel deployment bindings on local build and smoke modes", () => {
    expect(validateVercelBuildEnvironment({})).toEqual({ environment: "local" });
    expect(validateVercelBuildEnvironment({ PLP_ROUTE_SMOKE_MODE: "offline" })).toEqual({
      environment: "local",
    });
  });
});
