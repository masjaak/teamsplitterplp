import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "..", "..");
const source = readFileSync(
  resolve(ROOT, "src/features/tournament-participation/ProfileActiveTournaments.tsx"),
  "utf-8",
);

describe("Profile active tournament section", () => {
  it("shows active tournaments and links back to their room", () => {
    expect(source).toContain("Turnamen Aktif");
    expect(source).toContain("Lihat Turnamen");
    expect(source).toContain('to="/room/$roomCode"');
  });

  it("keeps individual participation free of team details and explains pending team assignment", () => {
    expect(source).toContain('participantMode === "team"');
    expect(source).toContain("Menunggu pembagian tim");
    expect(source).toContain("Role: {tournament.team.assignedRole ?? \"Belum tersedia\"}");
  });
});
