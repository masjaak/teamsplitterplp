import { ConvexError } from "convex/values";
import { BRANDED_TEAMS, assessTeamCatalog } from "../src/lib/branded-teams";
import type { BrandedTeam } from "../src/lib/branded-teams";
import {
  COMPETITIVE_CORE_ROLES,
  cleanRankStars,
  cleanText,
  getCompetitiveRankScore,
  getFinalCompetitiveRankScore,
  isCompetitiveRoomRole,
  uniqueWarnings,
} from "./competitiveSelectionModel";
import type {
  CompetitiveSelectionPlayer,
  CompetitiveTeamPlayer,
  CompetitiveTeamResult,
  CompetitiveTeamSourcePlayer,
} from "./competitiveSelectionModel";

function sortTeamCandidates(players: CompetitiveTeamSourcePlayer[]): CompetitiveTeamSourcePlayer[] {
  return [...players].sort((a, b) => {
    if (b.rankScore !== a.rankScore) return b.rankScore - a.rankScore;
    if (b.rankStars !== a.rankStars) return b.rankStars - a.rankStars;
    if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
    return a.playerId.localeCompare(b.playerId);
  });
}

function teamTotal(players: CompetitiveTeamPlayer[]): number {
  return players.reduce((sum, player) => sum + player.rankScore, 0);
}

function scoreGapAfterAdding(
  teams: Array<{ players: CompetitiveTeamPlayer[] }>,
  player: CompetitiveTeamPlayer,
  target: { players: CompetitiveTeamPlayer[] },
) {
  const totals = teams.map(
    (team) => teamTotal(team.players) + (team === target ? player.rankScore : 0),
  );
  return Math.max(...totals) - Math.min(...totals);
}

function missingCoreRole(team: { players: CompetitiveTeamPlayer[] }): string | null {
  const roles = new Set(team.players.map((player) => player.assignedCompetitiveRole));
  return COMPETITIVE_CORE_ROLES.find((role) => !roles.has(role)) ?? null;
}

