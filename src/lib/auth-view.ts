// Pure decision helpers for the signed-out auth card + auth-page detection.
// Kept framework-free so the routing rule is unit-testable in isolation
// (see auth-view.test.ts) and the root route stays branch-light.

export type AuthView = "sign-up" | "sign-in";
export const DEFAULT_AUTHENTICATED_APP_ROUTE = "/home";

type ClerkAuthPathProps = {
  routing: "path";
} & ({ authView: "sign-up"; path: "/sign-up" } | { authView: "sign-in"; path: "/sign-in" });

/**
 * Which Clerk card a SIGNED-OUT visitor sees.
 *
 * PLP defaults to SIGN-UP first — most fresh visitors are new bapak-bapak
 * who need onboarding, not returning logins. Only the explicit `/sign-in`
 * path flips to the sign-in card ("Sudah punya akun? Masuk").
 */
export function resolveAuthView(pathname: string): AuthView {
  return pathname === "/sign-in" || pathname.startsWith("/sign-in/") ? "sign-in" : "sign-up";
}

/**
 * Clerk path-routing props for the prebuilt auth cards.
 *
 * The current route can be Clerk's nested OAuth callback URL, e.g.
 * `/sign-up/sso-callback`. Clerk still needs the stable auth base path;
 * otherwise it can derive the callback from the current callback URL and
 * append another `/sso-callback` segment.
 */
export function getClerkAuthPathProps(pathname: string): ClerkAuthPathProps {
  const authView = resolveAuthView(pathname);
  if (authView === "sign-in") {
    return {
      authView,
      routing: "path",
      path: "/sign-in",
    };
  }

  return {
    authView,
    routing: "path",
    path: "/sign-up",
  };
}

/** True when `pathname` is the dedicated PWA app-launch boot route. */
export function isAppLaunchPath(pathname: string): boolean {
  const clean = pathname.split("?")[0].split("#")[0];
  return clean === "/app-launch" || clean.startsWith("/app-launch/");
}

/** True when `pathname` is a dedicated auth page (sign-up or sign-in). */
export function isAuthPath(pathname: string): boolean {
  return (
    pathname === "/sign-up" ||
    pathname.startsWith("/sign-up/") ||
    pathname === "/sign-in" ||
    pathname.startsWith("/sign-in/")
  );
}

/** True for the neutral post-auth callback route. */
export function isAuthCallbackPath(pathname: string): boolean {
  return pathname === "/auth-callback" || pathname.startsWith("/auth-callback/");
}

/**
 * True when `pathname` lives under the admin section.
 *
 * The admin section runs its own auth (server-side `adminToken` via
 * `AdminLoginGate`), so the Clerk-based gate in `__root.tsx` must
 * let these paths pass through without forcing Clerk sign-in or
 * member-profile onboarding.
 *
 * The check is deliberately strict — `/admin` exact OR `/admin/`
 * prefix — so deceptive names like `/admins` or `/administer`
 * cannot accidentally pierce the Clerk gate.
 */
export function isAdminPath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

/**
 * True when `pathname` is a PUBLIC marketing / public-safe page that a
 * SIGNED-OUT visitor may view without the Clerk sign-in wall. Member app
 * routes (`/home`, `/jadwal`, `/map`, `/history`, `/profile`) must stay out
 * of this list so signed-in navigation renders inside the authenticated shell.
 */
export function isPublicMarketingPath(pathname: string): boolean {
  if (pathname === "/") return true;
  const publicRoots = [
    "/about",
    "/upcoming-event",
    "/turnamen",
    "/faq",
    "/distribution-map",
    "/team",
    "/merch",
  ];
  return publicRoots.some((root) => pathname === root || pathname.startsWith(root + "/"));
}

/** Public pages whose content depends on the member session, so they need the Clerk-aware provider. */
export function needsMemberSession(pathname: string): boolean {
  return pathname === "/merch/checkout" || pathname.startsWith("/merch/order-success/");
}

