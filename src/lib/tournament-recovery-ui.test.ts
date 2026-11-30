import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const detail = readFileSync("src/features/admin/tournaments/TournamentDetailPage.tsx", "utf8");
const formatTab = readFileSync(
  "src/features/admin/tournaments/tabs/TournamentFormatTab.tsx",
  "utf8",
);
const lifecycle = readFileSync(
  "src/features/admin/tournaments/components/TournamentLifecycleHeader.tsx",
  "utf8",
);
const settings = readFileSync(
  "src/features/admin/tournaments/tabs/TournamentSettingsTab.tsx",
  "utf8",
);
const board =
  readFileSync("src/components/bracket/BracketBoardView.tsx", "utf8") +
  readFileSync("src/components/bracket/BracketBoardNode.tsx", "utf8");
const publicTournament = readFileSync(
  "src/features/tournament-participation/TournamentMemberBracketSection.tsx",
  "utf8",
);

describe("Tournament recovery UI contract", () => {
  it("isolates the tournament detail route from the root error boundary", () => {
    expect(detail).toContain("RouteErrorBoundary");
    expect(detail).toContain("Kembali ke Tournament Management");
  });

  it("routes registration controls through the tournament lifecycle state machine", () => {
    expect(lifecycle).toContain("Buka Registration");
    expect(lifecycle).toContain("Tutup Registration");
    expect(lifecycle).toContain('transitionTournament(data.tournament._id, "open_registration")');
    expect(lifecycle).toContain('transitionTournament(data.tournament._id, "close_registration")');
    expect(lifecycle).not.toContain("openRegistration");
    expect(lifecycle).not.toContain("closeRegistration");
  });

  it("explains safe reopen after the auto-close deadline", () => {
    expect(lifecycle).toContain("Perbarui deadline sebelum membuka kembali registration");
  });

  it("uses the required regeneration warning before replacing generated structure", () => {
    expect(formatTab).toContain(
      "Perubahan format akan membuat bracket perlu digenerate ulang. Participant dan pendaftaran tidak akan dihapus.",
    );
  });

  it("provides editable tournament schedule and deadline inputs", () => {
    expect(settings.match(/type="datetime-local"/g)?.length).toBeGreaterThanOrEqual(2);
    expect(settings).toContain("Simpan Metadata & Jadwal");
  });

  it("renders individual bracket rows with participant avatars and semantics", () => {
    expect(board).toContain("entryType");
    expect(board).toContain("avatarUrl");
    expect(board).toContain("aria-label={`Player");
    expect(publicTournament).toContain("entryType={data.tournament.participantMode}");
  });

  it("does not expose the obsolete name-only team regeneration path", () => {
    expect(detail).not.toContain("Regenerate Nama Team");
    expect(detail).not.toContain(
      "Nama team akan digenerate ulang. Susunan member, seed, dan bracket tidak akan berubah.",
    );
  });
});
