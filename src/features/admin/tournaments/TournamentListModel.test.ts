import { describe, expect, it } from "vitest";
import { ACTIVE, ALL, TRASH, matchesStatusFilter, roomNeedsAttention } from "./TournamentListModel";

// List filter: "active" (default) hides only archived events; "all" shows everything; a status shows that status.
// Trash: only trashed rows (deletedAt set) show under "trash"; every other filter hides them.
const row = (status: string, deletedAt?: number) => ({ status, deletedAt });
describe("tournament list status filter", () => {
  it("hides archived events by default and keeps everything else", () => {
    expect(matchesStatusFilter(row("archived"), ACTIVE)).toBe(false);
    for (const s of ["draft", "registration_open", "ongoing", "completed"])
      expect(matchesStatusFilter(row(s), ACTIVE)).toBe(true);
    expect(matchesStatusFilter(row("archived"), ALL)).toBe(true);
    expect(matchesStatusFilter(row("archived"), "archived")).toBe(true);
    expect(matchesStatusFilter(row("draft"), "archived")).toBe(false);
  });

  it("shows trashed events only in Trash", () => {
    for (const f of [ACTIVE, ALL, "archived"])
      expect(matchesStatusFilter(row("archived", 1), f)).toBe(false);
    expect(matchesStatusFilter(row("archived", 1), TRASH)).toBe(true);
    expect(matchesStatusFilter(row("archived"), TRASH)).toBe(false);
  });
});

// Room badge: only a live room (not Finished/Archived) without a tournament needs attention.
describe("room needs attention", () => {
  it("flags only live unlinked rooms", () => {
    expect(roomNeedsAttention({ status: "Open" }, false)).toBe(true);
    expect(roomNeedsAttention({ status: "Closed" }, false)).toBe(true);
    expect(roomNeedsAttention({ status: "Finished" }, false)).toBe(false);
    expect(roomNeedsAttention({ status: "Archived" }, false)).toBe(false);
    expect(roomNeedsAttention({ status: "Open" }, true)).toBe(false);
  });
});
