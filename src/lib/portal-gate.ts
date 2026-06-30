// Pure helper backing the PortalGate. Lives in `src/lib/` so both the
// frontend (PortalGate component) and the Convex backend defense-in-
// depth (`submitPlayerToRoom` / `submitTeamToRoom` guard) can import
// the same logic.
//
// State machine:
//   portal_status:
//     ┌─────────┐  admin toggles    ┌──────────────┐
//     │  open   │ ────────────────► │ maintenance  │
//     │ (default)│                   │              │
//     └─────────┘ ◄──────────────── └──────────────┘
//                    admin toggles
//
// Global scope:
//   portal open        → all routes pass through
//   portal maintenance → admin/auth pass through, user-facing routes block

export type PortalStatus = "open" | "maintenance";

export type PortalSettingsLike = {
  portalStatus?: string | undefined;
  portalMessage?: string | undefined;
  portalSubtext?: string | undefined;
};

export type PortalRoute =
  | "homepage"
  | "room-register"
  | "bracket-public"
  | "distribution-map"
  | "team-detail"
  | "admin"
  | "admin-sub";

export type PortalGateDecision =
  | { gated: false }
  | { gated: true; title: string; subtitle: string };

/**
 * Default copy — bapak-bapak voice, brand-flavored. Used when the admin
 * hasn't customized the maintenance message or left the inputs blank.
 */
export const PORTAL_DEFAULT_TITLE = "Portal lagi ditutup sementara, pak.";
export const PORTAL_DEFAULT_SUBTITLE =
  "Admin lagi olah data. Coba lagi nanti ya. Kalau lu panitia/admin, masuk lewat halaman admin.";

const GATED_ROUTES: ReadonlySet<PortalRoute> = new Set<PortalRoute>(["homepage", "room-register"]);

function nonEmptyTrimmed(s: string | undefined): string | null {
  if (typeof s !== "string") return null;
  const t = s.trim();
  return t.length === 0 ? null : t;
}

export function derivePortalGateState(
  settings: PortalSettingsLike | null,
  route: PortalRoute,
): PortalGateDecision {
  // Admin + read-only public routes are never gated.
  if (!GATED_ROUTES.has(route)) return { gated: false };

  // Defensive defaults: null settings (legacy installs, first boot) or
  // missing/unknown portalStatus → treat as open.
  if (settings === null) return { gated: false };
  const status = settings.portalStatus;
  if (status !== "maintenance") return { gated: false };

  const title = nonEmptyTrimmed(settings.portalMessage) ?? PORTAL_DEFAULT_TITLE;
  const subtitle = nonEmptyTrimmed(settings.portalSubtext) ?? PORTAL_DEFAULT_SUBTITLE;
  return { gated: true, title, subtitle };
}

/**
 * Server-side check for `submitPlayerToRoom` / `submitTeamToRoom` —
 * defense in depth so an attacker who edits the client can't bypass
 * the maintenance state by skipping the React component.
 */
export function isPortalMaintenance(settings: PortalSettingsLike | null): boolean {
  if (settings === null) return false;
  return settings.portalStatus === "maintenance";
}

// ---------------------------------------------------------------------------
// GLOBAL portal gate (hotfix) — the portal toggle controls the ENTIRE
// non-admin/non-auth app surface, not just homepage/room. Admin routes
// (`/admin*`) and auth routes (`/sign-in*`, `/sign-up*`, `/auth-callback*`)
// always bypass so the admin can reopen the portal and users can still
// authenticate.
// Static/system assets aren't React routes, so they're served regardless.
// ---------------------------------------------------------------------------

const PORTAL_BYPASS_PREFIXES = [
  "/",
  "/admin",
  "/distribution-map",
  "/history",
  "/jadwal",
  "/sign-in",
  "/sign-up",
  "/auth-callback",
] as const;

/** True when `pathname` must NEVER be gated by the global portal close. */
export function shouldBypassPortalGate(pathname: string): boolean {
  return PORTAL_BYPASS_PREFIXES.some(
    (prefix) => pathname === prefix || (prefix !== "/" && pathname.startsWith(prefix + "/")),
  );
}

/**
 * Whether a route should wait for the canonical Convex setting before
 * rendering. This prevents hard-refresh leaks where a member route renders
 * while `settings.getSettings` is still loading. Bypass routes keep moving so
 * admin can reopen the portal and auth can load normally.
 */
export function shouldHoldPortalGateWhileLoading(pathname: string): boolean {
  return !shouldBypassPortalGate(pathname);
}

/**
 * Whether to show the global "portal closed" page for this route.
 * Fails OPEN: null/missing/unknown settings → not closed (staging-safe;
 * a settings hiccup must not lock everyone out). Admin + auth routes
 * always pass.
 */
export function shouldShowPortalClosed(
  pathname: string,
  settings: PortalSettingsLike | null,
): boolean {
  if (shouldBypassPortalGate(pathname)) return false;
  return isPortalMaintenance(settings);
}
