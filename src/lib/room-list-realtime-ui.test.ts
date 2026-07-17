import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const jadwal = readFileSync("src/routes/jadwal.tsx", "utf8");
const roomClient = readFileSync("src/lib/rooms.ts", "utf8");

describe("/jadwal reactive room list", () => {
  it("owns exactly one Convex subscription and no imperative room fetch", () => {
    expect(jadwal).toContain("useQuery(anyApi.rooms.listRoomsWithCounts, {})");
    expect(jadwal.match(/useQuery\(/g)).toHaveLength(1);
    expect(jadwal).not.toContain("listRoomsWithCounts()");
    expect(jadwal).not.toContain("setRooms(");
  });

  it("does not retain the per-room count fallback", () => {
    expect(roomClient).not.toContain("falling back to per-room counts");
    expect(roomClient).not.toContain("getValidPlayerCountByRoom");
  });

  it("keeps local filters and limits the skeleton to the initial subscription", () => {
    expect(jadwal).toContain("useState<RoomFilterTab>(DEFAULT_ROOM_FILTER_TAB)");
    expect(jadwal).toContain("rows === undefined");
    expect(jadwal).toContain("tabAutoPicked.current");
  });
});
