/// <reference types="vite/client" />

declare const process: { env: Record<string, string | undefined> };

// Load Convex modules without loading Vitest files as deployable functions.
export const convexModules = import.meta.glob("./**/!(*.test).ts");

// Convex integration tests use an explicit synthetic development identity.
// The helper verifies that these values match; real provider adapters stay
// disabled and local automation is opt-in only inside the Vitest process.
if (process.env.NODE_ENV === "test") {
  process.env.PLP_RUNTIME_ENVIRONMENT = "development";
  process.env.PLP_EXPECTED_CONVEX_CLOUD_URL = "https://formal-peccary-255.convex.cloud";
  process.env.PLP_EXPECTED_CONVEX_SITE_URL = "https://formal-peccary-255.convex.site";
  process.env.CONVEX_CLOUD_URL = "https://formal-peccary-255.convex.cloud";
  process.env.CONVEX_SITE_URL = "https://formal-peccary-255.convex.site";
  process.env.APP_ORIGIN = "https://plp-local-test.example";
  process.env.PLP_EXPECTED_APP_ORIGIN = "https://plp-local-test.example";
  process.env.CLERK_JWT_ISSUER_DOMAIN = "https://plp-test.clerk.accounts.example";
  process.env.PLP_EXPECTED_CLERK_JWT_ISSUER_DOMAIN = "https://plp-test.clerk.accounts.example";
  process.env.PLP_SIDE_EFFECTS_MODE = "disabled";
  process.env.PLP_CRON_MODE = "disabled";
  process.env.PLP_TEST_AUTOMATION = "enabled";
}
