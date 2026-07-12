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

  it("keeps signed-in auth pages out of the member profile gate", () => {
    const signedInBranchStart = rootRouteSource.indexOf('<Show when="signed-in">');
    expect(signedInBranchStart).toBeGreaterThan(-1);
    const signedInBranch = rootRouteSource.slice(
      signedInBranchStart,
      rootRouteSource.indexOf('<Show when="signed-out">', signedInBranchStart),
    );

    expect(signedInBranch).toContain("isAuthPath(pathname) ? (");
    expect(signedInBranch).toContain("<SignedInAuthPageRedirect target={authRedirectTarget} />");
    expect(
      signedInBranch.indexOf("<SignedInAuthPageRedirect target={authRedirectTarget} />"),
    ).toBeLessThan(signedInBranch.indexOf("<SignedInWithProfileGate />"));
  });

  it("uses the plain Convex provider only for public/admin/auth-card routes", () => {
    expect(rootRouteSource).toContain("const usePublicConvexProvider =");
    expect(rootRouteSource).toContain(
      "isPublicMarketingRoute || isAdminRoute || (isAuthPath(pathname) && !isAuthCallbackRoute)",
    );
    expect(rootRouteSource).toContain(
      "<ConvexProvider client={convex}>{appContent}</ConvexProvider>",
    );
    expect(rootRouteSource).toContain(
      "<ConvexProviderWithClerk client={convex} useAuth={useAuth}>",
    );
  });

  it("matches Vercel's root index before mounting direct SPA fallback routes", () => {
    expect(rootRouteSource).toContain('canRenderBeforeMount: pathname === "/"');
    expect(rootRouteSource).toContain("clientMounted &&\n    !isSsoCallback");
  });

  it("uses versioned PLP icon assets for production cache refresh", () => {
    expect(rootRouteSource).toContain('{ rel: "shortcut icon", href: "/favicon.ico?v=5" }');
    expect(rootRouteSource).toContain(
      '{ rel: "icon", type: "image/png", href: "/favicon.png?v=5" }',
    );
    expect(rootRouteSource).toContain(
      '{ rel: "apple-touch-icon", href: "/apple-touch-icon-v3.png?v=5" }',
    );
    expect(rootRouteSource).toContain('{ rel: "manifest", href: "/manifest.webmanifest?v=6" }');
  });
});
