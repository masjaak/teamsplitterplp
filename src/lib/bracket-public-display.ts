import type { BracketRow, BracketMatchRow } from "./brackets";

// ---------------------------------------------------------------------------
// State machine: bracket public display
// ---------------------------------------------------------------------------
//
// Pure decision function used by the public room route to decide what to
// render in the "Jadwal Match" / bracket section. Centralised here so the
// transition logic can be unit-tested and so any consumer (room page,
// dedicated `/room/$roomCode/bracket` page, share-card preview, etc.)
// renders the same status across the app.
//
// Inputs come straight from Convex `getBracketBoard`:
//   - `bracket`: the bracket header row (or `null` when no bracket exists yet)
//   - `matches`: every match row that belongs to that bracket
//
// We never render `Draft` brackets as if they were live, but we DO want the
// public to see the structure once admin has materialised it (TBD vs TBD
// rounds + slot count) — that's an intentional "coming soon" preview.
//
// States:
//   - hidden:   no bracket (or no matches) — nothing to show
//   - draft:    bracket exists but admin hasn't pressed Start yet
//   - active:   tournament is running normally
//   - finished: a champion has been crowned (championTeamName may be empty
//               for legacy data — consumers should handle the optional)
//
// Anything outside this set (e.g. a corrupt status string slipping through)
// collapses to `hidden`. Public pages must never crash on unexpected data.

export type BracketPublicDisplay =
  | { kind: "hidden" }
  | { kind: "draft"; message: string }
  | { kind: "active" }
  | { kind: "finished"; championTeamName?: string };

const DRAFT_MESSAGE =
  "Bracket sedang disusun admin. Belum dimulai — slot bisa berubah.";

export function computeBracketPublicDisplay(
  bracket: BracketRow | null,
  matches: BracketMatchRow[],
): BracketPublicDisplay {
  // No bracket header → nothing to render. Orphaned matches without a
  // header are corrupt state; treat them the same.
  if (!bracket) return { kind: "hidden" };

  // A bracket header without any match rows is meaningless to the public
  // (no rounds to draw, no schedule). Hide defensively.
  if (matches.length === 0) return { kind: "hidden" };

  switch (bracket.status) {
    case "Draft":
      return { kind: "draft", message: DRAFT_MESSAGE };
    case "Active":
      return { kind: "active" };
    case "Finished":
      return {
        kind: "finished",
        championTeamName: bracket.championTeamName,
      };
    default:
      // Unknown status — never crash the page on bad data.
      return { kind: "hidden" };
  }
}
