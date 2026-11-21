import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "..", "..");
const home = readFileSync(resolve(root, "src/routes/home.tsx"), "utf8");
const landing = readFileSync(resolve(root, "src/features/landing/LandingPage.tsx"), "utf8");
const landingQueries = readFileSync(
  resolve(root, "src/features/landing/PublicLandingWithQueries.tsx"),
  "utf8",
);
const landingAnalytics = readFileSync(
  resolve(root, "src/features/landing/useSupabaseAnalyticsEvent.ts"),
  "utf8",
);

describe("analytics client identity", () => {
  it("never sends or embeds the raw Clerk user ID", () => {
    const analyticsCall = home.slice(
      home.indexOf("void recordEvent"),
      home.indexOf("}).catch(() => {});"),
    );
    expect(analyticsCall).not.toContain("user.id");
  });

  it("uses the same anonymous session helper on public and member callers", () => {
    expect(home).toContain("getAnalyticsSessionId(window.sessionStorage)");
    expect(home).toContain("useSupabaseAnalyticsEvent");
    expect(home).toContain("if (analyticsFromSupabase || !isLoaded || !user");
    expect(landingQueries).toContain("getAnalyticsSessionId(window.sessionStorage)");
    expect(landingAnalytics).toContain("getAnalyticsSessionId(window.sessionStorage)");
    expect(landing).toContain("useSupabaseAnalyticsEvent");
  });
});
