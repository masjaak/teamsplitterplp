// Pure helpers for the homepage's room-filter tabs.
//
// State machine:
//   Tabs:    Dibuka | Berjalan | Selesai | Arsip | Semua
//   Default: Dibuka
//
//   Tab → kinds the user wants to see
//     Dibuka   → ['Open']                  (registration still open)
//     Berjalan → ['Penuh', 'Berjalan']     (full or match-started, still in play)
//     Selesai  → ['Tutup']                 (form closed; mabar past its open window)
//     Arsip    → ['Arsip']                 (admin archived rooms)
//     Semua    → all kinds (no filter)
//
// All labels are Indonesian to match the rest of the public UI.
//
// Note on "Selesai": without bracket-per-room data on the homepage,
// "Selesai" maps to `Tutup` — rooms whose form window has ended.
// That's the cleanest available signal that "the mabar phase is
// over" without loading bracket data per row. Truly-finished
// brackets (bracket.status === "Finished") usually get archived
// soon after, so they show under "Arsip".
//
// See `room-filter.test.ts` for the full transition table.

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
      return new Set<RoomCardStatusKind>(["Penuh", "Berjalan"]);
    case "Selesai":
      return new Set<RoomCardStatusKind>(["Tutup"]);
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
