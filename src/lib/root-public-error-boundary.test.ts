import { describe, expect, it } from "vitest";
import { rootApplicationSource } from "./__tests__/root-source";

const rootRouteSource = rootApplicationSource;

describe("root public route error boundaries", () => {
  it("keeps public marketing routes inside an error boundary without the portal gate", () => {
    const publicBranchStart = rootRouteSource.indexOf(
      "isPublicRoomRoute ||\n                isAdminRoute ||\n                isPublicMarketingRoute ||\n                isAuthCallbackRoute",
    );
    expect(publicBranchStart).toBeGreaterThan(-1);

    const publicBranch = rootRouteSource.slice(
      publicBranchStart,
      rootRouteSource.indexOf(": (", publicBranchStart),
    );

    expect(publicBranch).toContain("<RouteErrorBoundary key={pathname}>");
    expect(publicBranch).toContain("isPublicMarketingRoute ? (");
    expect(publicBranch).toContain("<Outlet />");
  });

  it("skips the Convex client/provider on static public pages only", () => {
    expect(rootRouteSource).toContain("isConvexFreeRoute(pathname)");
    expect(rootRouteSource).toContain("!isConvexFreeRouteForPath");
    expect(rootRouteSource.indexOf("if (isConvexFreeRouteForPath)")).toBeLessThan(
      rootRouteSource.indexOf("if (!convex)"),
    );
  });

  it("does not run member profile onboarding queries before rendering admin routes", () => {
    expect(rootRouteSource).toContain(
      "isPublicMarketingRoute || isAdminRoute || isAuthCallbackRoute",
    );
    expect(rootRouteSource).toContain("userLoaded && user && !onAuthCallbackPath && !onAdminPath");
    expect(rootRouteSource).toContain("if (onAdminPath) {");
  });

  it("releases app-launch after mount without entering the member profile gate", () => {
    expect(rootRouteSource).toContain("const canRenderWithoutAuth =\n    isAppLaunchRoute ||");
  });

  it("keeps signed-in auth pages out of the member profile gate", () => {
    const authPageBranch = rootRouteSource.indexOf(
      "isAuthPath(pathname) && !isAuthCallbackRoute ? (",
    );
    const signedInBranch = rootRouteSource.indexOf(
      '<Show when="signed-in" treatPendingAsSignedOut={false}>',
    );
    expect(authPageBranch).toBeGreaterThan(-1);
    expect(signedInBranch).toBeGreaterThan(authPageBranch);
    expect(rootRouteSource).toContain("<ExistingSessionRedirect destination={signInRedirect} />");
    expect(rootRouteSource).toContain("<SignedInWithProfileGate />");
  });

  it("uses the plain Convex provider only for public/admin/auth-card routes", () => {
    expect(rootRouteSource).toContain("const usePublicConvexProvider =");
    // Public pages that read the member session (merch checkout) keep the Clerk-aware provider.
    expect(rootRouteSource).toMatch(
      /\(isPublicMarketingRoute && !needsMemberSession\(pathname\)\) \|\|\s+isAdminRoute \|\|\s+\(isAuthPath\(pathname\) && !isAuthCallbackRoute\)/,
    );
    expect(rootRouteSource).toContain(
      "<ConvexProvider client={convex}>{appContent}</ConvexProvider>",
    );
    expect(rootRouteSource).toContain(
      "<ConvexProviderWithClerk client={convex} useAuth={useAuth}>",
    );
  });

  it("uses versioned PLP icon assets for production cache refresh", () => {
    expect(rootRouteSource).toContain('{ rel: "shortcut icon", href: "/favicon.ico?v=6" }');
    expect(rootRouteSource).toContain(
      '{ rel: "icon", type: "image/png", href: "/favicon.png?v=6" }',
    );
    expect(rootRouteSource).toContain(
      '{ rel: "apple-touch-icon", href: "/apple-touch-icon-v4.png" }',
    );
    expect(rootRouteSource).toContain('{ rel: "manifest", href: "/manifest.webmanifest?v=7" }');
  });
});
