import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const adminRoute = readFileSync("src/routes/admin.tsx", "utf8");
const legacyTournamentTools = readFileSync(
  "src/features/admin/tournaments/LegacyRoomToolsPage.tsx",
  "utf8",
);
const adminRoomSection = readFileSync("src/features/admin/rooms/RoomSection.tsx", "utf8");
const playerRosterSection = readFileSync(
  "src/features/admin/players/PlayerRosterSection.tsx",
  "utf8",
);
const competitiveTeamPanel = readFileSync(
  "src/features/admin/competitive/CompetitiveTeamPanel.tsx",
  "utf8",
);
const competitiveApplyPanel = readFileSync(
  "src/features/admin/competitive/CompetitiveApplyPanel.tsx",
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
      expect(`${legacyTournamentTools}\n${adminRoomSection}\n${playerRosterSection}`).toContain(
        label,
      );
    }
    expect(adminRoomSection).toContain("room-action-button");
    expect(adminRoomSection).toContain("room-action-button-destructive");
  });

  it("keeps Generate Team Kompetitif visibly styled and gated by saved selection", () => {
    expect(competitiveTeamPanel).toContain("Generate Team Kompetitif");
    expect(competitiveTeamPanel).toContain("soft-button-primary");
    expect(competitiveTeamPanel).toContain("savedSelectionCount");
    expect(competitiveTeamPanel).toContain("hasSavedSelection");
    expect(legacyTournamentTools).toContain("savedSelectionCount={competitiveSaved?.length ?? 0}");
    expect(adminRoute).not.toContain("CompetitiveTeamPanel");
  });

  it("keeps Reset Team Kompetitif text inside a visibly styled button", () => {
    const resetIndex = competitiveTeamPanel.indexOf("Reset Team Kompetitif");
    expect(resetIndex).toBeGreaterThan(0);
    const surroundingButton = competitiveTeamPanel.slice(Math.max(0, resetIndex - 500), resetIndex);

    expect(surroundingButton).toContain("btn-secondary");
    expect(surroundingButton).toContain("inline-flex");
    expect(surroundingButton).toContain("items-center");
    expect(surroundingButton).toContain("justify-center");
    expect(surroundingButton).toContain("min-w-fit");
    expect(surroundingButton).toContain("whitespace-normal");
  });

  it("keeps Terapkan ke Hasil Split Team inside a visibly styled button", () => {
    const applyIndex = competitiveApplyPanel.lastIndexOf("Terapkan ke Hasil Split Team");
    expect(applyIndex).toBeGreaterThan(0);
    const surroundingButton = competitiveApplyPanel.slice(
      Math.max(0, applyIndex - 500),
      applyIndex,
    );

    expect(surroundingButton).toContain("bg-amber-600");
    expect(surroundingButton).toContain("inline-flex");
    expect(surroundingButton).toContain("items-center");
    expect(surroundingButton).toContain("justify-center");
    expect(surroundingButton).toContain("whitespace-normal");
  });
});
