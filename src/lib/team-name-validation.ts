// Single source of truth for "is this string an acceptable team name?".
//
// Used on the CLIENT (Tournament Builder pool input) AND on the SERVER
// (`convex/brackets.ts` Phase 8.1 mutations). The two layers MUST agree
// — that's why this lives in `src/lib/` and is also imported by Convex
// modules (Convex bundles `src/lib/*` into its function runtime).
//
// State machine (regression-tested in team-name-validation.test.ts):
//
//   non-string       → { ok: false, ... }
//   empty / ws-only  → { ok: false, ... }
//   too long         → { ok: false, ... }
//   contains \n / \t / control char → { ok: false, ... }
//   otherwise        → { ok: true, cleaned: <trimmed string> }
//
// We DO NOT enforce uniqueness here — that's a caller concern. Callers
// (assignTeamToSlot, autoAssignTeams) already check duplicate occupancy
// case-insensitively. This module is the per-string validator only.

/**
 * UX limit, not a security boundary. Long enough for branded community
 * names, short enough that a match card on mobile doesn't wrap forever.
 * Tunable: bumping this won't break any existing data because the field
 * is `v.string()` in Convex with no length constraint.
 */
export const TEAM_NAME_MAX_LENGTH = 64;

export type TeamNameValidation = { ok: true; cleaned: string } | { ok: false; message: string };

// Reject ASCII control characters (0x00–0x1F + 0x7F). Newlines and tabs
// fall in this range. We deliberately do NOT strip them — visible
// rejection beats silent normalisation so admin notices the bad paste.
// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_RE = /[\u0000-\u001F\u007F]/;

export function validateTeamName(input: unknown): TeamNameValidation {
  if (typeof input !== "string") {
    return { ok: false, message: "Nama team wajib berupa teks." };
  }
  const trimmed = input.trim();
  if (trimmed.length === 0) {
    return { ok: false, message: "Nama team tidak boleh kosong." };
  }
  if (CONTROL_CHAR_RE.test(trimmed)) {
    return {
      ok: false,
      message: "Nama team tidak boleh mengandung baris baru / karakter kontrol.",
    };
  }
  if (trimmed.length > TEAM_NAME_MAX_LENGTH) {
    return {
      ok: false,
      message: `Nama team maksimal ${TEAM_NAME_MAX_LENGTH} karakter.`,
    };
  }
  return { ok: true, cleaned: trimmed };
}
