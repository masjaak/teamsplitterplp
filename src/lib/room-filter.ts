// Pure helpers for the homepage's room-filter tabs.
//
// State machine:
//   Tabs:    Open | Selesai | Arsip | Semua
//   Default: Open
//
//   Tab → kinds the user wants to see
//     Open    → ['Open']
//     Selesai → ['Penuh', 'Berjalan', 'Tutup']  (registered/locked-but-relevant)
//     Arsip   → ['Arsip']
//     Semua   → all kinds
//
// See `room-filter.test.ts` for the full transition table and the
// regression case ("Arsip kind never appears under Open or Selesai").

import type { RoomCardStatusKind } from "./room-card-status";

export type RoomFilterTab = "Open" | "Selesai" | "Arsip" | "Semua";

export const ROOM_FILTER_TABS: ReadonlyArray<RoomFilterTab> = [
  "Open",
  "Selesai",
  "Arsip",
  "Semua",
];

export const DEFAULT_ROOM_FILTER_TAB: RoomFilterTab = "Open";

/** Set of status kinds visible under the given tab. */
function kindsForTab(tab: RoomFilterTab): Set<RoomCardStatusKind> | null {
  switch (tab) {
    case "Open":
      return new Set<RoomCardStatusKind>(["Open"]);
    case "Selesai":
      return new Set<RoomCardStatusKind>(["Penuh", "Berjalan", "Tutup"]);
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
