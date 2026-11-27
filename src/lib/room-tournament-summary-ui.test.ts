import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const summaryCard = readFileSync(
  new URL("../features/tournament-participation/RoomTournamentSummaryCard.tsx", import.meta.url),
  "utf8",
);
const participationCard = readFileSync(
  new URL("../features/tournament-participation/TournamentParticipationCard.tsx", import.meta.url),
  "utf8",
);

describe("room tournament summary", () => {
  it("shows tournament name, mode, registration status, deadline, and generation expectation", () => {
    expect(summaryCard).toContain("{summary.tournamentName}");
    expect(summaryCard).toContain('summary.participantMode === "team"');
    // Pen rGeit renders these as label/value fields (no colon suffix).
    expect(summaryCard).toContain("<dt>Status</dt>");
    expect(summaryCard).toContain("<dt>Pendaftaran</dt>");
    expect(summaryCard).toContain("<dt>Batas pendaftaran</dt>");
    expect(summaryCard).toContain("Team akan dibagi setelah pendaftaran ditutup.");
    expect(summaryCard).toContain("Tidak ada pembagian team untuk mode individual.");
  });

  it("loads the public summary for guests and signed-in members", () => {
    expect(participationCard).toContain("anyApi.roomTournamentSummary.getForRoom");
    expect(participationCard).toContain(
      "<RoomTournamentSummaryCard summary={tournamentSummary} />",
    );
  });
});
