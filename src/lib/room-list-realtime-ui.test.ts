import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const jadwal = readFileSync("src/routes/jadwal.tsx", "utf8");
const roomList = readFileSync("src/features/room/JadwalRoomList.tsx", "utf8");
const roomClient = readFileSync("src/lib/rooms.ts", "utf8");
const rootApp = readFileSync("src/components/root/RootApp.tsx", "utf8");

describe("/jadwal reactive room list", () => {
  it("keeps Convex and Supabase queries in separate runtime components", () => {
    expect(jadwal).toContain("<JadwalRoomList");
    expect(roomList).toContain("if (isSupabaseDevRoomsEnabled(supabaseEnv))");
    expect(roomList).toContain("function ConvexRoomList");
    expect(roomList).toContain("anyApi.rooms.listRoomsWithCounts");
    expect(roomList).toContain("function SupabaseDevRoomList");
    expect(roomList).toContain("subscribeToSupabaseDevRooms");
    expect(roomList).toContain("queryClient.invalidateQueries");
    expect(roomList.match(/useConvexQuery\(/g)).toHaveLength(1);
    expect(roomList.match(/useTanstackQuery\(/g)).toHaveLength(1);
    expect(roomList).not.toContain('stagingSupabase ? "skip" : {}');
    expect(jadwal).not.toContain("listRoomsWithCounts()");
    expect(jadwal).not.toContain("setRooms(");
  });

  it("skips the Convex client and provider only for the exact staged /jadwal pilot", () => {
    expect(rootApp).toContain("ownsStagingSupabaseRoomsRoute");
    expect(rootApp).toContain("!isSupabaseDevRoomsRoute");
    expect(rootApp).toContain("if (isSupabaseDevRoomsRoute)");
    expect(rootApp.indexOf("if (isSupabaseDevRoomsRoute)")).toBeLessThan(
      rootApp.indexOf("if (!convex)"),
    );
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
