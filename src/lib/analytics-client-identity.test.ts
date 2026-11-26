import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "..", "..");
const home = readFileSync(resolve(root, "src/routes/home.tsx"), "utf8");
const landing = readFileSync(resolve(root, "src/features/landing/LandingPage.tsx"), "utf8");
const publicLandingApi = readFileSync(
  resolve(root, "src/features/landing/landingPublicApi.ts"),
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

  it("keeps member analytics anonymous and disables the old Convex landing writer", () => {
    expect(home).toContain("getAnalyticsSessionId(window.sessionStorage)");
    expect(landing).not.toContain("recordEvent");
    expect(landing).not.toContain("convex/react");
    expect(landing).not.toContain("user.id");
    expect(landing).toContain("landingPublicApiConfig");
    expect(publicLandingApi).toContain("plp_public_landing_summary_v1");
  });
});
