import { describe, expect, it } from "vitest";
import {
  filterRoomsByTab,
  isTabEmpty,
  type RoomFilterTab,
} from "./room-filter";
import type { RoomCardStatusKind } from "./room-card-status";

// State machine for the homepage's room-filter tab:
//
//   Tabs (states):  Open | Selesai | Arsip | Semua
//   Event:          user taps a tab
//   Output:         filtered subset of room cards
//
//   Transitions:
//     Open    → matches Open
//     Selesai → matches Penuh + Berjalan + Tutup  (active-but-locked)
//     Arsip   → matches Arsip
//     Semua   → matches everything (no filter)
//
//   Default tab on first render: Open.
//   When the Open list is empty, the empty-state copy directs the
//   user to "Lihat semua room" — see isTabEmpty.

type StatusOnly = { status: { kind: RoomCardStatusKind } };

const card = (kind: RoomCardStatusKind): StatusOnly => ({
  status: { kind },
});

describe("filterRoomsByTab", () => {
  const all: StatusOnly[] = [
    card("Open"),
    card("Open"),
    card("Penuh"),
    card("Berjalan"),
    card("Tutup"),
    card("Arsip"),
    card("Arsip"),
  ];

  it("Open: only Open kind passes", () => {
    expect(filterRoomsByTab(all, "Open")).toHaveLength(2);
    expect(
      filterRoomsByTab(all, "Open").every(
        (c) => c.status.kind === "Open",
      ),
    ).toBe(true);
  });

  it("Selesai: includes Penuh + Berjalan + Tutup, excludes Open + Arsip", () => {
    const filtered = filterRoomsByTab(all, "Selesai");
    expect(filtered).toHaveLength(3);
    const kinds = filtered.map((c) => c.status.kind);
    expect(new Set(kinds)).toEqual(new Set(["Penuh", "Berjalan", "Tutup"]));
    expect(kinds).not.toContain("Open");
    expect(kinds).not.toContain("Arsip");
  });

  it("Arsip: only Arsip kind passes", () => {
    expect(filterRoomsByTab(all, "Arsip")).toHaveLength(2);
    expect(
      filterRoomsByTab(all, "Arsip").every(
        (c) => c.status.kind === "Arsip",
      ),
    ).toBe(true);
  });

  it("Semua: returns all cards (no filter)", () => {
    expect(filterRoomsByTab(all, "Semua")).toHaveLength(all.length);
  });

  it("does not mutate input array", () => {
    const before = all.map((c) => c.status.kind);
    filterRoomsByTab(all, "Open");
    const after = all.map((c) => c.status.kind);
    expect(after).toEqual(before);
  });

  it("empty input → empty output for every tab", () => {
    const tabs: RoomFilterTab[] = ["Open", "Selesai", "Arsip", "Semua"];
    for (const t of tabs) {
      expect(filterRoomsByTab([], t)).toEqual([]);
    }
  });

  it("regression: Arsip kind never appears under Selesai or Open", () => {
    // Spec says archived rooms should be hidden behind the Arsip
    // filter unless 'Semua' is selected. Other tabs must never
    // surface them.
    const archive = card("Arsip");
    expect(filterRoomsByTab([archive], "Open")).toEqual([]);
    expect(filterRoomsByTab([archive], "Selesai")).toEqual([]);
    expect(filterRoomsByTab([archive], "Arsip")).toEqual([archive]);
    expect(filterRoomsByTab([archive], "Semua")).toEqual([archive]);
  });
});

describe("isTabEmpty", () => {
  it("true when filtered output for the tab is empty", () => {
    expect(isTabEmpty([], "Open")).toBe(true);
    expect(isTabEmpty([card("Arsip")], "Open")).toBe(true);
  });

  it("false when at least one card matches the tab", () => {
    expect(isTabEmpty([card("Open")], "Open")).toBe(false);
    expect(isTabEmpty([card("Tutup")], "Selesai")).toBe(false);
  });
});
