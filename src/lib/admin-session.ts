// Lightweight admin session label (NOT auth) — stored per-browser
// in localStorage so each operator can stamp their audit log
// entries with a recognizable name. Falls back to "Admin" when
// nothing is set or the value is corrupted.
//
// Why no auth? Internal mabar tool, low-stakes. Adding accounts
// would be a separate, heavier feature.
//
// API:
//   ADMIN_LABEL_DEFAULT      — fallback string
//   ADMIN_LABEL_MAX_LENGTH   — sanitize cap
//   ADMIN_LABEL_STORAGE_KEY  — localStorage key (exported for tests)
//   sanitizeAdminLabel(s)    — pure: trim + cap + fallback
//   getAdminLabel()          — read from localStorage; SSR-safe
//   setAdminLabel(s)         — write sanitized; '' clears

export const ADMIN_LABEL_DEFAULT = "Admin";
export const ADMIN_LABEL_MAX_LENGTH = 32;
export const ADMIN_LABEL_STORAGE_KEY = "pakLoginAdminLabel";

// `window` is a browser-only global. Convex's tsc doesn't include the
// DOM lib, but this file is now transitively pulled in via
// admin-auth.ts → portal-gate.ts which Convex backend imports. Declare
// the narrow surface we use so Convex deploy typechecks pass without
// pulling the full DOM lib (which would balloon the Convex bundle).
declare const window: {
  localStorage: {
    getItem(k: string): string | null;
    setItem(k: string, v: string): void;
    removeItem(k: string): void;
  };
} & object;

export function sanitizeAdminLabel(input: string): string {
  const trimmed = (input ?? "").trim();
  if (!trimmed) return ADMIN_LABEL_DEFAULT;
  if (trimmed.length <= ADMIN_LABEL_MAX_LENGTH) return trimmed;
  return trimmed.slice(0, ADMIN_LABEL_MAX_LENGTH);
}

export function getAdminLabel(): string {
  if (typeof window === "undefined") return ADMIN_LABEL_DEFAULT;
  try {
    const raw = window.localStorage.getItem(ADMIN_LABEL_STORAGE_KEY);
    if (!raw) return ADMIN_LABEL_DEFAULT;
    const cleaned = sanitizeAdminLabel(raw);
    return cleaned || ADMIN_LABEL_DEFAULT;
  } catch {
    return ADMIN_LABEL_DEFAULT;
  }
}

export function setAdminLabel(input: string): void {
  if (typeof window === "undefined") return;
  try {
    const trimmed = (input ?? "").trim();
    if (!trimmed) {
      window.localStorage.removeItem(ADMIN_LABEL_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(
      ADMIN_LABEL_STORAGE_KEY,
      sanitizeAdminLabel(trimmed),
    );
  } catch {
    // localStorage quota / disabled / private mode — silent no-op,
    // session label just won't persist this turn.
  }
}
