import { ConvexError } from "convex/values";
import { COMPETITIVE_CORE_ROLES, cleanText, uniqueWarnings } from "./competitiveSelectionModel";

export function competitiveGenerationRosterKey(
  teams: Array<{
    teamName: string;
    players: Array<{ playerId: string; assignedCompetitiveRole: string }>;
  }>,
): string {
  return JSON.stringify(
    teams.map((team) => [
      team.teamName,
      team.players.map((player) => [String(player.playerId), player.assignedCompetitiveRole]),
    ]),
  );
}

export type CompetitiveApplyRoomPlayer = {
  _id: string;
  roomId?: string | null;
  teamName?: string | null;
  assignedRole?: string | null;
  status?: string | null;
};

export type CompetitiveApplyGeneration = {
  teams: Array<{
    teamName: string;
    players: Array<{
      playerId: string;
      assignedCompetitiveRole?: string | null;
      mainRole?: string | null;
    }>;
  }>;
};

export type CompetitiveApplyPlan = {
  assignments: Array<{ playerId: string; teamName: string; assignedRole: string }>;
  clearPlayerIds: string[];
  clearedPreviousAssignmentCount: number;
  teamCount: number;
  warnings: string[];
};

export function competitiveApplyPlanMatchesCurrent(
  plan: CompetitiveApplyPlan,
  roomPlayers: CompetitiveApplyRoomPlayer[],
): boolean {
  const desired = new Map(
    plan.assignments.map((assignment) => [assignment.playerId, assignment] as const),
  );
  return roomPlayers.every((player) => {
    const assignment = desired.get(String(player._id));
    return (
      cleanText(player.teamName) === (assignment?.teamName ?? "") &&
      cleanText(player.assignedRole) === (assignment?.assignedRole ?? "")
    );
  });
}

function normalizeApplyAssignedRole(input: {
  assignedCompetitiveRole?: string | null;
  mainRole?: string | null;
  playerId: string;
  warnings: string[];
}): string {
  const assigned = cleanText(input.assignedCompetitiveRole);
  if ((COMPETITIVE_CORE_ROLES as readonly string[]).includes(assigned)) return assigned;

  const mainRole = cleanText(input.mainRole);
  if ((COMPETITIVE_CORE_ROLES as readonly string[]).includes(mainRole)) {
    input.warnings.push(`Role Flex ${input.playerId} diterapkan sebagai ${mainRole}.`);
    return mainRole;
  }

  input.warnings.push(`Role Flex ${input.playerId} diterapkan sebagai Roamer.`);
  return "Roamer";
}

export function planApplyCompetitiveTeamsToSplit(input: {
  roomId: string;
  generation: CompetitiveApplyGeneration | null | undefined;
  roomPlayers: CompetitiveApplyRoomPlayer[];
}): CompetitiveApplyPlan {
  if (!input.generation) throw new ConvexError("Belum ada Team Kompetitif aktif.");
  if (!input.generation.teams.length) throw new ConvexError("Team Kompetitif aktif masih kosong.");

  const playerById = new Map(input.roomPlayers.map((player) => [String(player._id), player]));
  const warnings: string[] = [];
  const assignments: CompetitiveApplyPlan["assignments"] = [];
  const seenPlayerIds = new Set<string>();

  for (const team of input.generation.teams) {
    const teamName = cleanText(team.teamName);
    if (!teamName) throw new ConvexError("Nama team kompetitif tidak valid.");
    if (!team.players.length) warnings.push(`${teamName} belum punya player.`);

    for (const generatedPlayer of team.players) {
      const playerId = String(generatedPlayer.playerId);
      if (seenPlayerIds.has(playerId)) {
        throw new ConvexError("Team Kompetitif berisi player duplikat.");
      }
      seenPlayerIds.add(playerId);

      const player = playerById.get(playerId);
      if (!player) throw new ConvexError("Ada player Team Kompetitif yang tidak ditemukan.");
      if (String(player.roomId ?? "") !== input.roomId) {
        throw new ConvexError("Ada player Team Kompetitif dari room lain.");
      }

      assignments.push({
        playerId,
        teamName,
        assignedRole: normalizeApplyAssignedRole({
          assignedCompetitiveRole: generatedPlayer.assignedCompetitiveRole,
          mainRole: generatedPlayer.mainRole,
          playerId,
          warnings,
        }),
      });
    }
  }

  if (!assignments.length) throw new ConvexError("Team Kompetitif aktif belum punya assignment.");

  const sameRoomPlayers = input.roomPlayers.filter(
    (player) => String(player.roomId ?? "") === input.roomId,
  );
  const clearPlayerIds = sameRoomPlayers.map((player) => String(player._id));
  const clearedPreviousAssignmentCount = sameRoomPlayers.filter(
    (player) => cleanText(player.teamName) || cleanText(player.assignedRole),
  ).length;

  return {
    assignments,
    clearPlayerIds,
    clearedPreviousAssignmentCount,
    teamCount: input.generation.teams.length,
    warnings: uniqueWarnings(warnings),
  };
}
