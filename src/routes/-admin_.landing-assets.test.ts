import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  new URL("./admin_.landing-assets.tsx", import.meta.url),
  "utf8",
);
const reviewRoute = readFileSync(
  new URL("./admin_.review-approval.tsx", import.meta.url),
  "utf8",
);
const shellSource = readFileSync(
  new URL("../features/admin/shared/shell/AdminFeatureRouteShell.tsx", import.meta.url),
  "utf8",
);
const landingPage = readFileSync(
  new URL("../features/admin/landing/LandingAssetsPage.tsx", import.meta.url),
  "utf8",
);
const reviewPage = readFileSync(
  new URL("../features/admin/review-approval/ReviewApprovalPage.tsx", import.meta.url),
  "utf8",
);

describe("Landing Assets and Review Approval routes", () => {
  it("composes each route with its own feature page and the shared shell", () => {
    expect(source).toContain("@/features/admin/shared/shell/AdminFeatureRouteShell");
    expect(source).toContain("@/features/admin/landing/LandingAssetsPage");
    expect(reviewRoute).toContain("@/features/admin/shared/shell/AdminFeatureRouteShell");
    expect(reviewRoute).toContain("@/features/admin/review-approval/ReviewApprovalPage");
  });

  it("keeps only the shared shell and error boundary outside feature owners", () => {
    expect(shellSource).toContain("<AdminShell");
    expect(shellSource).toContain("<LandingAssetsBoundary>{children}</LandingAssetsBoundary>");
    expect(landingPage).not.toContain("ReviewApproval");
    expect(reviewPage).toContain("useReviewApproval(adminToken, true)");
    expect(reviewPage).not.toContain("landingAssets.");
  });
});
