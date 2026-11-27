import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const roomSource = readFileSync(
  new URL("../features/tournament-participation/TournamentParticipationCard.tsx", import.meta.url),
  "utf8",
);
const roomSectionSource = [
  "../features/admin/rooms/RoomSection.tsx",
  "../features/admin/rooms/components/RoomCreateForm.tsx",
  "../features/admin/rooms/components/RoomEditSection.tsx",
  "../features/admin/rooms/components/RoomFormFields.tsx",
]
  .map((path) => readFileSync(new URL(path, import.meta.url), "utf8"))
  .join("\n");
const roomLibSource = readFileSync(new URL("./rooms.ts", import.meta.url), "utf8");

describe("Member registration card — per-room team-join toggle", () => {
  it("only shows Bareng Temen for team mode when the server reports team join enabled", () => {
    expect(roomSource).toMatch(
      /const teamJoinAllowed =[\s\S]*?participationView\.tournamentMode === "team"[\s\S]*?participationView\.teamJoinEnabled === true;/,
    );
    expect(roomSource).toContain("{teamJoinAllowed && (");
    expect(roomSource).toContain('"Bareng Temen"');
  });

  it("renders solo-only copy and a gap-free layout when team join is OFF", () => {
    expect(roomSource).toContain('"Turnamen ini hanya membuka pendaftaran solo."');
    expect(roomSource).toContain(
      'teamJoinAllowed ? "plp-m-reg-actions plp-m-reg-actions--pair" : "plp-m-reg-actions"',
    );
  });

  it("fails closed (solo only) when the effective setting is missing or errored", () => {
    expect(roomSource).toContain("participationView.teamJoinEnabled === true");
  });

  it("does not flash the team option while the participation query is loading", () => {
    // The whole card returns a loading skeleton before the buttons render.
    expect(roomSource).toContain("Memuat status turney...");
    const loadingReturn = roomSource.indexOf("participationView === undefined");
    const teamButton = roomSource.indexOf('"Bareng Temen"');
    expect(loadingReturn).toBeGreaterThan(-1);
    expect(teamButton).toBeGreaterThan(loadingReturn);
  });

  it("recovers the draft to solo when a stale party submit hits TEAM_JOIN_DISABLED", () => {
    expect(roomSource).toMatch(/"TEAM_JOIN_DISABLED",\s*"TOURNAMENT_PARTY_NOT_ALLOWED"/);
    expect(roomSource).toContain("setPartyOpen(false)");
    expect(roomSource).toContain("setSelected([])");
  });
});

describe("Tournament Management — per-room team-join toggle", () => {
  it("adds the toggle to the create-room form, defaulting to ON", () => {
    expect(roomSectionSource).toContain("function TeamJoinToggleField({");
    expect(roomSectionSource).toContain("teamJoinEnabled: true");
    expect(roomSectionSource).toContain("teamJoinEnabled: form.teamJoinEnabled");
    expect(roomSectionSource).toContain("Izinkan Join Bareng Teman / Team");
  });

  it("keeps the helper text for both toggle states", () => {
    expect(roomSectionSource).toContain(
      "Member dapat memilih Ikut Solo atau Bareng Teman saat mendaftar.",
    );
    expect(roomSectionSource).toContain("Member hanya dapat mendaftar melalui Ikut Solo.");
  });

  it("shows a confirmation when turning team join OFF on a room with existing teams", () => {
    expect(roomSectionSource).toContain("teamRegistrationCount > 0");
    expect(roomSectionSource).toContain("Matikan Join Team");
    expect(roomSectionSource).toContain("tidak akan menghapus team yang sudah terdaftar");
  });

  it("reverts the toggle to the server value when saving fails", () => {
    expect(roomSectionSource).toContain("setTeamJoinEnabled(effectiveTeamJoinEnabled(room))");
  });

  it("shows the Solo + Team / Solo Only status on room rows and the selected card", () => {
    expect(roomSectionSource).toContain("joinModeStatusLabel(r)");
    expect(roomSectionSource).toContain("joinModeStatusLabel(selectedRoom)");
  });
});

describe("Room helpers — team-join policy mirror", () => {
  it("exposes the effective resolver and status label", () => {
    expect(roomLibSource).toContain("export function effectiveTeamJoinEnabled(room:");
    expect(roomLibSource).toContain('"Solo + Team" | "Solo Only"');
  });
});

describe("Room creation preview URL", () => {
  it("uses a same-origin relative path during server rendering", () => {
    expect(roomSectionSource).toMatch(/:\s*"\/room\/"/);
    expect(roomSectionSource).not.toContain("teamsplitterplp.vercel.app");
  });
});
