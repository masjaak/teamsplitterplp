import { describe, expect, it } from "vitest";
import {
  filterRoomsByTab,
  isTabEmpty,
  pickInitialTab,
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
//     Berjalan → matches Penuh + Berjalan + Tutup   (active, not archived)
//     Selesai  → matches Selesai                    (admin marked as selesai)
//     Arsip    → matches Arsip
//     Semua    → matches everything (no filter)
//
//   Default tab on first render: smart-pick — first non-empty of
//   Dibuka → Berjalan → Semua. Selesai/Arsip are skipped from the
//   fallback chain (they're terminal states that are noise on
//   first visit).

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
    card("Selesai"),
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

  it("Berjalan: includes Penuh + Berjalan + Tutup, excludes Open + Selesai + Arsip", () => {
    const filtered = filterRoomsByTab(all, "Berjalan");
    expect(filtered).toHaveLength(3);
    const kinds = filtered.map((c) => c.status.kind);
    expect(new Set(kinds)).toEqual(new Set(["Penuh", "Berjalan", "Tutup"]));
    expect(kinds).not.toContain("Open");
    expect(kinds).not.toContain("Selesai");
    expect(kinds).not.toContain("Arsip");
  });

  it("Berjalan regression: a 50/50 full room (Penuh kind) MUST be visible", () => {
    // Spec: AFTER BEDTIME MABAR with 50/50 player must appear under
    // Berjalan once registration is no longer Open.
    const fullRoom = card("Penuh");
    expect(filterRoomsByTab([fullRoom], "Berjalan")).toEqual([fullRoom]);
  });

  it("Selesai: only Selesai kind passes", () => {
    const selesai = card("Selesai");
    expect(filterRoomsByTab([selesai], "Selesai")).toEqual([selesai]);
    const withoutSelesai = [card("Open"), card("Penuh")];
    expect(filterRoomsByTab(withoutSelesai, "Selesai")).toEqual([]);
    expect(filterRoomsByTab([selesai, ...withoutSelesai], "Selesai")).toEqual([selesai]);
  });

  it("Arsip: only Arsip kind passes", () => {
    expect(filterRoomsByTab(all, "Arsip")).toHaveLength(2);
    expect(
      filterRoomsByTab(all, "Arsip").every(
        (c) => c.status.kind === "Arsip",
      ),
    ).toBe(true);
  });

  it("Semua: returns all cards (no filter) — including Penuh, Tutup, Arsip", () => {
    expect(filterRoomsByTab(all, "Semua")).toHaveLength(all.length);
  });

  it("Safety: a full room (Penuh) shows up in Semua even if it's not in Dibuka", () => {
    // Per spec: 'If a room is no longer Dibuka because it is full,
    // it must be visible in Berjalan' — and ALSO in Semua.
    const fullRoom = card("Penuh");
    expect(filterRoomsByTab([fullRoom], "Dibuka")).toEqual([]);
    expect(filterRoomsByTab([fullRoom], "Berjalan")).toEqual([fullRoom]);
    expect(filterRoomsByTab([fullRoom], "Semua")).toEqual([fullRoom]);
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
    const archive = card("Arsip");
    expect(filterRoomsByTab([archive], "Dibuka")).toEqual([]);
    expect(filterRoomsByTab([archive], "Berjalan")).toEqual([]);
    expect(filterRoomsByTab([archive], "Selesai")).toEqual([]);
    expect(filterRoomsByTab([archive], "Arsip")).toEqual([archive]);
    expect(filterRoomsByTab([archive], "Semua")).toEqual([archive]);
  });

  it("regression: Selesai kind only under Selesai / Semua", () => {
    const selesai = card("Selesai");
    expect(filterRoomsByTab([selesai], "Dibuka")).toEqual([]);
    expect(filterRoomsByTab([selesai], "Berjalan")).toEqual([]);
    expect(filterRoomsByTab([selesai], "Selesai")).toEqual([selesai]);
    expect(filterRoomsByTab([selesai], "Arsip")).toEqual([]);
    expect(filterRoomsByTab([selesai], "Semua")).toEqual([selesai]);
  });

  it("regression: Open kind only under Dibuka / Semua", () => {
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
    expect(isTabEmpty([card("Tutup")], "Berjalan")).toBe(false);
    expect(isTabEmpty([card("Berjalan")], "Berjalan")).toBe(false);
    expect(isTabEmpty([card("Penuh")], "Berjalan")).toBe(false);
  });

  it("Selesai is only non-empty for Selesai-kind rooms", () => {
    expect(isTabEmpty([card("Open")], "Selesai")).toBe(true);
    expect(isTabEmpty([card("Penuh")], "Selesai")).toBe(true);
    expect(isTabEmpty([card("Selesai")], "Selesai")).toBe(false);
  });
});

describe("pickInitialTab", () => {
  it("Dibuka when there is at least one open room", () => {
    expect(pickInitialTab([card("Open")])).toBe("Dibuka");
    expect(
      pickInitialTab([card("Open"), card("Penuh"), card("Arsip")]),
    ).toBe("Dibuka");
  });

  it("Berjalan when no open rooms but at least one full / Tutup / Berjalan", () => {
    expect(pickInitialTab([card("Penuh")])).toBe("Berjalan");
    expect(pickInitialTab([card("Tutup")])).toBe("Berjalan");
    expect(pickInitialTab([card("Berjalan")])).toBe("Berjalan");
    expect(
      pickInitialTab([card("Tutup"), card("Arsip")]),
    ).toBe("Berjalan");
  });

  it("Semua when only archived rooms exist", () => {
    expect(pickInitialTab([card("Arsip")])).toBe("Semua");
    expect(pickInitialTab([card("Arsip"), card("Arsip")])).toBe("Semua");
  });

  it("Semua when no rooms at all", () => {
    expect(pickInitialTab([])).toBe("Semua");
  });

  it("never picks Selesai (terminal state, not in fallback chain)", () => {
    // Even if a Selesai room exists, Selesai isn't in the fallback chain.
    expect(pickInitialTab([card("Selesai")])).toBe("Semua");
    expect(pickInitialTab([card("Tutup")])).toBe("Berjalan");
  });
});
