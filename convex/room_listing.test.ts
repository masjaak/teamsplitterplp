import { describe, expect, it } from "vitest";
import { isListedRoom, pickLatestActiveRoom } from "./roomShared";

// Member-facing listings and community stats skip test events and trashed events.
describe("isListedRoom", () => {
  it("hides test and trashed rooms", () => {
    expect(isListedRoom({})).toBe(true);
    expect(isListedRoom({ isTestEvent: true })).toBe(false);
    expect(isListedRoom({ deletedAt: 1 })).toBe(false);
  });
  it("never picks a test room as the latest active room", () => {
    const rows = [
      { status: "Open", createdAt: 2, isTestEvent: true },
      { status: "Open", createdAt: 1 },
    ];
    expect(pickLatestActiveRoom(rows)?.createdAt).toBe(1);
  });
});
