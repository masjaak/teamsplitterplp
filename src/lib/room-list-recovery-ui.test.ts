import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/routes/jadwal.tsx", "utf8");
const roomList = readFileSync("src/features/room/JadwalRoomList.tsx", "utf8");

describe("/jadwal local recovery", () => {
  it("keeps the shell and filter owner outside the query boundary", () => {
    expect(source).toContain("<JadwalRoomList");
    expect(source.indexOf("useState<RoomFilterTab>")).toBeLessThan(
      source.indexOf("<RouteErrorBoundary"),
    );
    expect(source).toContain("<RouteErrorBoundary");
  });

  it("distinguishes loading, empty, and query error with local retry", () => {
    expect(roomList).toContain("rows === undefined");
    expect(roomList).toContain("Belum ada room mabar.");
    expect(source).toContain("Daftar Room belum berhasil dimuat.");
    expect(source).toContain("Periksa koneksi lalu coba lagi.");
    expect(source).toContain("fallback={(retry) =>");
    expect(source).not.toContain("window.location.reload()");
  });

  it("keeps one active backend query per runtime without polling or N+1 fallback", () => {
    expect(roomList.match(/useConvexQuery\(/g)).toHaveLength(1);
    expect(roomList.match(/useTanstackQuery\(/g)).toHaveLength(1);
    expect(roomList).toContain("if (isSupabaseDevRoomsEnabled(supabaseEnv))");
    expect(roomList).not.toContain('stagingSupabase ? "skip" : {}');
    expect(roomList).toContain("subscribeToSupabaseDevRooms");
    expect(roomList).not.toContain("refetchInterval");
    expect(roomList).not.toContain("setInterval(() => listRooms");
    expect(roomList).not.toContain("getValidPlayerCountByRoom");
  });
});
