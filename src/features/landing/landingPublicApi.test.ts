import { describe, expect, it } from "vitest";
import {
  landingDistributionConfig,
  landingPublicApiConfig,
  parseLiveDistribution,
} from "./landingPublicApi";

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

describe("public landing live distribution (canonical census)", () => {
  const prod = "https://suvtgnqkjbafvaqcnpes.supabase.co";
  it("targets the same plp-runtime query as /map and /distribution-map", () => {
    expect(
      landingDistributionConfig({
        VITE_PLP_RUNTIME_ENVIRONMENT: "production",
        VITE_SUPABASE_URL: prod,
        VITE_SUPABASE_PUBLISHABLE_KEY: publicKey,
      }),
    ).toEqual({
      url: `${prod}/functions/v1/plp-runtime`,
      key: publicKey,
      body: '{"kind":"query","path":"memberDirectory:getLiveMemberDistribution","args":{}}',
    });
    expect(landingDistributionConfig({ VITE_SUPABASE_URL: prod })).toBeNull();
  });

  it("whitelists aggregate fields only and rejects malformed payloads", () => {
    const parsed = parseLiveDistribution({
      status: "success",
      value: {
        totalMembers: 2,
        totalCities: 1,
        totalProvinces: 1,
        verifiedMemberCount: 3,
        generatedAt: 10,
        clerkUserId: "user_secret",
        cities: [
          {
            city: "Bandung",
            province: "Jawa Barat",
            count: 2,
            lat: -6.9,
            lng: 107.6,
            members: [{ name: "x" }],
            address: "secret",
          },
        ],
      },
    });
    expect(parsed).toEqual({
      totalMembers: 2,
      totalClaimed: 0,
      totalCities: 1,
      totalProvinces: 1,
      verifiedMemberCount: 3,
      generatedAt: 10,
      cities: [
        {
          city: "Bandung",
          province: "Jawa Barat",
          count: 2,
          lat: -6.9,
          lng: 107.6,
          members: [],
          resolved: true,
        },
      ],
    });
    expect(JSON.stringify(parsed)).not.toMatch(/secret|clerk|name/i);
    expect(parseLiveDistribution({ status: "error" })).toBeNull();
    expect(parseLiveDistribution({ status: "success", value: { totalMembers: "2" } })).toBeNull();
  });
});
