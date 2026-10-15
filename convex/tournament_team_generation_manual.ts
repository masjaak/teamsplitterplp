import { ConvexError } from "convex/values";
import { COMPETITIVE_CORE_ROLES } from "./competitiveSelectionModel";
import type { CompetitiveTeamPlayer, CompetitiveTeamResult } from "./competitiveSelectionModel";

export type TeamGenerationAssignment = { teamIndex: number; playerIds: string[] };

function assignCoreRoles(players: CompetitiveTeamPlayer[]): CompetitiveTeamPlayer[] {
  if (players.length !== COMPETITIVE_CORE_ROLES.length) {
    throw new ConvexError("Setiap team harus berisi tepat lima pemain.");
  }
  const options = COMPETITIVE_CORE_ROLES.map((role) =>
    players
      .filter((player) => player.mainRole === role || player.secondaryRoleSnapshot === role)
      .map((player) => ({
        player,
        fallback: player.mainRole !== role,
      }))
      .sort(
        (a, b) =>
          Number(a.fallback) - Number(b.fallback) ||
          a.player.playerId.localeCompare(b.player.playerId),
      ),
  );
  if (options.some((candidates) => candidates.length === 0)) {
    throw new ConvexError("Team tidak dapat memenuhi lima role dari primary/secondary role.");
  }

  let best: Array<{ player: CompetitiveTeamPlayer; role: string; fallback: boolean }> | undefined;
  let bestFallbackCount = Number.POSITIVE_INFINITY;
  const chosen: Array<{ player: CompetitiveTeamPlayer; role: string; fallback: boolean }> = [];
  const usedPlayerIds = new Set<string>();
  const search = (roleIndex: number, fallbackCount: number) => {
    if (roleIndex === COMPETITIVE_CORE_ROLES.length) {
      if (fallbackCount < bestFallbackCount) {
        bestFallbackCount = fallbackCount;
        best = [...chosen];
      }
      return;
    }
    if (fallbackCount > bestFallbackCount) return;
    const role = COMPETITIVE_CORE_ROLES[roleIndex];
    for (const candidate of options[roleIndex]) {
      const playerId = candidate.player.playerId;
      if (usedPlayerIds.has(playerId)) continue;
      usedPlayerIds.add(playerId);
      chosen.push({ player: candidate.player, role, fallback: candidate.fallback });
      search(roleIndex + 1, fallbackCount + Number(candidate.fallback));
      chosen.pop();
      usedPlayerIds.delete(playerId);
    }
  };
  search(0, 0);
  if (!best || best.length !== players.length) {
    throw new ConvexError("Team tidak memiliki kombinasi role yang valid.");
  }
  return best.map(({ player, role, fallback }) => ({
    ...player,
    assignedCompetitiveRole: role,
    fallbackUsed: fallback,
  }));
}

export function applyManualTeamAssignments(input: {
  generatedTeams: CompetitiveTeamResult[];
  assignments: TeamGenerationAssignment[];
  teamSize: number;
}): { teams: CompetitiveTeamResult[]; averageScore: number; scoreGap: number } {
  const { generatedTeams, assignments, teamSize } = input;
  if (assignments.length !== generatedTeams.length) {
    throw new ConvexError("Jumlah assignment harus sama dengan jumlah team preview.");
  }
  const generatedPlayers = new Map(
    generatedTeams.flatMap((team) =>
      team.players.map((player) => [player.playerId, player] as const),
    ),
  );
  const teamIndices = new Set<number>();
  const assignedPlayerIds = new Set<string>();
  const teams = assignments.map((assignment) => {
    if (
      !Number.isInteger(assignment.teamIndex) ||
      assignment.teamIndex < 1 ||
      assignment.teamIndex > generatedTeams.length ||
      teamIndices.has(assignment.teamIndex)
    ) {
      throw new ConvexError("Nomor team assignment tidak valid atau duplikat.");
    }
    teamIndices.add(assignment.teamIndex);
    if (
      assignment.playerIds.length !== teamSize ||
      new Set(assignment.playerIds).size !== teamSize
    ) {
      throw new ConvexError(`Team ${assignment.teamIndex} harus memiliki ${teamSize} pemain unik.`);
    }
    const players = assignment.playerIds.map((playerId) => {
      const player = generatedPlayers.get(playerId);
      if (!player) throw new ConvexError("Assignment memuat peserta yang tidak ada di preview.");
      if (assignedPlayerIds.has(playerId)) {
        throw new ConvexError("Satu peserta tidak boleh muncul pada lebih dari satu team.");
      }
      assignedPlayerIds.add(playerId);
      return player;
    });
    const base = generatedTeams.find((team) => team.teamIndex === assignment.teamIndex);
    if (!base) throw new ConvexError("Team catalog index tidak valid.");
    const rolePlayers = assignCoreRoles(players);
    return {
      ...base,
      players: rolePlayers,
      roleCoverage: COMPETITIVE_CORE_ROLES.filter((role) =>
        rolePlayers.some((player) => player.assignedCompetitiveRole === role),
      ),
      totalScore: rolePlayers.reduce((sum, player) => sum + player.rankScore, 0),
    };
  });
  if (
    teamIndices.size !== generatedTeams.length ||
    assignedPlayerIds.size !== generatedPlayers.size
  ) {
    throw new ConvexError("Assignment harus menyertakan setiap pemain preview tepat satu kali.");
  }
  const totals = teams.map((team) => team.totalScore);
  const averageScore = totals.length
    ? Math.round(totals.reduce((sum, score) => sum + score, 0) / totals.length)
    : 0;
  const scoreGap = totals.length ? Math.max(...totals) - Math.min(...totals) : 0;
  return {
    teams: teams.map((team) => ({
      ...team,
      averageScore,
      scoreGapFromAverage: team.totalScore - averageScore,
    })),
    averageScore,
    scoreGap,
  };
}
