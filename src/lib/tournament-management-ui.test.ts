import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
const detail = read("src/features/admin/tournaments/TournamentDetailPage.tsx");
const settings = read("src/features/admin/tournaments/tabs/TournamentSettingsTab.tsx");
const matches = read("src/features/admin/tournaments/tabs/TournamentMatchesTab.tsx");
const rooms = read("src/features/admin/tournaments/RoomManagementPage.tsx");

describe("dedicated Tournament Management information architecture", () => {
  it("registers the dedicated navigation item and routes", () => {
    expect(read("src/lib/admin-nav.ts")).toContain('href: "/admin/tournaments"');
    expect(existsSync("src/routes/admin_.tournaments.tsx")).toBe(true);
    expect(existsSync("src/routes/admin_.tournaments.new.tsx")).toBe(true);
    expect(existsSync("src/routes/admin_.tournaments.$tournamentId.tsx")).toBe(true);
  });

  it("keeps tournament tools out of the general dashboard", () => {
    const dashboard = read("src/features/admin/dashboard/DashboardPage.tsx");
    for (const tool of [
      "CompetitiveSelectionPanel",
      "CompetitiveTeamPanel",
      "RegisteredTeamsPanel",
      "SplitResultSection",
      "PlayerRosterSection",
    ]) {
      expect(dashboard).not.toContain(tool);
    }
    expect(dashboard).toContain("Kelola Tournament");
  });

  it("uses progressive tabs and hides team setup for individual mode", () => {
    const detail = read("src/features/admin/tournaments/TournamentDetailPage.tsx");
    for (const tab of [
      "Overview",
      "Participants",
      "Format & Bracket",
      "Matches",
      "Settings",
      "Activity",
    ]) {
      expect(detail).toContain(tab);
    }
    expect(detail).toContain('participantMode === "team"');
    expect(detail).toContain("Team Setup");
    expect(detail).toContain("overflow-x-auto");
    expect(detail).toContain("Generate Team");
    expect(detail).toContain("Review Team");
    expect(detail).not.toContain("Buka Legacy Team Setup");
    expect(matches).toContain("Round {round}");
    expect(settings).toContain("Hapus Permanen");
    expect(settings).toContain("previewPermanentDelete");
  });

  it("renders grouped Round Robin hierarchy and connected final-stage settings", () => {
    expect(matches).toContain("const groupNames = [");
    expect(matches).toContain("function StandingsTable");
    expect(matches).toContain('{group ? `Group ${group}` : "Round Robin"}');
    expect(detail).toContain("Ukuran Final Stage");
    expect(detail).toContain("finalStageSize");
    expect(detail).toContain("balancedGroups");
  });

  it("exposes canonical Team Review search, roster expansion, and unassigned state", () => {
    expect(detail).toContain("expandedTeams");
    expect(detail).toContain("Cari team atau member");
    expect(detail).toContain("Belum Masuk Team");
    expect(detail).toContain("roster");
    expect(detail).toContain("aria-expanded={isExpanded}");
    expect(detail).toContain("Complete");
    expect(detail).toContain("Incomplete");
    expect(detail).toContain("Regenerate Team");
    expect(detail).toContain("Assignment player dan team dapat berubah");
  });

  it("does not make persisted team generation require another participant save", () => {
    expect(detail).toContain("selectionEdited");
    expect(detail).toContain("Review Team");
    expect(detail).not.toContain("Regenerate Nama Team");
  });

  it("reuses the canonical 44px Button contract", () => {
    const button = read("src/components/ui/button.tsx");
    const tournamentPages = [
      read("src/features/admin/tournaments/TournamentListPage.tsx"),
      read("src/features/admin/tournaments/TournamentDetailPage.tsx"),
      settings,
    ].join("\n");
    expect(button).toContain("min-h-11");
    expect(tournamentPages).toContain("<Button");
    expect(tournamentPages).toContain('variant="destructive"');
  });

  it("wraps tournament widget in RouteErrorBoundary for isolation", () => {
    const dashboard = read("src/features/admin/dashboard/DashboardPage.tsx");
    expect(dashboard).toContain("RouteErrorBoundary");
    expect(dashboard).toContain("TournamentWidget");
    expect(dashboard).toContain("TournamentManagementErrorCard");
  });

  it("wraps room-card actions instead of forcing three buttons into one row", () => {
    expect(rooms).toContain('data-ui-role="room-card-actions"');
    expect(rooms).toContain("mt-auto flex flex-wrap items-center gap-2");
  });
});
