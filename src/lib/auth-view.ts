// Pure decision helpers for the signed-out auth card + auth-page detection.
// Kept framework-free so the routing rule is unit-testable in isolation
// (see auth-view.test.ts) and the root route stays branch-light.

export type AuthView = "sign-up" | "sign-in";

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

/** True when `pathname` is a dedicated auth page (sign-up or sign-in). */
export function isAuthPath(pathname: string): boolean {
  return (
    pathname === "/sign-up" ||
    pathname.startsWith("/sign-up/") ||
    pathname === "/sign-in" ||
    pathname.startsWith("/sign-in/")
  );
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
 * SIGNED-OUT visitor may view without the Clerk sign-in wall: the
 * landing (`/`), `/about`, `/turnamen`, `/faq`, and the public-safe
 * `/map`. Strict prefix match so `/mapadmin` etc. cannot pierce.
 */
export function isPublicMarketingPath(pathname: string): boolean {
  if (pathname === "/") return true;
  const publicRoots = ["/about", "/turnamen", "/faq", "/map"];
  return publicRoots.some((root) => pathname === root || pathname.startsWith(root + "/"));
}

/** Only allow same-origin internal paths — blocks open-redirect abuse. */
function sanitizeInternalPath(value: string | null): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return null;
  return value;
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
    return sanitizeInternalPath(params.get("redirectTo"));
  }
  if (pathname === "/" || pathname === "/complete-profile" || isAuthPath(pathname)) {
    return null;
  }
  return sanitizeInternalPath(pathname + search);
}

/** Onboarding URL, carrying the post-onboarding return target if any. */
export function buildOnboardingPath(target: string | null): string {
  return target
    ? `/complete-profile?redirectTo=${encodeURIComponent(target)}`
    : "/complete-profile";
}

type ClerkRedirectUrls = {
  fallbackRedirectUrl: string;
  forceRedirectUrl: string;
};

/**
 * Clerk auth-complete destinations.
 *
 * `forceRedirectUrl` and `fallbackRedirectUrl` intentionally match so
 * OAuth callback/search params cannot preserve an auth-page URL and
 * leave a completed session sitting on /sign-in or /sign-up.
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
  const appRedirectUrl = target ?? "/";

  return {
    signIn: {
      fallbackRedirectUrl: appRedirectUrl,
      forceRedirectUrl: appRedirectUrl,
    },
    signUp: {
      fallbackRedirectUrl: appRedirectUrl,
      forceRedirectUrl: appRedirectUrl,
    },
  };
}
