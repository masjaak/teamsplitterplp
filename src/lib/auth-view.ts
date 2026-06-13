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
  return pathname === "/sign-in" || pathname.startsWith("/sign-in/")
    ? "sign-in"
    : "sign-up";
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
