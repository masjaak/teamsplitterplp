import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
const detail = read("src/features/admin/tournaments/TournamentDetailPage.tsx");
const workspaces = read("src/features/admin/tournaments/TournamentWorkspaceNavigation.tsx");
const bracketWorkspace = read("src/features/admin/bracket/TournamentBracketBoard.tsx");
const readiness = read("src/features/admin/tournaments/TournamentReadinessRail.tsx");
const formatTab = read("src/features/admin/tournaments/tabs/TournamentFormatTab.tsx");
const formatControls = read(
  "src/features/admin/tournaments/tabs/format/TournamentFormatControls.tsx",
);
const participants = [
  "src/features/admin/tournaments/tabs/TournamentParticipantsTab.tsx",
  "src/features/admin/tournaments/participants/TournamentParticipantList.tsx",
  "src/features/admin/tournaments/participants/TournamentTeamReviewSection.tsx",
  "src/features/admin/tournaments/participants/TournamentGenerationPreview.tsx",
  "src/features/admin/tournaments/participants/useTournamentRosterActions.ts",
]
  .map(read)
  .join("\n");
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

  it("uses workflow workspaces and shows roster controls only for team events", () => {
    for (const workspace of [
      "Ringkasan",
      "Peserta & waiting list",
      "Format",
      "Lifecycle & riwayat",
      "Bracket Match",
    ]) {
      expect(workspaces).toContain(workspace);
    }
    expect(participants).toContain('participantMode === "team"');
    expect(participants).toContain("Team Setup");
    expect(participants).toContain("overflow-x-auto");
    expect(participants).toContain("Generate Team");
    expect(participants).toContain("Review Team");
    expect(detail).toContain("<TournamentReadinessRail data={data} />");
    expect(detail).toContain("<BracketMatchHandoff />");
    expect(bracketWorkspace).toContain("renderRoundRobinBoard");
    expect(bracketWorkspace).toContain("canEditMatch");
    expect(settings).toContain("Hapus Permanen");
    expect(settings).toContain("previewPermanentDelete");
  });

  it("renders grouped Round Robin hierarchy and connected final-stage settings", () => {
    expect(bracketWorkspace).toContain("const stageStandings =");
    expect(bracketWorkspace).toContain("Group ${match.group}");
    expect(bracketWorkspace).toContain('["Rank", "Participant", "Group"');
    expect(formatControls).toContain("Ukuran Final Stage");
    expect(formatTab).toContain("finalStageSize");
    expect(formatControls).toContain("balancedGroups");
  });

  it("exposes canonical Team Review search, roster expansion, and unassigned state", () => {
    expect(participants).toContain("expandedTeams");
    expect(participants).toContain("Cari team atau member");
    expect(participants).toContain("Belum Masuk Team");
    expect(participants).toContain("roster");
    expect(participants).toContain("aria-expanded={isExpanded}");
    expect(participants).toContain("Complete");
    expect(participants).toContain("Incomplete");
    expect(participants).toContain("Regenerate Team");
    expect(participants).toContain("Assignment player dan team dapat berubah");
    expect(participants).toContain('Role tim: {member.assignedRole ?? "Belum tersedia"}');
    expect(participants).toContain('Main: {member.primaryRole || "—"}');
    expect(participants).toContain("member.rank ||");
  });

  it("does not make persisted team generation require another participant save", () => {
    expect(participants).toContain("selectionEdited");
    expect(participants).toContain("Review Team");
    expect(participants).not.toContain("Regenerate Nama Team");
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
