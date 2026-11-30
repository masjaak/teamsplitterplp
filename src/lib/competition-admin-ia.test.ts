import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : "");

describe("competition admin IA consolidation", () => {
  const dashboard = read("src/features/admin/dashboard/DashboardPage.tsx");
  const landing = read("src/features/admin/tournaments/TournamentListPage.tsx");
  const listComponents = [
    read("src/features/admin/tournaments/TournamentListComponents.tsx"),
    read("src/features/admin/tournaments/TournamentListModel.ts"),
  ].join("\n");
  const workspaces = read("src/features/admin/tournaments/TournamentWorkspaceNavigation.tsx");
  const createEvent = read("src/features/admin/tournaments/TournamentNewPage.tsx");
  const rooms = read("src/features/admin/tournaments/RoomManagementPage.tsx");
  const lifecycleHeader = read(
    "src/features/admin/tournaments/components/TournamentLifecycleHeader.tsx",
  );
  const legacyRoute = read("src/routes/admin_.tournaments.legacy.tsx");
  const legacyToolsRoute = read("src/routes/admin_.tournaments.legacy-tools.tsx");
  const legacyTools = read("src/features/admin/tournaments/LegacyRoomToolsPage.tsx");
  const roomRoute = read("src/routes/admin_.tournaments.rooms.tsx");
  const roomForm = read("src/features/admin/rooms/components/RoomEditSection.tsx");
  const bracket = [
    "src/routes/admin_.bracket-match.tsx",
    "src/features/admin/bracket/BracketMatchSection.tsx",
    "src/features/admin/bracket/TournamentBracketPanel.tsx",
    "src/features/admin/bracket/TournamentBracketBoard.tsx",
  ]
    .map(read)
    .join("\n");
  const bracketDetail = [
    "src/routes/admin_.bracket.$roomCode.tsx",
    "src/features/admin/bracket/BracketRoomShell.tsx",
  ]
    .map(read)
    .join("\n");
  const team = read("src/features/admin/teams/TeamManagementSection.tsx");
  const nav = read("src/features/admin/shared/shell/AdminSearch.tsx");
  const binding = read("src/lib/tournament-room-binding.ts");
  const routeSmoke = read("scripts/route-smoke-lib.mjs");

  it("creates events with one event wizard and keeps standalone room management available", () => {
    expect(existsSync("src/routes/admin_.tournaments.rooms.tsx")).toBe(true);
    expect(landing).toContain("Daftar event");
    expect(createEvent).toContain("Satu proses membuat room pendaftaran dan tournament canonical");
    expect(landing).not.toContain("Room Pendaftaran");
    expect(nav).toContain('href: "/admin/tournaments/rooms"');
    expect(rooms).toContain("listRoomsWithCounts");
    expect(rooms).toContain("RoomEditSection");
    expect(rooms).toContain("Kelola Room");
    expect(rooms).toContain("Registration Open");
    expect(rooms).toContain("Buka Halaman Pendaftaran");
    expect(rooms).toContain("validPlayerCount");
    expect(rooms).toContain("roomRows.map((roomRow)");
  });

  it("keeps one canonical room form and mutation", () => {
    expect(rooms).not.toContain("updateRoom(");
    expect(legacyRoute).not.toContain("LegacyRoomToolsPage");
    expect(legacyTools).not.toContain("updateRoom(");
    expect(roomForm.match(/await updateRoom\(/g)).toHaveLength(1);
  });

  it("aliases the old URL to the canonical view while preserving labeled legacy tools", () => {
    expect(legacyRoute).toContain("RoomManagementPage");
    expect(legacyRoute).toContain("selectedRoomKey={search.room}");
    expect(legacyRoute).toContain("fromLegacy");
    expect(legacyToolsRoute).toContain("initialRoom={search.room}");
    expect(legacyTools).toContain('to="/admin/tournaments/rooms"');
    expect(roomRoute).toContain('search.legacy === "true"');
    expect(rooms).toContain("URL legacy");
  });

  it("provides the event next action and a separate route to legacy room operations", () => {
    expect(dashboard).toContain("Kelola Room Pendaftaran");
    expect(listComponents).toContain("Lihat riwayat");
    expect(listComponents).toContain("Tinjau roster");
    expect(workspaces).toContain("Bracket Match");
    expect(nav).toContain('href: "/admin/tournaments/rooms"');
    expect(lifecycleHeader).toContain("getNextLifecycleAction");
  });

  it("binds rooms by exact IDs/codes and provides two-way entity links", () => {
    expect(rooms).toContain("findLinkedTournament(tournamentRows, selectedRoom.id)");
    expect(binding).toContain("row.roomId === roomId");
    expect(rooms).toContain('to="/admin/tournaments/$tournamentId"');
    expect(rooms).toContain('to="/room/$roomCode"');
    expect(rooms).not.toMatch(/\.name\s*===\s*selectedRoom\.title/);
  });

  it("keeps Bracket Match and Team Management responsibilities clear", () => {
    expect(bracket).toContain("Tournament Aktif");
    expect(bracket).toContain("Bracket Legacy");
    expect(bracket).toContain("Kelola Tournament");
    expect(bracket).not.toContain("Izinkan Join Bareng Teman / Team");
    expect(bracketDetail).toContain("linkedTournament");
    expect(bracketDetail).toContain("Kelola Tournament");
    expect(team).not.toContain("RoomEditSection");
    expect(team).not.toContain("teamJoinEnabled");
    // The shared shell owns the breadcrumb; catalog content follows the Tim frame.
    expect(team).not.toContain('aria-label="Breadcrumb"');
  });

  it("makes canonical competition entities searchable without exposing a hidden URL", () => {
    expect(nav).toContain("Room Pendaftaran");
    expect(nav).toContain("Legacy Room Tools");
    expect(nav).toContain("tournaments.list");
    expect(nav).toContain('href: "/admin/tournaments/rooms"');
    expect(nav).toContain('href: "/admin/tournaments/legacy-tools"');
  });

  it("keeps competition navigation accessible and mobile-safe", () => {
    // Breadcrumb comes from AdminShell (AdminBreadcrumb); the page must not render a second one.
    expect(landing).toContain("<AdminShell");
    expect(landing).not.toContain('aria-label="Breadcrumb"');
    expect(landing).toContain('aria-label="Cari dan filter event"');
    expect(landing).toContain('aria-label="Event"');
    // V01.1: one record list renders the md+ table and labeled mobile records.
    expect(landing).toContain("<AdminRecordTable");
    expect(workspaces).toContain('aria-label="Navigasi workspace event"');
    expect(rooms).toContain('aria-labelledby="room-list-title"');
    expect(rooms).toContain('role="alert"');
    expect(dashboard).toContain("sm:flex-row");
  });

  it("keeps every competition entry point in the browser route smoke gate", () => {
    for (const route of [
      "/admin/tournaments/rooms",
      "/admin/tournaments/legacy",
      "/admin/tournaments/legacy-tools",
      "/admin/team-management",
      "/admin/teams",
      "/admin/bracket-match",
    ]) {
      expect(routeSmoke).toContain(`"${route}"`);
    }
  });
});