/** Routes with no data reads or writes can render without a Convex client. */
export function isConvexFreeRoute(pathname: string): boolean {
  return ["/faq", "/upcoming-event", "/spa-shell", "/about", "/turnamen"].includes(pathname);
}

/** One validator for every internal post-auth destination. */
export function sanitizeAuthDestination(value: string | null | undefined): string | null {
  if (!value?.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  try {
    const url = new URL(value, "https://pakloginpak.web.id");
    if (url.origin !== "https://pakloginpak.web.id") return null;
    if (
      isAuthPath(url.pathname) ||
      isAuthCallbackPath(url.pathname) ||
      isAppLaunchPath(url.pathname) ||
      url.pathname === "/complete-profile" ||
      url.pathname.startsWith("/complete-profile/")
    ) {
      return null;
    }
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

function readEncodedRedirectTarget(search: string): string | null {
  const raw = search
    .replace(/^\?/, "")
    .split("&")
    .find((part) => {
      try {
        return decodeURIComponent(part.split("=", 1)[0].replaceAll("+", " ")) === "redirectTo";
      } catch {
        return false;
      }
    });
  if (raw === undefined) return null;
  try {
    return decodeURIComponent(raw.slice(raw.indexOf("=") + 1).replaceAll("+", " "));
  } catch {
    return null;
  }
}

/**
 * Where to send the user back AFTER auth + onboarding.
 *
 * Priority:
 *   1. An explicit safe `?redirectTo=` (carried by auth-page links).
 *   2. The real protected page the signed-out visitor sat on
 *      (pathname + query) — so deep links return there post-login.
 *   3. `null` for home / auth pages / onboarding (nothing to preserve).
 */
export function captureRedirectTarget(pathname: string, search = ""): string | null {
  const params = new URLSearchParams(search);
  if (params.has("redirectTo")) {
    // Explicitly provided — honor only if same-origin safe, else give up
    // (don't silently fall through to an off-origin target).
    return sanitizeAuthDestination(readEncodedRedirectTarget(search));
  }
  if (
    pathname === "/" ||
    pathname === "/complete-profile" ||
    isAuthPath(pathname) ||
    isAuthCallbackPath(pathname)
  ) {
    return null;
  }
  return sanitizeAuthDestination(pathname + search);
}

/** Onboarding URL, carrying the post-onboarding return target if any. */
export function buildOnboardingPath(target: string | null): string {
  const safeTarget = sanitizeAuthDestination(target);
  return safeTarget
    ? `/complete-profile?redirectTo=${encodeURIComponent(safeTarget)}`
    : "/complete-profile";
}

/** Auth callback URL, carrying the post-profile-gate return target if any. */
export function buildAuthCallbackPath(target: string | null): string {
  const safeTarget = sanitizeAuthDestination(target);
  return safeTarget
    ? `/auth-callback?redirectTo=${encodeURIComponent(safeTarget)}`
    : "/auth-callback";
}

/** Default completed auth/onboarding away from the public landing page. */
export function resolveAuthenticatedAppRedirect(target: string | null): string {
  const safeTarget = sanitizeAuthDestination(target);
  return safeTarget && safeTarget !== "/" ? safeTarget : DEFAULT_AUTHENTICATED_APP_ROUTE;
}

type ClerkRedirectUrls = {
  fallbackRedirectUrl: string;
};

/**
 * Clerk auth fallback destinations.
 *
 * OAuth providers need Clerk to own the callback flow. Keep this as a
 * fallback only; do not force the redirect away from Clerk's OAuth
 * callback while the provider handshake is still in progress.
 *
 * Both sign-in and sign-up complete to a neutral app route. After Clerk
 * loads the signed-in session, `SignedInWithProfileGate` is the single
 * state machine that decides:
 *   - profile object -> app route
 *   - profile null   -> /complete-profile, carrying the target
 */
export function getAuthRedirectUrls(target: string | null): {
  signIn: ClerkRedirectUrls;
  signUp: ClerkRedirectUrls;
} {
  const appRedirectUrl = buildAuthCallbackPath(target);

  return {
    signIn: {
      fallbackRedirectUrl: appRedirectUrl,
    },
    signUp: {
      fallbackRedirectUrl: appRedirectUrl,
    },
  };
}

type AuthCallbackDecisionInput = {
  clientMounted: boolean;
  clerkLoaded: boolean;
  signedIn: boolean | undefined;
  convexLoading: boolean;
  convexAuthenticated: boolean;
  syncTimedOut: boolean;
  retryCount: 0 | 1;
  providerFailed: boolean;
  navigationFailed: boolean;
  profileState: "loading" | "null" | "object" | "error";
  redirectTo: string | null;
};

export type AuthCallbackDecision =
  | { state: "waiting_for_mount" }
  | { state: "waiting_for_clerk" }
  | { state: "waiting_for_convex" }
  | { state: "loading_profile_state" }
  | { state: "onboarding_required"; to: string }
  | { state: "redirecting"; to: string }
  | { state: "retry_available" }
  | {
      state: "terminal_error";
      reason: "provider_failure" | "sync_timeout" | "profile_failure" | "navigation_failure";
    };

function buildSignInFailurePath(target: string | null): string {
  const params = new URLSearchParams({ oauth: "failed" });
  const safeTarget = sanitizeAuthDestination(target);
  if (safeTarget) params.set("redirectTo", safeTarget);
  return `/sign-in?${params.toString()}`;
}

/**
 * Post-auth callback state machine.
 *
 * States:
 * - Clerk loading -> loading
 * - signed out after Clerk load -> sign-in failure
 * - signed in while Convex auth/profile is loading -> loading
 * - Clerk signed in but Convex unauthenticated -> bounded retry/error state
 * - profile null -> onboarding
 * - profile object -> app target
 */
export function getAuthCallbackDecision({
  clientMounted,
  clerkLoaded,
  signedIn,
  convexLoading,
  convexAuthenticated,
  syncTimedOut,
  retryCount,
  providerFailed,
  navigationFailed,
  profileState,
  redirectTo,
}: AuthCallbackDecisionInput): AuthCallbackDecision {
  if (!clientMounted) return { state: "waiting_for_mount" };
  if (providerFailed) return { state: "terminal_error", reason: "provider_failure" };
  if (navigationFailed) return { state: "terminal_error", reason: "navigation_failure" };
  if (!clerkLoaded || signedIn === undefined) return { state: "waiting_for_clerk" };
  if (!signedIn) return { state: "redirecting", to: buildSignInFailurePath(redirectTo) };
  if (convexLoading) return { state: "waiting_for_convex" };
  if (!convexAuthenticated) {
    if (!syncTimedOut) return { state: "waiting_for_convex" };
    return retryCount === 0
      ? { state: "retry_available" }
      : { state: "terminal_error", reason: "sync_timeout" };
  }
  if (profileState === "loading") return { state: "loading_profile_state" };
  if (profileState === "error") return { state: "terminal_error", reason: "profile_failure" };
  if (profileState === "null") {
    return { state: "onboarding_required", to: buildOnboardingPath(redirectTo) };
  }
  return { state: "redirecting", to: resolveAuthenticatedAppRedirect(redirectTo) };
}

/**
 * Signed-out visitors on a protected route go to the real auth page: Clerk's path-routed
 * <SignUp path="/sign-up"> renders nothing on any other URL (empty "Daftar dulu Pak" card).
 */
export function getSignedOutAuthHref(
  pathname: string,
  redirectTarget: string | null,
): string | null {
  if (isAuthPath(pathname)) return null;
  return redirectTarget ? `/sign-up?redirectTo=${encodeURIComponent(redirectTarget)}` : "/sign-up";
}
