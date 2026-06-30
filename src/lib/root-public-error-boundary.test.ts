import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const rootRouteSource = readFileSync(new URL("../routes/__root.tsx", import.meta.url), "utf8");

describe("root public route error boundaries", () => {
  it("keeps public marketing routes inside an error boundary without the portal gate", () => {
    const publicBranchStart = rootRouteSource.indexOf(
      "isPublicRoomRoute || isAdminRoute || isPublicMarketingRoute || isAuthCallbackRoute",
    );
    expect(publicBranchStart).toBeGreaterThan(-1);

    const publicBranch = rootRouteSource.slice(
      publicBranchStart,
      rootRouteSource.indexOf(": (", publicBranchStart),
    );

    expect(publicBranch).toContain("<RouteErrorBoundary>");
    expect(publicBranch).toContain("isPublicMarketingRoute ? (");
    expect(publicBranch).toContain("<Outlet />");
  });

  it("does not run member profile onboarding queries before rendering admin routes", () => {
    expect(rootRouteSource).toContain(
      "isPublicMarketingRoute || isAdminRoute || isAuthCallbackRoute",
    );
    expect(rootRouteSource).toContain("userLoaded && user && !onAuthCallbackPath && !onAdminPath");
    expect(rootRouteSource).toContain("if (onAdminPath) {");
  });

  it("uses the plain Convex provider for public routes so Clerk JWT failures cannot block landing", () => {
    expect(rootRouteSource).toContain(
      "const usePublicConvexProvider = isPublicMarketingRoute || isAdminRoute || isAuthPath(pathname);",
    );
    expect(rootRouteSource).toContain(
      "<ConvexProvider client={convex}>{appContent}</ConvexProvider>",
    );
    expect(rootRouteSource).toContain(
      "<ConvexProviderWithClerk client={convex} useAuth={useAuth}>",
    );
  });
});
