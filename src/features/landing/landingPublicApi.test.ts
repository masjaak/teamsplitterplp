import { describe, expect, it } from "vitest";
import { landingPublicApiConfig } from "./landingPublicApi";

const publicKey = "sb_publishable_synthetic_test_only";

describe("public landing summary environment", () => {
  it.each([
    ["production", "https://suvtgnqkjbafvaqcnpes.supabase.co"],
    ["staging", "https://rlbyswuwtbhssbicgeao.supabase.co"],
  ])("selects the %s public endpoint only for its matching origin", (environment, url) => {
    expect(
      landingPublicApiConfig({
        VITE_PLP_RUNTIME_ENVIRONMENT: environment,
        VITE_SUPABASE_URL: url,
        VITE_SUPABASE_PUBLISHABLE_KEY: publicKey,
      }),
    ).toEqual({
      url: `${url}/rest/v1/rpc/plp_public_landing_summary_v1`,
      key: publicKey,
    });
    expect(
      landingPublicApiConfig({
        VITE_PLP_RUNTIME_ENVIRONMENT: environment,
        VITE_SUPABASE_URL: "https://unexpected.supabase.co",
        VITE_SUPABASE_PUBLISHABLE_KEY: publicKey,
      }),
    ).toBeNull();
  });

  it("rejects a missing or secret key and an unconfigured environment", () => {
    expect(landingPublicApiConfig({ VITE_PLP_RUNTIME_ENVIRONMENT: "local" })).toBeNull();
    expect(
      landingPublicApiConfig({
        VITE_PLP_RUNTIME_ENVIRONMENT: "production",
        VITE_SUPABASE_URL: "https://suvtgnqkjbafvaqcnpes.supabase.co",
        VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_do_not_use",
      }),
    ).toBeNull();
  });
});