export function generateBalancedCompetitiveTeams(
  players: CompetitiveTeamSourcePlayer[],
  options: {
    teamCount?: number;
    teamSize?: number;
    includeFlex?: boolean;
    includeWaitlist?: boolean;
    catalog?: readonly BrandedTeam[];
  } = {},
): { teams: CompetitiveTeamResult[]; warnings: string[]; averageScore: number; scoreGap: number } {
  if (players.length === 0) throw new ConvexError("Belum ada pemain Selected tersimpan.");
  if (new Set(players.map((player) => player.playerId)).size !== players.length) {
    throw new ConvexError("Peserta tournament tidak boleh memiliki assignment ganda.");
  }
  const baseline = players.some((player) => player.preferredTeammatePlayerIds?.length)
    ? generateBalancedCompetitiveTeams(
        players.map((player) => ({ ...player, preferredTeammatePlayerIds: [] })),
        options,
      )
    : undefined;

  const teamSize = Math.max(1, Math.floor(options.teamSize ?? 5));
  const inferredTeamCount = Math.max(1, Math.floor(players.length / teamSize));
  const requestedTeamCount = Math.floor(options.teamCount ?? inferredTeamCount);
  const teamCount = Math.max(1, Math.min(requestedTeamCount, players.length));
  const includeFlex = options.includeFlex !== false;
  const warnings: string[] = [];

  if (players.length < teamCount * teamSize) {
    warnings.push("Selected players tidak cukup untuk team penuh.");
  }

  const catalog = options.catalog ?? BRANDED_TEAMS;
  const catalogReadiness = assessTeamCatalog(teamCount, catalog);
  if (!catalogReadiness.canAssignCatalog) {
    throw new ConvexError(catalogReadiness.blocker ?? "Team catalog belum cukup.");
  }
  const catalogTeams = catalog.slice(0, teamCount);

  const teams = Array.from({ length: teamCount }, (_, index) => ({
    teamName: catalogTeams[index].name,
    teamIndex: index + 1,
    players: [] as CompetitiveTeamPlayer[],
  }));
  const byRole = new Map<string, CompetitiveTeamSourcePlayer[]>();
  for (const player of players) {
    const role = player.competitiveRole === "Flex" && !includeFlex ? "" : player.competitiveRole;
    if (!role) continue;
    byRole.set(role, [...(byRole.get(role) ?? []), player]);
  }
  const assignedPlayerIds = new Set<string>();
  const preferredTeamMatesByPlayerId = new Map<string, Set<string>>();
  for (const player of players) {
    for (const preferredId of player.preferredTeammatePlayerIds ?? []) {
      if (preferredId === player.playerId) continue;
      preferredTeamMatesByPlayerId.set(
        player.playerId,
        (preferredTeamMatesByPlayerId.get(player.playerId) ?? new Set()).add(preferredId),
      );
      preferredTeamMatesByPlayerId.set(
        preferredId,
        (preferredTeamMatesByPlayerId.get(preferredId) ?? new Set()).add(player.playerId),
      );
    }
  }
  const teamByPlayerId = new Map<string, (typeof teams)[number]>();

  COMPETITIVE_CORE_ROLES.forEach((role, roleIndex) => {
    const group = sortTeamCandidates(byRole.get(role) ?? []);
    if (group.length < teamCount) warnings.push(`${role} kurang.`);
    const order =
      roleIndex % 2 === 0
        ? teams.map((_, index) => index)
        : teams.map((_, index) => index).reverse();
    group.forEach((player, index) => {
      const baseTeam = teams[order[index % teamCount]];
      if (!baseTeam || baseTeam.players.length >= teamSize) return;
      const assignedPlayer: CompetitiveTeamPlayer = {
        playerId: player.playerId,
        name: player.name,
        nickname: player.nickname,
        mainRole: player.mainRole,
        competitiveRole: player.competitiveRole,
        fallbackUsed: player.fallbackUsed,
        mainRoleSnapshot: player.mainRoleSnapshot,
        secondaryRoleSnapshot: player.secondaryRoleSnapshot,
        rank: player.rank,
        rankStars: player.rankStars,
        rankScore: player.rankScore,
        assignedCompetitiveRole: role,
      };
      let team = baseTeam;
      // ponytail: party intent only moves a duplicate role slot when the partial rank gap stays level; global party optimization can wait for evidence it is needed.
      if (baseTeam.players.some((member) => member.assignedCompetitiveRole === role)) {
        const baselineGap = scoreGapAfterAdding(teams, assignedPlayer, baseTeam);
        const preferredTeamIds = preferredTeamMatesByPlayerId.get(player.playerId) ?? new Set();
        const preferredTeams = Array.from(preferredTeamIds)
          .map((preferredId) => teamByPlayerId.get(preferredId))
          .filter((candidate): candidate is (typeof teams)[number] =>
            Boolean(candidate && candidate !== baseTeam && candidate.players.length < teamSize),
          )
          .sort((a, b) => {
            const gap =
              scoreGapAfterAdding(teams, assignedPlayer, a) -
              scoreGapAfterAdding(teams, assignedPlayer, b);
            return gap || a.teamIndex - b.teamIndex;
          });
        const preferredTeam = preferredTeams.find(
          (candidate) => scoreGapAfterAdding(teams, assignedPlayer, candidate) <= baselineGap,
        );
        if (preferredTeam) team = preferredTeam;
      }
      team.players.push(assignedPlayer);
      teamByPlayerId.set(player.playerId, team);
      assignedPlayerIds.add(player.playerId);
    });
  });

  const flexPlayers = includeFlex ? sortTeamCandidates(byRole.get("Flex") ?? []) : [];
  for (const player of flexPlayers) {
    const candidates = teams
      .filter((team) => team.players.length < teamSize)
      .sort((a, b) => {
        const aMissing = missingCoreRole(a) ? 0 : 1;
        const bMissing = missingCoreRole(b) ? 0 : 1;
        if (aMissing !== bMissing) return aMissing - bMissing;
        const aScore = teamTotal(a.players);
        const bScore = teamTotal(b.players);
        if (aScore !== bScore) return aScore - bScore;
        return a.teamIndex - b.teamIndex;
      });
    const team = candidates[0];
    if (!team) break;
    const assignedCompetitiveRole = missingCoreRole(team) ?? "Flex";
    team.players.push({
      playerId: player.playerId,
      name: player.name,
      nickname: player.nickname,
      mainRole: player.mainRole,
      competitiveRole: player.competitiveRole,
      fallbackUsed: player.fallbackUsed,
      mainRoleSnapshot: player.mainRoleSnapshot,
      secondaryRoleSnapshot: player.secondaryRoleSnapshot,
      rank: player.rank,
      rankStars: player.rankStars,
      rankScore: player.rankScore,
      assignedCompetitiveRole,
    });
    assignedPlayerIds.add(player.playerId);
    if (assignedCompetitiveRole !== "Flex") {
      warnings.push("Ada Flex yang dipakai untuk mengisi slot kosong.");
    }
  }

  const unassignedPlayers = sortTeamCandidates(
    players.filter(
      (player) =>
        !assignedPlayerIds.has(player.playerId) &&
        (includeFlex || player.competitiveRole !== "Flex"),
    ),
  );
  for (const player of unassignedPlayers) {
    const team = teams
      .filter((candidate) => candidate.players.length < teamSize)
      .sort((a, b) => {
        const aHasRole = a.players.some(
          (member) => member.assignedCompetitiveRole === player.competitiveRole,
        );
        const bHasRole = b.players.some(
          (member) => member.assignedCompetitiveRole === player.competitiveRole,
        );
        if (aHasRole !== bHasRole) return aHasRole ? 1 : -1;
        if (a.players.length !== b.players.length) return a.players.length - b.players.length;
        const scoreDifference = teamTotal(a.players) - teamTotal(b.players);
        return scoreDifference || a.teamIndex - b.teamIndex;
      })[0];
    if (!team) break;
    team.players.push({
      playerId: player.playerId,
      name: player.name,
      nickname: player.nickname,
      mainRole: player.mainRole,
      competitiveRole: player.competitiveRole,
      fallbackUsed: player.fallbackUsed,
      mainRoleSnapshot: player.mainRoleSnapshot,
      secondaryRoleSnapshot: player.secondaryRoleSnapshot,
      rank: player.rank,
      rankStars: player.rankStars,
      rankScore: player.rankScore,
      assignedCompetitiveRole:
        player.competitiveRole === "Flex"
          ? (missingCoreRole(team) ?? "Flex")
          : player.competitiveRole,
    });
    assignedPlayerIds.add(player.playerId);
  }
  if (assignedPlayerIds.size < players.length) {
    warnings.push(`${players.length - assignedPlayerIds.size} Selected players tidak tertampung.`);
  }

  for (const team of teams) {
    for (const role of COMPETITIVE_CORE_ROLES) {
      if (!team.players.some((player) => player.assignedCompetitiveRole === role)) {
        warnings.push(`${role} kurang.`);
      }
    }
  }

  const totals = teams.map((team) => teamTotal(team.players));
  const averageScore = totals.length
    ? Math.round(totals.reduce((sum, total) => sum + total, 0) / totals.length)
    : 0;
  const scoreGap = totals.length ? Math.max(...totals) - Math.min(...totals) : 0;
  if (scoreGap > 250000) warnings.push("Score gap antar team masih tinggi.");

  const result = {
    teams: teams.map((team) => {
      const totalScore = teamTotal(team.players);
      return {
        teamName: team.teamName,
        teamIndex: team.teamIndex,
        players: team.players,
        totalScore,
        averageScore,
        scoreGapFromAverage: totalScore - averageScore,
        roleCoverage: COMPETITIVE_CORE_ROLES.filter((role) =>
          team.players.some((player) => player.assignedCompetitiveRole === role),
        ),
      };
    }),
    warnings: uniqueWarnings(warnings),
    averageScore,
    scoreGap,
  };
  if (!baseline) return result;

  // ponytail: one deterministic baseline pass bounds party support; reject it if it lowers per-team core-role count, changes team sizes, or widens the rank gap.
  const roleCounts = result.teams.map((team) => team.roleCoverage.length).sort((a, b) => a - b);
  const baselineRoleCounts = baseline.teams
    .map((team) => team.roleCoverage.length)
    .sort((a, b) => a - b);
  const preservesTeamShape = result.teams.every(
    (team, index) => team.players.length === baseline.teams[index]?.players.length,
  );
  const preservesRoleCoverage = roleCounts.every(
    (count, index) => count === baselineRoleCounts[index],
  );
  return preservesTeamShape && preservesRoleCoverage && result.scoreGap <= baseline.scoreGap
    ? result
    : baseline;
}

