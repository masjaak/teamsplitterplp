import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  new URL("./admin_.landing-assets.tsx", import.meta.url),
  "utf8",
);
const panelSource = readFileSync(
  new URL("../features/admin/landing/LandingContentRoutePanel.tsx", import.meta.url),
  "utf8",
);

describe("admin/landing-assets route", () => {
  it("delegates to the canonical Landing Content feature panel", () => {
    expect(source).toContain("@/features/admin/landing/LandingContentRoutePanel");
  });

  it("wraps LandingContentAdminSection in LandingAssetsBoundary inside AdminShell", () => {
    expect(panelSource).toContain("<LandingAssetsBoundary>");
    expect(panelSource).toContain("</LandingAssetsBoundary>");
  });
});
