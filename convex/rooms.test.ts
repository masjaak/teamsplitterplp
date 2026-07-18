import { describe, expect, it } from "vitest";
import {
  sortRoomsByCreatedAtDesc,
  pickLatestActiveRoom,
} from "./rooms";

// ---------------------------------------------------------------------------
// Regression: defensive sort when createdAt is missing
//
// Bug: rooms:listRooms used to throw or return NaN-sorted output if a row
// somehow had no createdAt (legacy data, partial migration). Now the
// comparator falls back to 0 so the sort is total and stable.
// ---------------------------------------------------------------------------

describe("sortRoomsByCreatedAtDesc", () => {
  it("returns [] for an empty input", () => {
    expect(sortRoomsByCreatedAtDesc([])).toEqual([]);
  });

  it("sorts newest first by createdAt", () => {
    const rows = [
      { id: "a", createdAt: 100 },
      { id: "b", createdAt: 300 },
      { id: "c", createdAt: 200 },
    ];
    const out = sortRoomsByCreatedAtDesc(rows);
    expect(out.map((r) => r.id)).toEqual(["b", "c", "a"]);
  });

  it("does not mutate the input array", () => {
    const rows = [{ createdAt: 1 }, { createdAt: 2 }];
    const before = JSON.stringify(rows);
    sortRoomsByCreatedAtDesc(rows);
    expect(JSON.stringify(rows)).toBe(before);
  });

  it("treats missing createdAt as 0 and pushes it to the end", () => {
    const rows = [
      { id: "missing" },
      { id: "newest", createdAt: 200 },
      { id: "old", createdAt: 50 },
    ];
    const out = sortRoomsByCreatedAtDesc(rows as Array<{ id: string; createdAt?: number }>);
    expect(out.map((r) => r.id)).toEqual(["newest", "old", "missing"]);
  });

  it("never returns NaN from the comparator (would corrupt sort)", () => {
    const rows = [{ createdAt: undefined }, { createdAt: undefined }, { createdAt: 1 }];
    const out = sortRoomsByCreatedAtDesc(rows);
    expect(out.length).toBe(3);
    // The single defined row must come first.
    expect(out[0].createdAt).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// pickLatestActiveRoom: state-machine guard test (Archived is excluded)
// ---------------------------------------------------------------------------

describe("pickLatestActiveRoom", () => {
  const sample = [
    { id: "old-open", status: "Open", createdAt: 100 },
    { id: "newest-archived", status: "Archived", createdAt: 500 },
    { id: "finished", status: "Finished", createdAt: 400 },
    { id: "mid-closed", status: "Closed", createdAt: 300 },
  ];

  it("returns null when there are no live rooms", () => {
    expect(pickLatestActiveRoom([])).toBeNull();
    expect(
      pickLatestActiveRoom([{ id: "x", status: "Archived", createdAt: 1 }]),
    ).toBeNull();
  });

  it("excludes Archived rooms even if they are the newest", () => {
    const picked = pickLatestActiveRoom(sample);
    expect(picked?.id).toBe("mid-closed");
  });

  it("excludes Finished rooms from active selection", () => {
    expect(pickLatestActiveRoom(sample)?.id).toBe("mid-closed");
  });

  it("treats Open and Closed as live", () => {
    const open = { id: "o", status: "Open", createdAt: 1 };
    const closed = { id: "c", status: "Closed", createdAt: 2 };
    expect(pickLatestActiveRoom([open])?.id).toBe("o");
    expect(pickLatestActiveRoom([closed])?.id).toBe("c");
  });
});
