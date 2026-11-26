import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ADMIN_NAV_GROUPS } from "./admin-nav";

describe("admin competition architecture", () => {
  it("keeps legacy player roster rendering and dialogs in bounded domain owners", () => {
    const paths = [
      "src/features/admin/players/PlayerRosterSection.tsx",
      "src/features/admin/players/PlayerRosterList.tsx",
      "src/features/admin/players/EditPlayerDialog.tsx",
      "src/features/admin/players/SubstitutePlayerDialog.tsx",
      "src/features/admin/players/DialogField.tsx",
    ];
    for (const path of paths) {
      const source = readFileSync(path, "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
      expect(source, path).not.toContain("@/routes/");
      expect(source, path).not.toMatch(/@\/features\/admin\/(?!players\/|shared\/)/);
    }
    const roster = readFileSync(paths[0], "utf8");
    expect(roster).toContain("PlayerRosterList");
    expect(roster).toContain("EditPlayerDialog");
    expect(roster).toContain("SubstitutePlayerDialog");
  });

  it("admits Tournament Management query owners only after its capability gate", () => {
    for (const [name, content] of [
      ["TournamentListPage", "TournamentListContent"],
      ["RoomManagementPage", "RoomManagementContent"],
      ["TournamentDetailPage", "TournamentDetailContent"],
    ]) {
      const source = readFileSync(`src/features/admin/tournaments/${name}.tsx`, "utf8");
      expect(source, name).toContain('from "@/features/admin/shared/shell/AdminCapabilityGate"');
      const gate = source.indexOf('<AdminCapabilityGate capability="tournament_management">');
      const queryOwner = source.indexOf(`<${content}`, gate);
      expect(gate, `${name} capability gate`).toBeGreaterThanOrEqual(0);
      expect(queryOwner, `${name} query owner`).toBeGreaterThan(gate);
    }
  });

  it("admits bracket domain subscriptions only after its canonical capability gate", () => {
    for (const name of ["admin_.bracket-match", "admin_.bracket.$roomCode"]) {
      const source = readFileSync(`src/routes/${name}.tsx`, "utf8");
      expect(source).toContain('from "@/features/admin/bracket/BracketMatchRoutePage"');
      expect(source).toContain("<BracketMatchRoutePage>");
      expect(source.split("\n").length).toBeLessThanOrEqual(250);
    }
    const page = readFileSync("src/features/admin/bracket/BracketMatchRoutePage.tsx", "utf8");
    expect(page.split("\n").length).toBeLessThanOrEqual(500);
    expect(page).toContain('<AdminCapabilityGate capability="bracket_match">');
    expect(page).toContain("<RouteErrorBoundary>");
    expect(
      ADMIN_NAV_GROUPS.flatMap(({ items }) => items).find(
        ({ href }) => href === "/admin/bracket-match",
      ),
    ).toMatchObject({ capability: "bracket_match" });
  });

  it("keeps shared and bracket-only guards at every proven private registration", () => {
    const registration = (file: string, name: string) => {
      const source = readFileSync(`convex/${file}.ts`, "utf8");
      expect(source).toContain(`export const ${name} =`);
      return source.split(`export const ${name} =`)[1].split("export const ")[0];
    };
    const sharedCapability =
      /await requireAdminAnyCapability\(\s*ctx,\s*(?:args\.)?adminToken,\s*\[\s*"tournament_management",\s*"bracket_match",?\s*\]\s*\)/;
    const tournamentManagementCapability =
      /await requireAdminCapability\(\s*ctx,\s*args\.adminToken,\s*"tournament_management",?\s*\)/;
    const roomManagementCapability =
      /await requireAdminCapability\(\s*ctx,\s*(?:args\.)?adminToken,\s*"tournament_management",?\s*\)/;
    const roomHandlerSources = [
      "roomLifecycleHandlers",
      "roomDeleteHandlers",
      "roomMediaHandlers",
    ].map((owner) => readFileSync(`convex/${owner}.ts`, "utf8"));
    const handlerBody = (source: string, name: string) => {
      const functionStart = source.indexOf(`export async function ${name}`);
      const constStart = source.indexOf(`export const ${name} =`);
      const start = Math.max(functionStart, constStart);
      const end = source.indexOf("\nexport ", start + 1);
      expect(start, name).toBeGreaterThanOrEqual(0);
      return source.slice(start, end > start ? end : undefined);
    };
    const stageManagement = readFileSync("convex/tournament_stage_management_handlers.ts", "utf8");
    for (const name of ["previewStageHandler", "applyStageHandler"]) {
      expect(handlerBody(stageManagement, name), name).toMatch(sharedCapability);
    }
    expect(registration("brackets", "resetBracket"), "brackets.resetBracket").toMatch(
      sharedCapability,
    );

    const adminQueries = readFileSync("convex/tournament_admin_query_handlers.ts", "utf8");
    for (const name of ["listAdminTournamentsHandler", "getAdminTournamentHandler"]) {
      expect(handlerBody(adminQueries, name), name).toMatch(sharedCapability);
    }
    const stageHandlers = readFileSync("convex/tournament_stage_handlers.ts", "utf8");
    for (const name of [
      "publishStageHandler",
      "previewAdvancementHandler",
      "confirmAdvancementHandler",
    ]) {
      expect(handlerBody(stageHandlers, name), name).toMatch(sharedCapability);
    }
    const matchHandlers = readFileSync("convex/tournament_match_handlers.ts", "utf8");
    for (const name of [
      "updateMatchResultHandler",
      "setTournamentMatchScheduleHandler",
      "previewTournamentMatchScheduleHandler",
      "correctMatchResultHandler",
    ]) {
      expect(handlerBody(matchHandlers, name), name).toMatch(sharedCapability);
    }
    const schedules = readFileSync("convex/tournament_schedule_handlers.ts", "utf8");
    expect(schedules).toContain(
      'const CAPABILITIES = ["tournament_management", "bracket_match"] as const',
    );
    for (const name of ["previewScheduleHandler", "applyScheduleHandler"]) {
      expect(handlerBody(schedules, name)).toContain(
        "await requireAdminAnyCapability(ctx, args.adminToken, CAPABILITIES)",
      );
    }
    const lifecycleHandlers = readFileSync("convex/tournament_lifecycle_handlers.ts", "utf8");
    expect(handlerBody(lifecycleHandlers, "startStageHandler")).toMatch(sharedCapability);
    const publicQueries = readFileSync("convex/tournament_public_query_handlers.ts", "utf8");
    expect(handlerBody(publicQueries, "listTournamentBracketsForRoomHandler")).toMatch(
      sharedCapability,
    );
    for (const [file, names] of [
      ["tournament_delete_handlers", ["previewPermanentDeleteHandler"]],
      [
        "tournament_identity_admin_handlers",
        [
          "previewTeamNameRegenerationHandler",
          "regenerateTeamNamesHandler",
          "repairParticipantIdentitiesHandler",
        ],
      ],
      [
        "tournament_room_admin_handlers",
        ["updateSettingsHandler", "repairFutureArchivedRoomHandler"],
      ],
      ["tournament_registration_handlers", ["syncParticipantsHandler"]],
      ["tournament_team_generation_handler", ["generateTeamsHandler"]],
      ["tournament_lifecycle_handlers", ["transitionHandler"]],
      ["tournament_event_handlers", ["createEventHandler"]],
      ["tournament_capacity_handlers", ["applyCapacityChangeHandler"]],
      ["tournament_substitution_handlers", ["applyTournamentSubstitutionHandler"]],
      ["tournament_waitlist_handlers", ["promoteWaitlistEntryHandler"]],
      ["tournament_roster_handlers", ["lockTournamentRosterHandler"]],
      ["tournament_stage_management_handlers", ["updateGroupAssignmentsHandler"]],

      ["tournament_stage_recovery_handlers", ["healthCheckHandler", "repairStageHandler"]],
    ] as const) {
      const source = readFileSync(`convex/${file}.ts`, "utf8");
      for (const name of names) {
        expect(handlerBody(source, name), name).toMatch(tournamentManagementCapability);
      }
    }
    for (const name of [
      "previewByRoom",
      "runSelectionByRoom",
      "getSavedSelectionByRoom",
      "resetSelectionByRoom",
      "overridePlayerSelection",
      "generateBalancedTeamsByRoom",
      "getBalancedTeamsByRoom",
      "getApplyPreviewByRoom",
      "applyBalancedTeamsToSplit",
      "resetBalancedTeamsByRoom",
    ]) {
      expect(registration("competitive_selection", name), name).toMatch(
        tournamentManagementCapability,
      );
    }
    for (const name of [
      "createRoom",
      "updateRoom",
      "openRoom",
      "closeRoom",
      "openRegistration",
      "closeRegistration",
      "archiveRoom",
      "finishRoom",
      "deleteRoom",
      "deleteRoomWithCascade",
      "generateRoomOgUploadUrl",
      "setRoomOgImage",
      "clearRoomOgImage",
      "setRoomWinnerPhoto",
      "clearRoomWinnerPhoto",
    ]) {
      const registeredHandler = registration("rooms", name).match(/handler:\s*(\w+)/)?.[1];
      expect(registeredHandler, `rooms.${name} handler`).toBeTruthy();
      const ownerSource =
        roomHandlerSources.find((source) =>
          source.includes(`export const ${registeredHandler} =`),
        ) ?? "";
      expect(ownerSource, `rooms.${name} handler owner`).not.toBe("");
      expect(
        handlerBody(ownerSource, registeredHandler ?? ""),
        `rooms.${name} capability guard`,
      ).toMatch(roomManagementCapability);
    }
    const playerHandlerOwners = [
      ["playersManualHandlers", ["adminSearchManualRoomPlayerCandidates", "addManualPlayerToRoom"]],
      [
        "playersRosterModerationHandlers",
        [
          "updatePlayer",
          "deletePlayer",
          "promotePlayerToTeam",
          "markPlayerValid",
          "substitutePlayer",
        ],
      ],
      [
        "playersRosterAssignmentHandlers",
        [
          "assignTeamsToPlayers",
          "clearTeamAssignmentsForRoom",
          "assignRoomPlayerToTeamSlot",
          "moveRoomPlayerToReserve",
        ],
      ],
      ["playersRegistrationHandlers", ["removeTeamFromRoom", "renameRegisteredTeam"]],
    ] as const;
    for (const [owner, names] of playerHandlerOwners) {
      const source = readFileSync(`convex/${owner}.ts`, "utf8");
      for (const name of names) {
        expect(registration("players", name), `players.${name}`).toContain(
          `handler: ${name}Handler`,
        );
        expect(handlerBody(source, `${name}Handler`), `players.${name}`).toMatch(
          roomManagementCapability,
        );
      }
    }
    const moveHandler = readFileSync("convex/playersRosterAssignmentHandlers.ts", "utf8");
    expect(registration("players", "movePlayerToTeam")).toContain(
      "handler: movePlayerToTeamHandler",
    );
    expect(handlerBody(moveHandler, "movePlayerToTeamHandler")).toContain(
      "await requireAdmin(ctx, adminToken)",
    );
    for (const [file, names] of [
      [
        "brackets",
        [
          "createBracketFromGeneratedTeams",
          "updateMatchResult",
          "resetMatchResult",
          "setMatchTimesBulk",
          "setMatchTime",
          "setMatchMvp",
          "createTournamentStructure",
          "assignTeamToSlot",
          "autoAssignTeams",
          "startTournament",
        ],
      ],
      ["attendance", ["getRoomAttendance", "adminMarkAttendance", "clearAttendance"]],
      ["tournamentResponses", ["listResponsesForRoom"]],
    ] as const)
      for (const name of names) {
        expect(registration(file, name), `${file}.${name}`).toContain(
          'await requireAdminCapability(ctx, adminToken, "bracket_match")',
        );
      }
    expect(registration("brackets", "swapMatchTeam")).toContain(
      "await requireAdmin(ctx, adminToken)",
    );
    expect(registration("auditLogs", "createAuditLog")).toMatch(sharedCapability);
    expect(registration("auditLogs", "listAuditLogsByRoom")).toMatch(
      /await requireAdminCapability\(ctx, args\.adminToken, "tournament_management"\)/,
    );
  });

  it("composes selected-room Bracket Match from a bounded domain owner", () => {
    const route = readFileSync("src/routes/admin_.bracket.$roomCode.tsx", "utf8");
    expect(route.split("\n").length).toBeLessThanOrEqual(250);
    expect(route).toContain('from "@/features/admin/bracket/BracketRoomShell"');
    expect(route).not.toMatch(
      /\b(?:useQuery|useMemo|rowToRoom|rowToPlayer|deriveSplitResultFromPlayers)\b/,
    );
    const owner = readFileSync("src/features/admin/bracket/BracketRoomShell.tsx", "utf8");
    expect(owner.split("\n").length).toBeLessThanOrEqual(500);
    expect(owner).not.toContain("@/routes/");
    expect(owner).not.toMatch(/@\/features\/admin\/(?!bracket\/|shared\/)/);
  });

  it("preserves the bounded legacy Bracket API facade over plain domain owners", () => {
    const facade = readFileSync("convex/brackets.ts", "utf8");
    expect(facade.split("\n").length).toBeLessThanOrEqual(700);
    for (const name of [
      "legacyBracketPolicy",
      "legacyBracketGraph",
      "legacyBracketLifecycle",
      "legacyBracketMatchOperations",
      "legacyBracketBuilder",
      "legacyBracketQueries",
    ]) {
      const path = `convex/lib/${name}.ts`;
      const source = readFileSync(path, "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
      expect(source, path).not.toMatch(
        /\b(?:query|mutation|action|internalQuery|internalMutation|internalAction)\(\{/,
      );
      expect(source, path).not.toMatch(/from ["']\.\.\/brackets["']/);
      expect(source, path).not.toMatch(/throw\s+new\s+Error\s*\(/);
    }
    expect(readFileSync("convex/lib/legacyBracketGraph.ts", "utf8")).not.toMatch(
      /from ["']\.\/legacyBracket(?:Builder|Lifecycle|MatchOperations)["']/,
    );
  });

  it("keeps canonical Bracket Match composition and board workflows bounded", () => {
    const route = readFileSync("src/routes/admin_.bracket-match.tsx", "utf8");
    expect(route.split("\n").length).toBeLessThanOrEqual(250);
    expect(route).toContain('from "@/features/admin/bracket/BracketMatchSection"');
    for (const [name, limit] of [
      ["BracketMatchSection", 500],
      ["TournamentBracketPanel", 700],
      ["TournamentBracketBoard", 500],
    ] as const) {
      const path = `src/features/admin/bracket/${name}.tsx`;
      const source = readFileSync(path, "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(limit);
      expect(source, path).not.toContain("@/routes/");
      expect(source, path).not.toMatch(/@\/features\/admin\/(?!bracket\/|shared\/)/);
    }
    const board = readFileSync("src/features/admin/bracket/TournamentBracketBoard.tsx", "utf8");
    expect(board).not.toMatch(/\b(?:useState|useEffect|useQuery)\b/);
    expect(board).toContain('mode="admin"');
    expect(board).toContain("canEditMatch={canEditMatch}");
    expect(board).toContain('from "@/components/bracket/BracketBoardView"');
    const publicMemberBoard = readFileSync(
      "src/features/tournament-participation/TournamentMemberBracketSection.tsx",
      "utf8",
    );
    expect(publicMemberBoard).toContain('mode="public"');
  });

  it("aligns the active catalog toggle with Team Management navigation", () => {
    expect(
      ADMIN_NAV_GROUPS.flatMap(({ items }) => items).find(
        ({ href }) => href === "/admin/team-management",
      ),
    ).toMatchObject({ capability: "team_management" });
    const source = readFileSync("convex/teams.ts", "utf8").split(
      "export const setTeamDisabled =",
    )[1];
    expect(source).toContain('requireAdminCapability(ctx, adminToken, "team_management")');
  });

  it("composes Team Management aliases from one bounded domain owner", () => {
    for (const name of ["teams", "team-management"]) {
      const source = readFileSync(`src/routes/admin_.${name}.tsx`, "utf8");
      expect(source.split("\n").length, name).toBeLessThanOrEqual(250);
      expect(source, name).toContain('from "@/features/admin/teams/TeamManagementAdminPage"');
      expect(source, name).toContain("component: TeamManagementAdminPage");
      expect(source, name).not.toMatch(/from ["']\.\/admin_/);
    }
    const page = readFileSync("src/features/admin/teams/TeamManagementAdminPage.tsx", "utf8");
    expect(page.split("\n").length).toBeLessThanOrEqual(500);
    expect(page).toContain('from "./TeamManagementSection"');
    const source = readFileSync("src/features/admin/teams/TeamManagementSection.tsx", "utf8");
    expect(source.split("\n").length).toBeLessThanOrEqual(500);
    expect(source).not.toContain("@/routes/");
    expect(source).not.toMatch(/@\/features\/admin\/(?!teams\/|shared\/)/);
    expect(source).toContain("anyApi.teams.getTeamCatalogSettings");
    expect(source).toContain("toggleTeam={setTeamDisabled}");
    // Supabase runtime owns the same toggle through plp-admin teamCatalogSettings.
    expect(source).toContain('collection: "teamCatalogSettings"');
  });

  it("bounds legacy bracket orchestration and coherent match/format owners", () => {
    const parent = readFileSync("src/features/admin/bracket/BracketAdminSection.tsx", "utf8");
    expect(parent.split("\n").length).toBeLessThanOrEqual(700);
    for (const name of [
      "LegacyRoundRobinEditor",
      "LegacyDoubleElimEditor",
      "LegacyBracketMatchCard",
    ]) {
      expect(parent).toContain('from "./' + name + '"');
      const path = "src/features/admin/bracket/" + name + ".tsx";
      const source = readFileSync(path, "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
      expect(source, path).not.toContain("@/routes/");
      expect(source, path).not.toMatch(/@\/features\/admin\/(?!bracket\/|shared\/)/);
      expect(source, path).not.toContain("./BracketAdminSection");
    }
    for (const name of ["LegacyRoundRobinEditor", "LegacyDoubleElimEditor"]) {
      expect(readFileSync("src/features/admin/bracket/" + name + ".tsx", "utf8")).toContain(
        'from "./LegacyBracketMatchCard"',
      );
    }
  });

  it("keeps Tournament Overview in a bounded, read-only domain module", () => {
    const detail = readFileSync("src/features/admin/tournaments/TournamentDetailPage.tsx", "utf8");
    const overview = readFileSync(
      "src/features/admin/tournaments/tabs/TournamentOverviewTab.tsx",
      "utf8",
    );
    const types = readFileSync("src/features/admin/tournaments/model/types.ts", "utf8");

    expect(detail).toContain('from "./tabs/TournamentOverviewTab"');
    expect(detail).toContain("<TournamentOverviewTab data={data} />");
    expect(detail).not.toMatch(/function OverviewTab\s*\(/);
    expect(overview).toContain("export function TournamentOverviewTab");
    expect(overview.split("\n").length).toBeLessThanOrEqual(200);
    expect(overview).not.toMatch(/\b(?:useQuery|useMutation|useState|useEffect)\b/);
    expect(overview).toContain('from "../model/types"');
    expect(types).toMatch(/export type TournamentData\s*=/);
  });

  it("keeps Tournament Activity and recovery in a bounded tab owner", () => {
    const detail = readFileSync("src/features/admin/tournaments/TournamentDetailPage.tsx", "utf8");
    const activity = readFileSync(
      "src/features/admin/tournaments/tabs/TournamentActivityTab.tsx",
      "utf8",
    );

    expect(detail).toContain('from "./tabs/TournamentActivityTab"');
    expect(detail).toContain("<TournamentActivityTab data={data} adminToken={adminToken} />");
    expect(detail).not.toMatch(/function ActivityTab\s*\(/);
    expect(activity).toContain("export function TournamentActivityTab");
    expect(activity.split("\n").length).toBeLessThanOrEqual(250);
    expect(activity).toContain("TournamentRecoveryPanel");
    expect(activity).toContain("repairTournamentStage");
    expect(activity).toContain('from "../model/types"');
    expect(activity).not.toContain("@/routes/");
    expect(activity).not.toMatch(/@\/features\/admin\/(?!tournaments\/|shared\/)/);
  });

  it("keeps Tournament Settings in a bounded workflow with the shared field owner", () => {
    const detail = readFileSync("src/features/admin/tournaments/TournamentDetailPage.tsx", "utf8");
    const settings = readFileSync(
      "src/features/admin/tournaments/tabs/TournamentSettingsTab.tsx",
      "utf8",
    );
    const field = readFileSync(
      "src/features/admin/tournaments/components/TournamentField.tsx",
      "utf8",
    );

    expect(detail).toContain('from "./tabs/TournamentSettingsTab"');
    expect(detail).toContain("<TournamentSettingsTab data={data} adminToken={adminToken} />");
    expect(detail).not.toMatch(/function SettingsTab\s*\(/);
    expect(settings).toContain("export function TournamentSettingsTab");
    expect(settings.split("\n").length).toBeLessThanOrEqual(350);
    expect(settings).toContain("previewPermanentDelete");
    expect(settings).toContain("deleteTournamentRoom");
    expect(settings).toContain("TournamentField");
    expect(field).toContain("export function TournamentField");
    expect(field.split("\n").length).toBeLessThanOrEqual(100);
    expect(settings).not.toContain("@/routes/");
    expect(settings).not.toMatch(/@\/features\/admin\/(?!tournaments\/|shared\/)/);
  });

  it("owns canonical result entry and scheduling in Bracket Match", () => {
    const detail = readFileSync("src/features/admin/tournaments/TournamentDetailPage.tsx", "utf8");
    const panel = readFileSync("src/features/admin/bracket/TournamentBracketPanel.tsx", "utf8");
    const board = readFileSync("src/features/admin/bracket/TournamentBracketBoard.tsx", "utf8");
    expect(detail).toContain("<BracketMatchHandoff />");
    expect(detail).not.toContain("<TournamentMatchesTab");
    expect(panel).toContain("<TournamentMatchResultEditor");
    expect(panel).toContain("<TournamentSchedulePanel");
    expect(board).toContain("onEditMatch");
    expect(board).toContain("canEditMatch");
    expect(
      readFileSync("src/features/admin/bracket/TournamentMatchResultEditor.tsx", "utf8"),
    ).toContain("Riwayat hasil terakhir");
  });

  it("splits Tournament Participants orchestration, roster list, and team readiness owners", () => {
    const detail = readFileSync("src/features/admin/tournaments/TournamentDetailPage.tsx", "utf8");
    const participants = readFileSync(
      "src/features/admin/tournaments/tabs/TournamentParticipantsTab.tsx",
      "utf8",
    );
    const list = readFileSync(
      "src/features/admin/tournaments/participants/TournamentParticipantList.tsx",
      "utf8",
    );
    const teamReview = readFileSync(
      "src/features/admin/tournaments/participants/TournamentTeamReviewSection.tsx",
      "utf8",
    );

    expect(detail).toContain('from "./tabs/TournamentParticipantsTab"');
    expect(detail).toContain("<TournamentParticipantsTab data={data} />");
    expect(detail).not.toMatch(/function (?:ParticipantsTab|TeamRoster)\s*\(/);
    expect(participants).toContain("export function TournamentParticipantsTab");
    expect(participants).toContain("TournamentParticipantList");
    expect(participants).toContain("TournamentTeamReviewSection");
    expect(participants.split("\n").length).toBeLessThanOrEqual(500);
    expect(list.split("\n").length).toBeLessThanOrEqual(500);
    expect(teamReview.split("\n").length).toBeLessThanOrEqual(250);
    for (const source of [participants, list, teamReview]) {
      expect(source).not.toContain("@/routes/");
      expect(source).not.toMatch(
        /@\/features\/admin\/(?!tournaments\/|shared\/|players(?:$|["']))/,
      );
    }
  });

  it("splits Tournament Format into settings, group, stage, bracket and qualifier workflows", () => {
    const detail = readFileSync("src/features/admin/tournaments/TournamentDetailPage.tsx", "utf8");
    const formatTab = readFileSync(
      "src/features/admin/tournaments/tabs/TournamentFormatTab.tsx",
      "utf8",
    );
    const owners = [
      ["src/features/admin/tournaments/tabs/format/TournamentFormatControls.tsx", 400],
      ["src/features/admin/tournaments/tabs/format/TournamentFormatSummary.tsx", 100],
      ["src/features/admin/tournaments/tabs/format/TournamentGroupReview.tsx", 150],
      ["src/features/admin/tournaments/tabs/format/TournamentStageTimeline.tsx", 200],
      ["src/features/admin/tournaments/tabs/format/TournamentBracketPreview.tsx", 220],
      ["src/features/admin/tournaments/tabs/format/TournamentQualifierReview.tsx", 250],
    ] as const;

    for (const [path, maxLines] of owners) {
      const source = readFileSync(path, "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(maxLines);
      expect(source).not.toContain("@/routes/");
      expect(source).not.toMatch(/@\/features\/admin\/(?!tournaments\/|shared\/)/);
    }
    expect(detail).toContain('from "./tabs/TournamentFormatTab"');
    expect(detail).toContain("<TournamentFormatTab data={data} adminToken={adminToken} />");
    expect(formatTab).toContain("TournamentFormatControls");
    expect(formatTab).toContain("TournamentFormatSummary");
    expect(formatTab).toContain("TournamentGroupReview");
    expect(formatTab).toContain("TournamentStageTimeline");
    expect(formatTab).toContain("TournamentBracketPreview");
    expect(formatTab).toContain("TournamentQualifierReview");
    expect(detail.split("\n").length).toBeLessThanOrEqual(250);
    expect(formatTab.split("\n").length).toBeLessThanOrEqual(500);
  });

  it("keeps tournament lifecycle controls in a bounded header owner", () => {
    const detail = readFileSync("src/features/admin/tournaments/TournamentDetailPage.tsx", "utf8");
    const lifecycle = readFileSync(
      "src/features/admin/tournaments/components/TournamentLifecycleHeader.tsx",
      "utf8",
    );

    expect(detail).toContain('from "./components/TournamentLifecycleHeader"');
    expect(detail).toContain("<TournamentLifecycleHeader data={data} />");
    expect(detail).not.toMatch(/function TournamentHeader\s*\(/);
    expect(lifecycle).toContain("transitionTournament");
    expect(lifecycle).toContain('"close_registration"');
    expect(lifecycle).toContain('"open_registration"');
    expect(lifecycle.split("\n").length).toBeLessThanOrEqual(200);
    expect(lifecycle).not.toContain("@/routes/");
  });
});
