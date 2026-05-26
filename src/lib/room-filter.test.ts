import { describe, expect, it } from "vitest";
import {
  filterRoomsByTab,
  isTabEmpty,
  type RoomFilterTab,
} from "./room-filter";
import type { RoomCardStatusKind } from "./room-card-status";

// State machine for the homepage's room-filter tab. All labels are
// Indonesian to match the rest of the public UI.
//
//   Tabs (states):  Dibuka | Berjalan | Selesai | Arsip | Semua
//   Event:          user taps a tab
//   Output:         filtered subset of room cards
//
//   Transitions:
//     Dibuka   → matches Open
//     Berjalan → matches Penuh + Berjalan      (active play)
//     Selesai  → matches Tutup                  (form-closed window)
//     Arsip    → matches Arsip
//     Semua    → matches everything (no filter)
//
//   Default tab on first render: Dibuka.
//   When the tab is empty, the empty-state copy directs the user
//   to "Lihat semua room" — see isTabEmpty.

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

  it("Dibuka: only Open kind passes", () => {
    expect(filterRoomsByTab(all, "Dibuka")).toHaveLength(2);
    expect(
      filterRoomsByTab(all, "Dibuka").every(
        (c) => c.status.kind === "Open",
      ),
    ).toBe(true);
  });

  it("Berjalan: includes Penuh + Berjalan kinds, excludes Open / Tutup / Arsip", () => {
    const filtered = filterRoomsByTab(all, "Berjalan");
    expect(filtered).toHaveLength(2);
    const kinds = filtered.map((c) => c.status.kind);
    expect(new Set(kinds)).toEqual(new Set(["Penuh", "Berjalan"]));
    expect(kinds).not.toContain("Open");
    expect(kinds).not.toContain("Tutup");
    expect(kinds).not.toContain("Arsip");
  });

  it("Selesai: only Tutup kind passes", () => {
    expect(filterRoomsByTab(all, "Selesai")).toHaveLength(1);
    expect(
      filterRoomsByTab(all, "Selesai").every(
        (c) => c.status.kind === "Tutup",
      ),
    ).toBe(true);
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
    filterRoomsByTab(all, "Dibuka");
    const after = all.map((c) => c.status.kind);
    expect(after).toEqual(before);
  });

  it("empty input → empty output for every tab", () => {
    const tabs: RoomFilterTab[] = [
      "Dibuka",
      "Berjalan",
      "Selesai",
      "Arsip",
      "Semua",
    ];
    for (const t of tabs) {
      expect(filterRoomsByTab([], t)).toEqual([]);
    }
  });

  it("regression: Arsip kind never appears under Dibuka / Berjalan / Selesai", () => {
    // Spec says archived rooms should be hidden behind the Arsip
    // filter unless 'Semua' is selected. Other tabs must never
    // surface them.
    const archive = card("Arsip");
    expect(filterRoomsByTab([archive], "Dibuka")).toEqual([]);
    expect(filterRoomsByTab([archive], "Berjalan")).toEqual([]);
    expect(filterRoomsByTab([archive], "Selesai")).toEqual([]);
    expect(filterRoomsByTab([archive], "Arsip")).toEqual([archive]);
    expect(filterRoomsByTab([archive], "Semua")).toEqual([archive]);
  });

  it("regression: Open kind never appears under Berjalan / Selesai / Arsip", () => {
    const open = card("Open");
    expect(filterRoomsByTab([open], "Dibuka")).toEqual([open]);
    expect(filterRoomsByTab([open], "Berjalan")).toEqual([]);
    expect(filterRoomsByTab([open], "Selesai")).toEqual([]);
    expect(filterRoomsByTab([open], "Arsip")).toEqual([]);
    expect(filterRoomsByTab([open], "Semua")).toEqual([open]);
  });
});

describe("isTabEmpty", () => {
  it("true when filtered output for the tab is empty", () => {
    expect(isTabEmpty([], "Dibuka")).toBe(true);
    expect(isTabEmpty([card("Arsip")], "Dibuka")).toBe(true);
  });

  it("false when at least one card matches the tab", () => {
    expect(isTabEmpty([card("Open")], "Dibuka")).toBe(false);
    expect(isTabEmpty([card("Tutup")], "Selesai")).toBe(false);
    expect(isTabEmpty([card("Berjalan")], "Berjalan")).toBe(false);
  });
});
