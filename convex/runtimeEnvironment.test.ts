import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getRuntimeEnvironment,
  isCronRegistrationEnabled,
  isExternalSideEffectsEnabled,
  resolveClerkJwtIssuer,
  resolveApplicationOrigin,
  type RuntimeEnvironmentInput,
} from "./lib/runtimeEnvironment";

const production = {
  PLP_RUNTIME_ENVIRONMENT: "production",
  PLP_EXPECTED_CONVEX_CLOUD_URL: "https://mellow-ermine-742.convex.cloud",
  PLP_EXPECTED_CONVEX_SITE_URL: "https://mellow-ermine-742.convex.site",
  CONVEX_CLOUD_URL: "https://mellow-ermine-742.convex.cloud",
  CONVEX_SITE_URL: "https://mellow-ermine-742.convex.site",
  APP_ORIGIN: "https://pakloginpak.web.id",
  PLP_EXPECTED_APP_ORIGIN: "https://pakloginpak.web.id",
  CLERK_JWT_ISSUER_DOMAIN: "https://plp-production.clerk.accounts.example",
  PLP_EXPECTED_CLERK_JWT_ISSUER_DOMAIN: "https://plp-production.clerk.accounts.example",
  PLP_SIDE_EFFECTS_MODE: "production",
  PLP_CRON_MODE: "production",
} satisfies RuntimeEnvironmentInput;

const staging = {
  PLP_RUNTIME_ENVIRONMENT: "staging",
  PLP_EXPECTED_CONVEX_CLOUD_URL: "https://tournament-v2-staging.convex.cloud",
  PLP_EXPECTED_CONVEX_SITE_URL: "https://tournament-v2-staging.convex.site",
  CONVEX_CLOUD_URL: "https://tournament-v2-staging.convex.cloud",
  CONVEX_SITE_URL: "https://tournament-v2-staging.convex.site",
  APP_ORIGIN: "https://teamsplitterplp-staging.vercel.app",
  PLP_EXPECTED_APP_ORIGIN: "https://teamsplitterplp-staging.vercel.app",
  CLERK_JWT_ISSUER_DOMAIN: "https://plp-staging.clerk.accounts.example",
  PLP_EXPECTED_CLERK_JWT_ISSUER_DOMAIN: "https://plp-staging.clerk.accounts.example",
  PLP_SIDE_EFFECTS_MODE: "disabled",
  PLP_CRON_MODE: "disabled",
} satisfies RuntimeEnvironmentInput;

const development = {
  PLP_RUNTIME_ENVIRONMENT: "development",
  PLP_EXPECTED_CONVEX_CLOUD_URL: "https://formal-peccary-255.convex.cloud",
  PLP_EXPECTED_CONVEX_SITE_URL: "https://formal-peccary-255.convex.site",
  CONVEX_CLOUD_URL: "https://formal-peccary-255.convex.cloud",
  CONVEX_SITE_URL: "https://formal-peccary-255.convex.site",
  APP_ORIGIN: "http://localhost:5173",
  PLP_EXPECTED_APP_ORIGIN: "http://localhost:5173",
  PLP_SIDE_EFFECTS_MODE: "disabled",
  PLP_CRON_MODE: "disabled",
} satisfies RuntimeEnvironmentInput;

describe("runtime environment safety contract", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("fails closed for missing or mismatched environment identity", () => {
    expect(getRuntimeEnvironment({})).toBe("unknown");
    expect(
      getRuntimeEnvironment({
        ...staging,
        CONVEX_CLOUD_URL: production.CONVEX_CLOUD_URL,
      }),
    ).toBe("unknown");
    expect(isExternalSideEffectsEnabled({})).toBe(false);
    expect(isCronRegistrationEnabled({})).toBe(false);
  });

  it("recognizes isolated staging but denies external effects and cron registration", () => {
    expect(getRuntimeEnvironment(staging)).toBe("staging");
    expect(isExternalSideEffectsEnabled(staging)).toBe(false);
    expect(isCronRegistrationEnabled(staging)).toBe(false);
  });

  it("allows HTTP only for loopback origins in explicitly verified development", () => {
    expect(getRuntimeEnvironment(development)).toBe("development");
    expect(resolveApplicationOrigin(development)).toBe("http://localhost:5173");
    expect(() =>
      resolveApplicationOrigin({
        ...development,
        APP_ORIGIN: "http://plp-dev.example",
        PLP_EXPECTED_APP_ORIGIN: "http://plp-dev.example",
      }),
    ).toThrow(/HTTPS/i);
  });

  it("requires explicit, exact, HTTPS staging origin configuration", () => {
    expect(resolveApplicationOrigin(staging)).toBe("https://teamsplitterplp-staging.vercel.app");
    expect(() => resolveApplicationOrigin({ ...staging, APP_ORIGIN: undefined })).toThrow(
      /staging.*APP_ORIGIN/i,
    );
    expect(() =>
      resolveApplicationOrigin({
        ...staging,
        APP_ORIGIN: "https://pakloginpak.web.id",
        PLP_EXPECTED_APP_ORIGIN: "https://pakloginpak.web.id",
      }),
    ).toThrow(/production/i);
    expect(() =>
      resolveApplicationOrigin({
        ...staging,
        APP_ORIGIN: "http://teamsplitterplp-staging.vercel.app",
        PLP_EXPECTED_APP_ORIGIN: "http://teamsplitterplp-staging.vercel.app",
      }),
    ).toThrow(/HTTPS/i);
  });

  it("requires the explicit matching Clerk issuer for hosted environments", () => {
    expect(resolveClerkJwtIssuer(staging)).toBe("https://plp-staging.clerk.accounts.example");
    expect(() =>
      resolveClerkJwtIssuer({ ...staging, PLP_EXPECTED_CLERK_JWT_ISSUER_DOMAIN: undefined }),
    ).toThrow(/PLP_EXPECTED_CLERK_JWT_ISSUER_DOMAIN/i);
    expect(() =>
      resolveClerkJwtIssuer({
        ...staging,
        CLERK_JWT_ISSUER_DOMAIN: "https://plp-production.clerk.accounts.example",
      }),
    ).toThrow(/match/i);
  });

  it("keeps the existing production side-effect and cron policy behind verified bindings", () => {
    expect(getRuntimeEnvironment(production)).toBe("production");
    expect(isExternalSideEffectsEnabled(production)).toBe(true);
    expect(isCronRegistrationEnabled(production)).toBe(true);
    expect(resolveApplicationOrigin(production)).toBe("https://pakloginpak.web.id");
    expect(
      isExternalSideEffectsEnabled({ ...production, PLP_EXPECTED_CONVEX_CLOUD_URL: undefined }),
    ).toBe(false);
  });
});
