// Pure helpers for custom room-slug normalization and validation.
//
// State machine (per agent_rule.txt):
//
//   raw input
//     ↓ normalizeRoomSlug
//   normalized lowercase a-z, 0-9, single hyphens, no leading/trailing hyphen
//     ↓ validateRoomSlug
//   { ok: true } | { ok: false, error }
//
// The validator is also a defense-in-depth check on raw user input — it
// rejects anything that isn't already shaped like a clean slug, so callers
// that forget to normalize first still get safe behavior.
//
// This file is shared between the Convex server (convex/rooms.ts) and the
// frontend (src/routes/admin.tsx) via the re-export at src/lib/room-slug.ts.

export const SLUG_MIN = 3;
export const SLUG_MAX = 40;

export const RESERVED_SLUGS: ReadonlyArray<string> = [
  "admin",
  "room",
  "rooms",
  "league",
  "api",
  "login",
  "settings",
  "dashboard",
  "home",
  "new",
  "create",
];

export const SLUG_ERRORS = {
  tooShort: "Link room minimal 3 karakter.",
  tooLong: "Link room maksimal 40 karakter.",
  invalidFormat: "Gunakan huruf kecil, angka, dan tanda strip saja.",
  reserved: "Link room ini tidak bisa dipakai. Coba nama lain.",
  duplicate: "Link room ini sudah dipakai. Coba nama lain.",
} as const;

// Allow a single hyphen between alphanumeric runs. Anchored. Disallows
// leading/trailing hyphens and double hyphens by construction.
const SHAPE_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * Normalize raw user input toward a valid slug shape:
 *   - lowercase
 *   - trim surrounding whitespace
 *   - turn whitespace and underscore into hyphen (separators)
 *   - drop any remaining non-[a-z0-9-] character outright (no replacement)
 *   - collapse runs of hyphens into one
 *   - strip leading/trailing hyphens
 *
 * Returns "" when nothing usable remains. The caller decides what to do
 * with empty (e.g. fall back to a random code).
 */
export function normalizeRoomSlug(raw: string): string {
  if (typeof raw !== "string") return "";
  const lower = raw.trim().toLowerCase();
  if (lower.length === 0) return "";
  // Whitespace + underscore are user-intent separators → hyphen.
  const withSeparators = lower.replace(/[\s_]+/g, "-");
  // Anything that isn't a-z, 0-9, or hyphen is removed (e.g. punctuation,
  // diacritics, emoji). This is intentional: we don't want to leak weird
  // characters into a URL path.
  const stripped = withSeparators.replace(/[^a-z0-9-]/g, "");
  // Collapse repeated hyphens that may now be adjacent.
  const collapsed = stripped.replace(/-+/g, "-");
  // Strip leading/trailing hyphens.
  return collapsed.replace(/^-+|-+$/g, "");
}

export type SlugValidation =
  | { ok: true }
  | { ok: false; error: string };

/**
 * Validate a slug's shape + length + reserved-list membership.
 * Pure function — no DB access, no uniqueness check.
 */
export function validateRoomSlug(slug: string): SlugValidation {
  if (slug.length < SLUG_MIN) {
    return { ok: false, error: SLUG_ERRORS.tooShort };
  }
  if (slug.length > SLUG_MAX) {
    return { ok: false, error: SLUG_ERRORS.tooLong };
  }
  if (!SHAPE_RE.test(slug)) {
    return { ok: false, error: SLUG_ERRORS.invalidFormat };
  }
  if (RESERVED_SLUGS.includes(slug)) {
    return { ok: false, error: SLUG_ERRORS.reserved };
  }
  return { ok: true };
}
