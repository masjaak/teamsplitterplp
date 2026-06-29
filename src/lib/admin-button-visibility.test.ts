import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const adminRoute = readFileSync("src/routes/admin.tsx", "utf8");
const adminRoomSection = readFileSync("src/features/admin/rooms/RoomSection.tsx", "utf8");
const competitiveTeamPanel = readFileSync(
  "src/features/admin/competitive/CompetitiveTeamPanel.tsx",
  "utf8",
);
const tournamentBuilder = readFileSync("src/components/bracket/TournamentBuilderPanel.tsx", "utf8");

describe("admin action button visibility", () => {
  it("keeps Start Tournament on the strong PLP primary button style", () => {
    const startTournamentIndex = tournamentBuilder.lastIndexOf("Start Tournament");
    expect(startTournamentIndex).toBeGreaterThan(0);
    const surroundingButton = tournamentBuilder.slice(
      Math.max(0, startTournamentIndex - 400),
      startTournamentIndex + 200,
    );
    expect(surroundingButton).toContain("soft-button-primary");
  });

  it("keeps Buat Struktur Bracket visibly styled as a filled button", () => {
    expect(tournamentBuilder).toContain("Buat Struktur Bracket");
    expect(tournamentBuilder).toContain("bg-[var(--ink)]");
  });

  it("keeps important room management actions on explicit button classes", () => {
    for (const label of [
      "Open Registration",
      "Close Registration",
      "Tandai Selesai",
      "Archive Room",
      "Hapus Room",
      "Refresh",
    ]) {
      expect(`${adminRoute}\n${adminRoomSection}`).toContain(label);
    }
    expect(adminRoomSection).toContain("room-action-button");
    expect(adminRoomSection).toContain("room-action-button-destructive");
  });

  it("keeps Generate Team Kompetitif visibly styled and gated by saved selection", () => {
    expect(competitiveTeamPanel).toContain("Generate Team Kompetitif");
    expect(competitiveTeamPanel).toContain("soft-button-primary");
    expect(competitiveTeamPanel).toContain("savedSelectionCount");
    expect(competitiveTeamPanel).toContain("hasSavedSelection");
    expect(adminRoute).toContain("savedSelectionCount={competitiveSaved?.length ?? 0}");
  });
});