export function buildCompetitiveTeamInputFromSavedSelection(input: {
  roomId: string;
  savedSelections: Array<{
    playerId: string;
    selectionStatus: string;
    roleUsed?: string | null;
    fallbackUsed?: boolean | null;
    mainRoleSnapshot?: string | null;
    secondaryRoleSnapshot?: string | null;
    rankUsed?: string | null;
    rankStars?: number | null;
    rankScore?: number | null;
    generatedAt?: number | null;
  }>;
  players: Array<
    CompetitiveSelectionPlayer & {
      roomId?: string | null;
      profileId?: string | null;
      preferredTeammateProfileIds?: string[] | null;
    }
  >;
}): {
  players: CompetitiveTeamSourcePlayer[];
  warnings: string[];
  sourceSelectionGeneratedAt?: number;
} {
  const warnings: string[] = [];
  const playerById = new Map(input.players.map((player) => [String(player._id), player]));
  const selected: CompetitiveTeamSourcePlayer[] = [];
  const preferredProfileIdsByPlayerId = new Map<string, string[]>();
  let sourceSelectionGeneratedAt: number | undefined;

  for (const row of input.savedSelections) {
    if (row.selectionStatus !== "Selected") {
      if (row.selectionStatus === "Waitlist") {
        warnings.push("Waitlist tidak dipakai untuk generate team kompetitif.");
      }
      if (row.selectionStatus === "Needs Review") {
        warnings.push("Needs Review tidak dipakai untuk generate team kompetitif.");
      }
      continue;
    }

    if (typeof row.generatedAt === "number") {
      sourceSelectionGeneratedAt =
        sourceSelectionGeneratedAt === undefined
          ? row.generatedAt
          : Math.max(sourceSelectionGeneratedAt, row.generatedAt);
    }

    const player = playerById.get(String(row.playerId));
    if (!player) continue;
    if (String(player.roomId ?? "") !== input.roomId) continue;
    if (player.isValid === false || cleanText(player.status) === "Invalid") continue;

    const mainRole = cleanText(player.mainRole);
    const competitiveRole = cleanText(row.roleUsed) || mainRole;
    if (!isCompetitiveRoomRole(competitiveRole)) continue;
    const rank = cleanText(row.rankUsed) || cleanText(player.rank);
    const rankStars = cleanRankStars(row.rankStars ?? player.rankStars, rank || null);
    const rankScore = getFinalCompetitiveRankScore(getCompetitiveRankScore(rank) ?? 0, rankStars);
    if (getCompetitiveRankScore(rank) === null) {
      warnings.push(`Rank ${rank || "kosong"} memakai skor 0 karena belum memiliki pemetaan.`);
    }

    const playerId = String(player._id);
    const preferredProfileIds = (player.preferredTeammateProfileIds ?? []).map(String);
    if (preferredProfileIds.length)
      preferredProfileIdsByPlayerId.set(playerId, preferredProfileIds);
    selected.push({
      playerId,
      name: cleanText(player.name),
      nickname: cleanText(player.nickname),
      mainRole,
      competitiveRole,
      fallbackUsed: row.fallbackUsed === true,
      mainRoleSnapshot: cleanText(row.mainRoleSnapshot) || mainRole || null,
      secondaryRoleSnapshot:
        cleanText(row.secondaryRoleSnapshot) || cleanText(player.secondaryRole) || null,
      rank,
      rankStars,
      rankScore,
      createdAt: typeof player.createdAt === "number" ? player.createdAt : Number.MAX_SAFE_INTEGER,
    });
  }

  const selectedPlayerIds = new Set(selected.map((player) => player.playerId));
  const playerIdByProfileId = new Map(
    input.players
      .filter((player) => player.profileId && selectedPlayerIds.has(String(player._id)))
      .map((player) => [String(player.profileId), String(player._id)]),
  );
  const players = selected.map((player) => {
    const preferredTeammatePlayerIds = Array.from(
      new Set(
        (preferredProfileIdsByPlayerId.get(player.playerId) ?? [])
          .map((profileId) => playerIdByProfileId.get(profileId))
          .filter((playerId): playerId is string =>
            Boolean(playerId && playerId !== player.playerId),
          ),
      ),
    );
    return preferredTeammatePlayerIds.length ? { ...player, preferredTeammatePlayerIds } : player;
  });

  return {
    players: sortTeamCandidates(players),
    warnings: uniqueWarnings(warnings),
    sourceSelectionGeneratedAt,
  };
}
