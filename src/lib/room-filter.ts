// Pure helpers for the homepage's room-filter tabs.
//
// State machine:
//   Tabs:    Dibuka | Berjalan | Selesai | Arsip | Semua
//   Default: smart-pick — first non-empty of Dibuka → Berjalan → Semua
//
//   Tab → kinds the user wants to see (NO data mutation; pure derived view)
//     Dibuka   → ['Open']                          (registration open)
//     Berjalan → ['Penuh', 'Berjalan', 'Tutup']    (full / match-started / closed)
//     Selesai  → []  (intentionally empty — see below)
//     Arsip    → ['Arsip']                          (admin archived)
//     Semua    → all kinds                          (no filter)
//
// "Selesai" intentionally empty:
//   The current data model has no per-room "finished" signal. Bracket
//   status lives on a separate table (brackets.status === "Finished")
//   which the homepage doesn't load per row today. Until that wiring
//   exists, Selesai stays empty rather than overlapping with another
//   tab. Admin-archived rooms (which represent post-mabar cleanup)
//   appear under Arsip.
//
// Why "Tutup" lives under Berjalan and not Selesai:
//   "Tutup" means the room is closed (manual_closed OR deadline_passed)
//   but NOT yet archived. From the user's perspective the mabar is
//   actively happening or just wrapped up — it's not a leftover state.
//   Including it in Berjalan keeps full + closed + match-started rooms
//   together so a quick scan of "Berjalan" surfaces every room that's
//   no longer accepting registrations.
//
// All labels are Indonesian to match the rest of the public UI.
//
// See `room-filter.test.ts` for the canonical contract.

import type { RoomCardStatusKind } from "./room-card-status";

export type RoomFilterTab =
  | "Dibuka"
  | "Berjalan"
  | "Selesai"
  | "Arsip"
  | "Semua";

export const ROOM_FILTER_TABS: ReadonlyArray<RoomFilterTab> = [
  "Dibuka",
  "Berjalan",
  "Selesai",
  "Arsip",
  "Semua",
];

export const DEFAULT_ROOM_FILTER_TAB: RoomFilterTab = "Dibuka";

/** Set of status kinds visible under the given tab. */
function kindsForTab(tab: RoomFilterTab): Set<RoomCardStatusKind> | null {
  switch (tab) {
    case "Dibuka":
      return new Set<RoomCardStatusKind>(["Open"]);
    case "Berjalan":
      return new Set<RoomCardStatusKind>(["Penuh", "Berjalan", "Tutup"]);
    case "Selesai":
      // Empty until per-room bracket-finished signal is wired up.
      return new Set<RoomCardStatusKind>();
    case "Arsip":
      return new Set<RoomCardStatusKind>(["Arsip"]);
    case "Semua":
      return null; // sentinel: no filter
  }
}

/**
 * Pure filter — returns a NEW array containing only the cards whose
 * status.kind is visible under the given tab. Generic over any object
 * that exposes `.status.kind`, so the homepage can pass its own
 * RoomCardData type without leaking into this module.
 */
export function filterRoomsByTab<T extends { status: { kind: RoomCardStatusKind } }>(
  cards: T[],
  tab: RoomFilterTab,
): T[] {
  const kinds = kindsForTab(tab);
  if (kinds === null) return cards.slice();
  return cards.filter((c) => kinds.has(c.status.kind));
}

/** True when no card matches the given tab. */
export function isTabEmpty<
  T extends { status: { kind: RoomCardStatusKind } },
>(cards: T[], tab: RoomFilterTab): boolean {
  return filterRoomsByTab(cards, tab).length === 0;
}

/**
 * Smart default tab on first render: prefer Dibuka, else Berjalan,
 * else Semua. Keeps the user from landing on an empty default and
 * having to manually click around.
 *
 * Selesai is intentionally not in the fallback chain (it's empty
 * by design today). Arsip is also skipped — admin-archived rooms
 * are usually noise on first visit.
 */
export function pickInitialTab<
  T extends { status: { kind: RoomCardStatusKind } },
>(cards: T[]): RoomFilterTab {
  if (!isTabEmpty(cards, "Dibuka")) return "Dibuka";
  if (!isTabEmpty(cards, "Berjalan")) return "Berjalan";
  return "Semua";
}
