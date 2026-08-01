import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const detail = readFileSync("src/features/admin/tournaments/TournamentDetailPage.tsx", "utf8");
const board = readFileSync("src/components/bracket/BracketBoardView.tsx", "utf8");
const publicTournament = readFileSync("src/routes/tournament.$tournamentId.tsx", "utf8");

describe("Tournament recovery UI contract", () => {
  it("isolates the tournament detail route from the root error boundary", () => {
    expect(detail).toContain("RouteErrorBoundary");
    expect(detail).toContain("Kembali ke Tournament Management");
  });

  it("exposes manual registration controls independently from tournament transitions", () => {
    expect(detail).toContain("Buka Registration");
    expect(detail).toContain("Tutup Registration");
    expect(detail).toContain("openRegistration");
    expect(detail).toContain("closeRegistration");
  });

  it("explains safe reopen after the auto-close deadline", () => {
    expect(detail).toContain("Perbarui deadline sebelum membuka kembali registration");
  });

  it("uses the required regeneration warning before replacing generated structure", () => {
    expect(detail).toContain(
      "Perubahan format akan membuat bracket perlu digenerate ulang. Participant dan pendaftaran tidak akan dihapus.",
    );
  });

  it("provides editable tournament schedule and deadline inputs", () => {
    expect(detail.match(/type="datetime-local"/g)?.length).toBeGreaterThanOrEqual(2);
    expect(detail).toContain("Simpan Metadata & Jadwal");
  });

  it("renders individual bracket rows with participant avatars and semantics", () => {
    expect(board).toContain("entryType");
    expect(board).toContain("avatarUrl");
    expect(board).toContain("aria-label={`Player");
    expect(publicTournament).toContain("entryType={data.tournament.participantMode}");
  });

  it("offers name-only team regeneration with explicit roster preservation copy", () => {
    expect(detail).toContain("Regenerate Nama Team");
    expect(detail).toContain(
      "Nama team akan digenerate ulang. Susunan member, seed, dan bracket tidak akan berubah.",
    );
  });
});
