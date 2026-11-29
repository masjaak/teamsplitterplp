import { describe, expect, it } from "vitest";
import { ACTIVE, ALL, matchesStatusFilter, roomNeedsAttention } from "./TournamentListModel";

// List filter: "active" (default) hides only archived events; "all" shows everything; a status shows that status.
describe("tournament list status filter", () => {
  it("hides archived events by default and keeps everything else", () => {
    expect(matchesStatusFilter("archived", ACTIVE)).toBe(false);
    for (const s of ["draft", "registration_open", "ongoing", "completed"]) expect(matchesStatusFilter(s, ACTIVE)).toBe(true);
    expect(matchesStatusFilter("archived", ALL)).toBe(true);
    expect(matchesStatusFilter("archived", "archived")).toBe(true);
    expect(matchesStatusFilter("draft", "archived")).toBe(false);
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
