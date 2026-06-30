import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const rootRouteSource = readFileSync(new URL("../routes/__root.tsx", import.meta.url), "utf8");

describe("root public route error boundaries", () => {
  it("keeps the global portal gate inside the public route error boundary", () => {
    const publicBranchStart = rootRouteSource.indexOf(
      "isPublicRoomRoute || isAdminRoute || isPublicMarketingRoute || isAuthCallbackRoute",
    );
    expect(publicBranchStart).toBeGreaterThan(-1);

    const publicBranch = rootRouteSource.slice(
      publicBranchStart,
      rootRouteSource.indexOf(": (", publicBranchStart),
    );

    expect(publicBranch).toContain("<RouteErrorBoundary>");
    expect(publicBranch).toContain("<GlobalPortalGate pathname={pathname}>");
    expect(publicBranch.indexOf("<RouteErrorBoundary>")).toBeLessThan(
      publicBranch.indexOf("<GlobalPortalGate pathname={pathname}>"),
    );
    expect(publicBranch.indexOf("</GlobalPortalGate>")).toBeLessThan(
      publicBranch.indexOf("</RouteErrorBoundary>"),
    );
  });

  it("does not run member profile onboarding queries before rendering admin routes", () => {
    expect(rootRouteSource).toContain("userLoaded && user && !onAuthCallbackPath && !onAdminPath");
    expect(rootRouteSource).toContain("if (onAdminPath) {");
  });
});
