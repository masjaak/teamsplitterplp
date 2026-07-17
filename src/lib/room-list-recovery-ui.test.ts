import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/routes/jadwal.tsx", "utf8");

describe("/jadwal local recovery", () => {
  it("keeps the shell and filter owner outside the query boundary", () => {
    expect(source).toContain("function RoomListQuery");
    expect(source.indexOf("useState<RoomFilterTab>")).toBeLessThan(
      source.indexOf("function RoomListQuery"),
    );
    expect(source).toContain("<RouteErrorBoundary");
  });

  it("distinguishes loading, empty, and query error with local retry", () => {
    expect(source).toContain("rows === undefined");
    expect(source).toContain("Belum ada room mabar.");
    expect(source).toContain("Daftar Room belum berhasil dimuat.");
    expect(source).toContain("Periksa koneksi lalu coba lagi.");
    expect(source).toContain("fallback={(retry) =>");
    expect(source).not.toContain("window.location.reload()");
  });

  it("retains exactly one reactive query and no polling or N+1 fallback", () => {
    expect(source.match(/useQuery\(/g)).toHaveLength(1);
    expect(source).toContain("useQuery(anyApi.rooms.listRoomsWithCounts, {})");
    expect(source).not.toContain("setInterval(() => listRooms");
    expect(source).not.toContain("getValidPlayerCountByRoom");
  });
});
