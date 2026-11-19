import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const jadwal = readFileSync("src/routes/jadwal.tsx", "utf8");
const roomList = readFileSync("src/features/room/JadwalRoomList.tsx", "utf8");
const roomClient = readFileSync("src/lib/rooms.ts", "utf8");

describe("/jadwal reactive room list", () => {
  it("uses Convex in production and the staging Supabase query plus Realtime in the pilot", () => {
    expect(jadwal).toContain("<JadwalRoomList");
    expect(roomList).toContain("useConvexQuery(");
    expect(roomList).toContain("anyApi.rooms.listRoomsWithCounts");
    expect(roomList).toContain('stagingSupabase ? "skip" : {}');
    expect(roomList).toContain("enabled: stagingSupabase");
    expect(roomList).toContain("subscribeToSupabaseDevRooms");
    expect(roomList).toContain("queryClient.invalidateQueries");
    expect(roomList.match(/useConvexQuery\(/g)).toHaveLength(1);
    expect(roomList.match(/useTanstackQuery\(/g)).toHaveLength(1);
    expect(jadwal).not.toContain("listRoomsWithCounts()");
    expect(jadwal).not.toContain("setRooms(");
  });

  it("does not retain the per-room count fallback", () => {
    expect(roomClient).not.toContain("falling back to per-room counts");
    expect(roomClient).not.toContain("getValidPlayerCountByRoom");
  });

  it("keeps local filters and limits the skeleton to the initial subscription", () => {
    expect(jadwal).toContain("useState<RoomFilterTab>(DEFAULT_ROOM_FILTER_TAB)");
    expect(roomList).toContain("rows === undefined");
    expect(roomList).toContain("tabAutoPicked.current");
  });
});
