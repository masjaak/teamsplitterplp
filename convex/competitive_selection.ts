import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireAdmin } from "./admin_auth";
import { BRANDED_TEAMS, assessTeamCatalog } from "../src/lib/branded-teams";
import type { BrandedTeam } from "../src/lib/branded-teams";
import { loadActiveTeamCatalog } from "./teams";

export const COMPETITIVE_CORE_ROLES = [
  "Roamer",
  "Jungler",
  "Midlaner",
  "Goldlaner",
  "Explaner",
] as const;
export const COMPETITIVE_ROOM_ROLES = [...COMPETITIVE_CORE_ROLES, "Flex"] as const;

export type CompetitiveSelectionStatus = "Selected" | "Waitlist" | "Needs Review" | "Eliminated";

export type CompetitiveSelectionPlayer = {
  _id: string;
  name: string;
  nickname: string;
  mainRole?: string | null;
  secondaryRole?: string | null;
  rank?: string | null;
  rankStars?: number | null;
  status?: string | null;
  isValid?: boolean | null;
  createdAt?: number | null;
  manualEntrySource?: string | null;
};

export type CompetitiveSelectionPreviewRow = {
  playerId: string;
  name: string;
  nickname: string;
  mainRole: string | null;
  secondaryRole: string | null;
  roleUsed: string | null;
  fallbackUsed: boolean;
  mainRoleSnapshot: string | null;
  secondaryRoleSnapshot: string | null;
  rank: string | null;
  rankStars: number;
  rankScore: number | null;
  selectionStatus: Exclude<CompetitiveSelectionStatus, "Eliminated">;
  selectionReason: string;
  rankPositionInRole: number | null;
  manualEntrySource?: string | null;
};

export type CompetitiveSelectionSavedDisplayRow = Omit<
  CompetitiveSelectionPreviewRow,
  "selectionStatus"
> & {
  selectionStatus: CompetitiveSelectionStatus;
  manualOverride: boolean;
  overrideReason: string | null;
};

export type CompetitiveTeamSourcePlayer = {
  playerId: string;
  name: string;
  nickname: string;
  mainRole: string;
  competitiveRole: string;
  fallbackUsed: boolean;
  mainRoleSnapshot: string | null;
  secondaryRoleSnapshot: string | null;
  rank: string;
  rankStars: number;
  rankScore: number;
  createdAt: number;
};

export type CompetitiveTeamPlayer = Omit<CompetitiveTeamSourcePlayer, "createdAt"> & {
  assignedCompetitiveRole: string;
};

export type CompetitiveTeamResult = {
  teamName: string;
  teamIndex: number;
  players: CompetitiveTeamPlayer[];
  totalScore: number;
  averageScore: number;
  scoreGapFromAverage: number;
  roleCoverage: string[];
};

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

const RANK_SCORE: Record<string, number> = {
  "Mythical Immortal": 100,
  "Mythical Glory": 90,
  "Mythical Honor": 80,
  Mythic: 70,
  Legend: 60,
  Epic: 50,
  Grandmaster: 40,
  Master: 30,
  Elite: 20,
  Warrior: 10,
  "Unranked / Classic Player": 0,
};

function cleanText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isCompetitiveRoomRole(role: string): boolean {
  return (COMPETITIVE_ROOM_ROLES as readonly string[]).includes(role);
}

export function getCompetitiveRankScore(rank: unknown): number | null {
  const cleanRank = cleanText(rank);
  if (!cleanRank) return null;
  return RANK_SCORE[cleanRank] ?? null;
}

function isMythicRank(rank: string | null): boolean {
  return (
    rank === "Mythic" ||
    rank === "Mythical Honor" ||
    rank === "Mythical Glory" ||
    rank === "Mythical Immortal"
  );
}

function cleanRankStars(value: unknown, rank: string | null): number {
  if (!isMythicRank(rank)) return 0;
  return Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 9999 ? Number(value) : 0;
}

function getFinalCompetitiveRankScore(rankScore: number, rankStars: number): number {
  return rankScore * 10000 + rankStars;
}

function uniqueWarnings(warnings: string[]): string[] {
  return [...new Set(warnings)];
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

  COMPETITIVE_CORE_ROLES.forEach((role, roleIndex) => {
    const group = sortTeamCandidates(byRole.get(role) ?? []);
    if (group.length < teamCount) warnings.push(`${role} kurang.`);
    const order =
      roleIndex % 2 === 0
        ? teams.map((_, index) => index)
        : teams.map((_, index) => index).reverse();
    group.forEach((player, index) => {
      const team = teams[order[index % teamCount]];
      if (!team || team.players.length >= teamSize) return;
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
        assignedCompetitiveRole: role,
      });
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

  return {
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
    rankScore?: number | null;
    generatedAt?: number | null;
  }>;
  players: Array<CompetitiveSelectionPlayer & { roomId?: string | null }>;
}): {
  players: CompetitiveTeamSourcePlayer[];
  warnings: string[];
  sourceSelectionGeneratedAt?: number;
} {
  const warnings: string[] = [];
  const playerById = new Map(input.players.map((player) => [String(player._id), player]));
  const selected: CompetitiveTeamSourcePlayer[] = [];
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
    const rank = cleanText(player.rank);
    const rankStars = cleanRankStars(player.rankStars, rank || null);
    const computedBaseScore = getCompetitiveRankScore(rank);
    const rankScore =
      typeof row.rankScore === "number"
        ? row.rankScore
        : computedBaseScore === null
          ? null
          : getFinalCompetitiveRankScore(computedBaseScore, rankStars);
    if (rankScore === null) continue;

    selected.push({
      playerId: String(player._id),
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

  return {
    players: sortTeamCandidates(selected),
    warnings: uniqueWarnings(warnings),
    sourceSelectionGeneratedAt,
  };
}

export function normalizeCompetitiveSelectionStatus(value: unknown): CompetitiveSelectionStatus {
  if (
    value === "Selected" ||
    value === "Waitlist" ||
    value === "Needs Review" ||
    value === "Eliminated"
  ) {
    return value;
  }
  throw new ConvexError("Status seleksi tidak valid.");
}

export function getCompetitiveSelectionPatch(input: {
  selectionStatus: CompetitiveSelectionStatus;
  overrideReason?: string;
  resetOverride?: boolean;
  now: number;
}) {
  return {
    selectionStatus: normalizeCompetitiveSelectionStatus(input.selectionStatus),
    manualOverride: input.resetOverride === true ? false : true,
    overrideReason: input.resetOverride === true ? undefined : cleanText(input.overrideReason),
    updatedAt: input.now,
  };
}

function needsReviewRow(
  player: CompetitiveSelectionPlayer,
  reason: string,
  rankScore: number | null,
): CompetitiveSelectionPreviewRow {
  const mainRole = cleanText(player.mainRole) || null;
  const secondaryRole = cleanText(player.secondaryRole) || null;
  return {
    playerId: String(player._id),
    name: cleanText(player.name),
    nickname: cleanText(player.nickname),
    mainRole,
    secondaryRole,
    roleUsed: null,
    fallbackUsed: false,
    mainRoleSnapshot: mainRole,
    secondaryRoleSnapshot: secondaryRole,
    rank: cleanText(player.rank) || null,
    rankStars: cleanRankStars(player.rankStars, cleanText(player.rank) || null),
    rankScore,
    selectionStatus: "Needs Review",
    selectionReason: reason,
    rankPositionInRole: null,
    manualEntrySource: player.manualEntrySource ?? null,
  };
}

function selectedOrWaitlistReason(
  status: "Selected" | "Waitlist",
  position: number,
  role: string,
  topNPerRole: number,
): string {
  if (status === "Selected") {
    return `Peringkat ${position} ${role}, masuk top ${topNPerRole} berdasarkan rank.`;
  }
  return `Peringkat ${position} ${role}, di luar top ${topNPerRole}.`;
}

type CompetitiveSelectionCandidate = CompetitiveSelectionPlayer & {
  mainRole: string;
  secondaryRoleSnapshot: string | null;
  rank: string;
  rankScore: number;
  finalScore: number;
  rankStars: number;
};

function sortSelectionCandidates(
  candidates: CompetitiveSelectionCandidate[],
): CompetitiveSelectionCandidate[] {
  return [...candidates].sort((a, b) => {
    if (b.finalScore !== a.finalScore) return b.finalScore - a.finalScore;
    if (b.rankStars !== a.rankStars) return b.rankStars - a.rankStars;
    const aCreated = typeof a.createdAt === "number" ? a.createdAt : Number.MAX_SAFE_INTEGER;
    const bCreated = typeof b.createdAt === "number" ? b.createdAt : Number.MAX_SAFE_INTEGER;
    if (aCreated !== bCreated) return aCreated - bCreated;
    return String(a._id).localeCompare(String(b._id));
  });
}

function previewRow(input: {
  player: CompetitiveSelectionCandidate;
  selectionStatus: "Selected" | "Waitlist";
  selectionReason: string;
  rankPositionInRole: number;
  roleUsed: string | null;
  fallbackUsed: boolean;
}): CompetitiveSelectionPreviewRow {
  return {
    playerId: String(input.player._id),
    name: cleanText(input.player.name),
    nickname: cleanText(input.player.nickname),
    mainRole: input.player.mainRole,
    secondaryRole: input.player.secondaryRoleSnapshot,
    roleUsed: input.roleUsed,
    fallbackUsed: input.fallbackUsed,
    mainRoleSnapshot: input.player.mainRole,
    secondaryRoleSnapshot: input.player.secondaryRoleSnapshot,
    rank: input.player.rank,
    rankStars: input.player.rankStars,
    rankScore: input.player.finalScore,
    selectionStatus: input.selectionStatus,
    selectionReason: input.selectionReason,
    rankPositionInRole: input.rankPositionInRole,
    manualEntrySource: input.player.manualEntrySource ?? null,
  };
}

export function previewCompetitiveSelection(
  players: CompetitiveSelectionPlayer[],
  options: { topNPerRole?: number } = {},
): CompetitiveSelectionPreviewRow[] {
  const topNPerRole = Math.max(1, Math.floor(options.topNPerRole ?? 3));
  const needsReview: CompetitiveSelectionPreviewRow[] = [];
  const groups = new Map<string, CompetitiveSelectionCandidate[]>();

  for (const player of players) {
    if (player.isValid === false || cleanText(player.status) === "Invalid") continue;

    const mainRole = cleanText(player.mainRole);
    const secondaryRole = cleanText(player.secondaryRole) || null;
    const rank = cleanText(player.rank);
    const rankScore = getCompetitiveRankScore(rank);

    if (!mainRole) {
      needsReview.push(needsReviewRow(player, "Role utama belum diisi.", rankScore));
      continue;
    }
    if (!isCompetitiveRoomRole(mainRole)) {
      needsReview.push(
        needsReviewRow(player, "Role utama tidak valid untuk seleksi kompetitif.", rankScore),
      );
      continue;
    }
    if (!rank) {
      needsReview.push(needsReviewRow(player, "Rank belum diisi.", null));
      continue;
    }
    if (rankScore === null) {
      needsReview.push(needsReviewRow(player, "Rank tidak valid untuk seleksi kompetitif.", null));
      continue;
    }

    const rankStars = cleanRankStars(player.rankStars, rank);
    const finalScore = getFinalCompetitiveRankScore(rankScore, rankStars);
    const group = groups.get(mainRole) ?? [];
    group.push({
      ...player,
      mainRole,
      secondaryRoleSnapshot: secondaryRole,
      rank,
      rankScore,
      finalScore,
      rankStars,
    });
    groups.set(mainRole, group);
  }

  const preview: CompetitiveSelectionPreviewRow[] = [];
  const mainRoleLosers: Array<{ player: CompetitiveSelectionCandidate; mainPosition: number }> = [];
  const selectedCountByRole = new Map<string, number>();
  const roleOrder = COMPETITIVE_ROOM_ROLES as readonly string[];
  for (const role of roleOrder) {
    const group = sortSelectionCandidates(groups.get(role) ?? []);

    group.forEach((player, index) => {
      const position = index + 1;
      if (position <= topNPerRole) {
        selectedCountByRole.set(role, (selectedCountByRole.get(role) ?? 0) + 1);
        preview.push(
          previewRow({
            player,
            selectionStatus: "Selected",
            selectionReason: selectedOrWaitlistReason("Selected", position, role, topNPerRole),
            rankPositionInRole: position,
            roleUsed: role,
            fallbackUsed: false,
          }),
        );
        return;
      }
      mainRoleLosers.push({ player, mainPosition: position });
    });
  }

  for (const { player, mainPosition } of mainRoleLosers) {
    const secondaryRole = player.secondaryRoleSnapshot;
    if (!secondaryRole) {
      preview.push(
        previewRow({
          player,
          selectionStatus: "Waitlist",
          selectionReason: "Role utama penuh, role cadangan belum diisi.",
          rankPositionInRole: mainPosition,
          roleUsed: null,
          fallbackUsed: false,
        }),
      );
      continue;
    }

    if (!(COMPETITIVE_CORE_ROLES as readonly string[]).includes(secondaryRole)) {
      preview.push(
        previewRow({
          player,
          selectionStatus: "Waitlist",
          selectionReason: "Role utama penuh, role cadangan tidak valid.",
          rankPositionInRole: mainPosition,
          roleUsed: null,
          fallbackUsed: false,
        }),
      );
      continue;
    }

    const secondaryCount = selectedCountByRole.get(secondaryRole) ?? 0;
    if (secondaryCount >= topNPerRole) {
      preview.push(
        previewRow({
          player,
          selectionStatus: "Waitlist",
          selectionReason: "Role utama dan role cadangan penuh.",
          rankPositionInRole: mainPosition,
          roleUsed: null,
          fallbackUsed: false,
        }),
      );
      continue;
    }

    const fallbackPosition = secondaryCount + 1;
    selectedCountByRole.set(secondaryRole, fallbackPosition);
    preview.push(
      previewRow({
        player,
        selectionStatus: "Selected",
        selectionReason: "Role utama penuh, masuk lewat role cadangan.",
        rankPositionInRole: fallbackPosition,
        roleUsed: secondaryRole,
        fallbackUsed: true,
      }),
    );
  }

  needsReview.sort((a, b) => a.playerId.localeCompare(b.playerId));
  return [...preview, ...needsReview];
}

export const previewByRoom = query({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
    topNPerRole: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const room = args.roomId
      ? await ctx.db.get(args.roomId)
      : args.roomCode
        ? await ctx.db
            .query("rooms")
            .withIndex("by_roomCode", (q) => q.eq("roomCode", args.roomCode as string))
            .unique()
        : null;

    if (!room) throw new ConvexError("Room tidak ditemukan.");

    const rows = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();

    return previewCompetitiveSelection(rows, { topNPerRole: args.topNPerRole });
  },
});

async function getRoomByArgs(
  ctx: QueryCtx | MutationCtx,
  args: { roomCode?: string; roomId?: Id<"rooms"> },
) {
  const room = args.roomId
    ? await ctx.db.get(args.roomId)
    : args.roomCode
      ? await ctx.db
          .query("rooms")
          .withIndex("by_roomCode", (q) => q.eq("roomCode", args.roomCode as string))
          .unique()
      : null;
  if (!room) throw new ConvexError("Room tidak ditemukan.");
  return room;
}

function toSavedSelectionRow(row: Doc<"roomCompetitiveSelections">, player: Doc<"players"> | null) {
  return mapSavedSelectionRowForDisplay(row, player);
}

export function getSavedSelectionInsertPayload(input: {
  roomId: Id<"rooms">;
  roomCode: string;
  row: CompetitiveSelectionPreviewRow;
  topNPerRole: number;
  generatedAt: number;
  generatedByAdmin: string;
}) {
  const persistedRoleUsed =
    input.row.selectionStatus === "Selected"
      ? input.row.roleUsed
      : (input.row.roleUsed ?? input.row.mainRole);

  return {
    roomId: input.roomId,
    roomCode: input.roomCode,
    playerId: input.row.playerId as Id<"players">,
    roleUsed: persistedRoleUsed ?? undefined,
    fallbackUsed: input.row.fallbackUsed,
    mainRoleSnapshot: input.row.mainRoleSnapshot ?? input.row.mainRole ?? undefined,
    secondaryRoleSnapshot: input.row.secondaryRoleSnapshot ?? input.row.secondaryRole ?? undefined,
    rankUsed: input.row.rank ?? undefined,
    rankStars: input.row.rankStars,
    rankScore: input.row.rankScore ?? undefined,
    selectionStatus: input.row.selectionStatus,
    selectionReason: input.row.selectionReason,
    rankPositionInRole: input.row.rankPositionInRole ?? undefined,
    topNPerRole: input.topNPerRole,
    generatedAt: input.generatedAt,
    generatedByAdmin: input.generatedByAdmin,
    manualOverride: false,
    overrideReason: undefined,
    updatedAt: input.generatedAt,
  };
}

export function mapSavedSelectionRowForDisplay(
  row: {
    playerId: string;
    roleUsed?: string;
    fallbackUsed?: boolean;
    mainRoleSnapshot?: string;
    secondaryRoleSnapshot?: string;
    rankUsed?: string;
    rankStars?: number;
    rankScore?: number;
    selectionStatus: string;
    selectionReason: string;
    rankPositionInRole?: number;
    manualOverride: boolean;
    overrideReason?: string;
  },
  player: {
    name?: string | null;
    nickname?: string | null;
    mainRole?: string | null;
    secondaryRole?: string | null;
    manualEntrySource?: string | null;
  } | null,
): CompetitiveSelectionSavedDisplayRow {
  const selectionStatus = normalizeCompetitiveSelectionStatus(row.selectionStatus);
  const mainRoleSnapshot =
    cleanText(row.mainRoleSnapshot) ||
    cleanText(row.roleUsed) ||
    cleanText(player?.mainRole) ||
    null;
  const secondaryRoleSnapshot =
    cleanText(row.secondaryRoleSnapshot) || cleanText(player?.secondaryRole) || null;
  const roleUsed =
    selectionStatus === "Selected"
      ? cleanText(row.roleUsed) || mainRoleSnapshot || null
      : cleanText(row.roleUsed) || mainRoleSnapshot || null;

  return {
    playerId: String(row.playerId),
    name: cleanText(player?.name),
    nickname: cleanText(player?.nickname),
    mainRole: mainRoleSnapshot,
    secondaryRole: secondaryRoleSnapshot,
    roleUsed,
    fallbackUsed: row.fallbackUsed === true,
    mainRoleSnapshot,
    secondaryRoleSnapshot,
    rank: row.rankUsed ?? null,
    rankStars: row.rankStars ?? 0,
    rankScore: row.rankScore ?? null,
    selectionStatus,
    selectionReason: cleanText(row.selectionReason),
    rankPositionInRole: row.rankPositionInRole ?? null,
    manualOverride: row.manualOverride === true,
    overrideReason: row.overrideReason ?? null,
    manualEntrySource: player?.manualEntrySource ?? null,
  };
}

export const runSelectionByRoom = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
    topNPerRole: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    const room = await getRoomByArgs(ctx, args);
    const topNPerRole = Math.max(1, Math.floor(args.topNPerRole ?? 3));
    const players = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();
    const preview = previewCompetitiveSelection(players, { topNPerRole });
    const existing = await ctx.db
      .query("roomCompetitiveSelections")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();
    for (const row of existing) await ctx.db.delete(row._id);

    const now = Date.now();
    for (const row of preview) {
      await ctx.db.insert(
        "roomCompetitiveSelections",
        getSavedSelectionInsertPayload({
          roomId: room._id,
          roomCode: room.roomCode,
          row,
          topNPerRole,
          generatedByAdmin: admin.label ?? "Admin",
          generatedAt: now,
        }),
      );
    }
    return { rows: preview.length };
  },
});

export const getSavedSelectionByRoom = query({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const room = await getRoomByArgs(ctx, args);
    const saved = await ctx.db
      .query("roomCompetitiveSelections")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();
    const rows = [];
    for (const row of saved) {
      rows.push(toSavedSelectionRow(row, await ctx.db.get(row.playerId)));
    }
    return rows.sort((a, b) => {
      const role = String(a.mainRole ?? "").localeCompare(String(b.mainRole ?? ""));
      if (role !== 0) return role;
      const aPos = typeof a.rankPositionInRole === "number" ? a.rankPositionInRole : 9999;
      const bPos = typeof b.rankPositionInRole === "number" ? b.rankPositionInRole : 9999;
      if (aPos !== bPos) return aPos - bPos;
      return a.playerId.localeCompare(b.playerId);
    });
  },
});

export const resetSelectionByRoom = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const room = await getRoomByArgs(ctx, args);
    const saved = await ctx.db
      .query("roomCompetitiveSelections")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();
    for (const row of saved) await ctx.db.delete(row._id);
    return { deleted: saved.length };
  },
});

export const overridePlayerSelection = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
    playerId: v.id("players"),
    selectionStatus: v.union(
      v.literal("Selected"),
      v.literal("Waitlist"),
      v.literal("Needs Review"),
      v.literal("Eliminated"),
    ),
    overrideReason: v.optional(v.string()),
    resetOverride: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const room = await getRoomByArgs(ctx, args);
    const saved = await ctx.db
      .query("roomCompetitiveSelections")
      .withIndex("by_roomId_playerId", (q) =>
        q.eq("roomId", room._id).eq("playerId", args.playerId),
      )
      .unique();
    if (!saved) throw new ConvexError("Hasil seleksi player belum tersimpan.");
    await ctx.db.patch(
      saved._id,
      getCompetitiveSelectionPatch({
        selectionStatus: args.selectionStatus,
        overrideReason: args.overrideReason,
        resetOverride: args.resetOverride,
        now: Date.now(),
      }),
    );
    return { id: saved._id };
  },
});

function toSavedCompetitiveTeamGeneration(row: Doc<"roomCompetitiveTeamGenerations">) {
  return {
    generationId: row.generationId,
    roomId: String(row.roomId),
    roomCode: row.roomCode,
    teamCount: row.teamCount,
    teamSize: row.teamSize,
    includeFlex: row.includeFlex,
    includeWaitlist: row.includeWaitlist,
    generatedAt: row.generatedAt,
    generatedByAdmin: row.generatedByAdmin,
    sourceSelectionGeneratedAt: row.sourceSelectionGeneratedAt ?? null,
    teams: row.teams.map((team) => ({
      teamName: team.teamName,
      teamIndex: team.teamIndex,
      totalScore: team.totalScore,
      averageScore: team.averageScore,
      scoreGapFromAverage: team.scoreGapFromAverage,
      roleCoverage: team.roleCoverage,
      players: team.players.map((player) => ({
        playerId: String(player.playerId),
        name: player.name,
        nickname: player.nickname,
        mainRole: player.mainRole,
        rank: player.rank,
        rankStars: player.rankStars,
        rankScore: player.rankScore,
        assignedCompetitiveRole: player.assignedCompetitiveRole,
        competitiveRole: player.competitiveRole ?? player.assignedCompetitiveRole,
        fallbackUsed: player.fallbackUsed === true,
        mainRoleSnapshot: player.mainRoleSnapshot ?? player.mainRole,
        secondaryRoleSnapshot: player.secondaryRoleSnapshot ?? null,
      })),
    })),
    warnings: row.warnings,
    averageScore: row.averageScore,
    scoreGap: row.scoreGap,
    isActive: row.isActive,
  };
}

export const generateBalancedTeamsByRoom = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
    teamCount: v.optional(v.number()),
    teamSize: v.optional(v.number()),
    includeFlex: v.optional(v.boolean()),
    includeWaitlist: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    const room = await getRoomByArgs(ctx, args);
    const savedSelections = await ctx.db
      .query("roomCompetitiveSelections")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();
    const players = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();

    const source = buildCompetitiveTeamInputFromSavedSelection({
      roomId: String(room._id),
      savedSelections: savedSelections.map((row) => ({
        playerId: String(row.playerId),
        selectionStatus: row.selectionStatus,
        roleUsed: row.roleUsed ?? null,
        fallbackUsed: row.fallbackUsed ?? false,
        mainRoleSnapshot: row.mainRoleSnapshot ?? null,
        secondaryRoleSnapshot: row.secondaryRoleSnapshot ?? null,
        rankScore: row.rankScore ?? null,
        generatedAt: row.generatedAt,
      })),
      players: players.map((player) => ({
        _id: String(player._id),
        name: player.name,
        nickname: player.nickname,
        mainRole: player.mainRole,
        secondaryRole: player.secondaryRole,
        rank: player.rank,
        rankStars: player.rankStars,
        status: player.status,
        isValid: player.isValid,
        createdAt: player.createdAt,
        roomId: String(player.roomId ?? ""),
      })),
    });
    const generated = generateBalancedCompetitiveTeams(source.players, {
      teamCount: args.teamCount,
      teamSize: args.teamSize ?? 5,
      includeFlex: args.includeFlex !== false,
      includeWaitlist: args.includeWaitlist === true,
      catalog: await loadActiveTeamCatalog(ctx),
    });
    const warnings = uniqueWarnings([
      ...source.warnings,
      ...generated.warnings,
      ...(args.includeWaitlist === true
        ? ["Waitlist belum dipakai di C3; hanya Selected yang digenerate."]
        : []),
    ]);

    const activeRows = await ctx.db
      .query("roomCompetitiveTeamGenerations")
      .withIndex("by_roomId_active", (q) => q.eq("roomId", room._id).eq("isActive", true))
      .collect();
    const latestActive = activeRows.sort((a, b) => b.generatedAt - a.generatedAt)[0] ?? null;
    const requestedTeamSize = Math.max(1, Math.floor(args.teamSize ?? 5));
    if (
      latestActive &&
      latestActive.teamSize === requestedTeamSize &&
      latestActive.includeFlex === (args.includeFlex !== false) &&
      latestActive.includeWaitlist === (args.includeWaitlist === true) &&
      competitiveGenerationRosterKey(
        latestActive.teams.map((team) => ({
          teamName: team.teamName,
          players: team.players.map((player) => ({
            playerId: String(player.playerId),
            assignedCompetitiveRole: player.assignedCompetitiveRole,
          })),
        })),
      ) === competitiveGenerationRosterKey(generated.teams)
    ) {
      return toSavedCompetitiveTeamGeneration(latestActive);
    }
    const now = Date.now();
    for (const row of activeRows) {
      await ctx.db.patch(row._id, {
        isActive: false,
        resetAt: now,
        resetByAdmin: admin.label ?? "Admin",
      });
    }

    const generationId = `${String(room._id)}:${now}`;
    const id = await ctx.db.insert("roomCompetitiveTeamGenerations", {
      roomId: room._id,
      roomCode: room.roomCode,
      generationId,
      teamCount: generated.teams.length,
      teamSize: requestedTeamSize,
      includeFlex: args.includeFlex !== false,
      includeWaitlist: args.includeWaitlist === true,
      generatedAt: now,
      generatedByAdmin: admin.label ?? "Admin",
      sourceSelectionGeneratedAt: source.sourceSelectionGeneratedAt,
      teams: generated.teams.map((team) => ({
        ...team,
        players: team.players.map((player) => ({
          ...player,
          playerId: player.playerId as Id<"players">,
          mainRoleSnapshot: player.mainRoleSnapshot ?? undefined,
          secondaryRoleSnapshot: player.secondaryRoleSnapshot ?? undefined,
        })),
      })),
      warnings,
      averageScore: generated.averageScore,
      scoreGap: generated.scoreGap,
      isActive: true,
    });

    await ctx.db.insert("auditLogs", {
      roomId: room._id,
      actorLabel: admin.label ?? "Admin",
      action: "competitive_team_generation_reconciled",
      targetType: "roomCompetitiveTeamGeneration",
      targetId: String(id),
      targetLabel: room.roomCode,
      before: JSON.stringify({
        generationId: latestActive?.generationId ?? null,
        teamCount: latestActive?.teams.length ?? 0,
        assignedPlayerCount:
          latestActive?.teams.reduce((sum, team) => sum + team.players.length, 0) ?? 0,
      }),
      after: JSON.stringify({
        generationId,
        teamCount: generated.teams.length,
        assignedPlayerCount: generated.teams.reduce((sum, team) => sum + team.players.length, 0),
      }),
      createdAt: now,
    });

    const row = await ctx.db.get(id);
    if (!row) throw new ConvexError("Gagal menyimpan team kompetitif.");
    return toSavedCompetitiveTeamGeneration(row);
  },
});

export const getBalancedTeamsByRoom = query({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const room = await getRoomByArgs(ctx, args);
    const activeRows = await ctx.db
      .query("roomCompetitiveTeamGenerations")
      .withIndex("by_roomId_active", (q) => q.eq("roomId", room._id).eq("isActive", true))
      .collect();
    const latest = activeRows.sort((a, b) => b.generatedAt - a.generatedAt)[0] ?? null;
    return latest ? toSavedCompetitiveTeamGeneration(latest) : null;
  },
});

export const getApplyPreviewByRoom = query({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const room = await getRoomByArgs(ctx, args);
    const activeRows = await ctx.db
      .query("roomCompetitiveTeamGenerations")
      .withIndex("by_roomId_active", (q) => q.eq("roomId", room._id).eq("isActive", true))
      .collect();
    const latest = activeRows.sort((a, b) => b.generatedAt - a.generatedAt)[0] ?? null;
    const players = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();
    const existingAssignments = players.filter(
      (player) => cleanText(player.teamName) || cleanText(player.assignedRole),
    ).length;

    if (!latest) {
      return {
        hasActiveGeneration: false,
        existingAssignments,
        appliedPlayerCount: 0,
        teamCount: 0,
        warnings: [] as string[],
      };
    }

    const plan = planApplyCompetitiveTeamsToSplit({
      roomId: String(room._id),
      generation: {
        teams: latest.teams.map((team) => ({
          teamName: team.teamName,
          players: team.players.map((player) => ({
            playerId: String(player.playerId),
            assignedCompetitiveRole: player.assignedCompetitiveRole,
            mainRole: player.mainRole,
          })),
        })),
      },
      roomPlayers: players.map((player) => ({
        _id: String(player._id),
        roomId: String(player.roomId ?? ""),
        teamName: player.teamName,
        assignedRole: player.assignedRole,
        status: player.status,
      })),
    });

    return {
      hasActiveGeneration: true,
      existingAssignments,
      appliedPlayerCount: plan.assignments.length,
      teamCount: plan.teamCount,
      warnings: plan.warnings,
    };
  },
});

export const applyBalancedTeamsToSplit = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
    confirmReplaceExisting: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    const room = await getRoomByArgs(ctx, args);
    const activeRows = await ctx.db
      .query("roomCompetitiveTeamGenerations")
      .withIndex("by_roomId_active", (q) => q.eq("roomId", room._id).eq("isActive", true))
      .collect();
    const latest = activeRows.sort((a, b) => b.generatedAt - a.generatedAt)[0] ?? null;
    const players = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();
    const plan = planApplyCompetitiveTeamsToSplit({
      roomId: String(room._id),
      generation: latest
        ? {
            teams: latest.teams.map((team) => ({
              teamName: team.teamName,
              players: team.players.map((player) => ({
                playerId: String(player.playerId),
                assignedCompetitiveRole: player.assignedCompetitiveRole,
                mainRole: player.mainRole,
              })),
            })),
          }
        : null,
      roomPlayers: players.map((player) => ({
        _id: String(player._id),
        roomId: String(player.roomId ?? ""),
        teamName: player.teamName,
        assignedRole: player.assignedRole,
        status: player.status,
      })),
    });

    if (competitiveApplyPlanMatchesCurrent(plan, players)) {
      return {
        appliedPlayerCount: plan.assignments.length,
        clearedPreviousAssignmentCount: 0,
        teamCount: plan.teamCount,
        warnings: plan.warnings,
        changed: false,
      };
    }

    if (plan.clearedPreviousAssignmentCount > 0 && args.confirmReplaceExisting !== true) {
      throw new ConvexError("Konfirmasi diperlukan untuk mengganti Hasil Split Team utama.");
    }

    const now = Date.now();
    for (const playerId of plan.clearPlayerIds) {
      await ctx.db.patch(playerId as Id<"players">, {
        teamName: undefined,
        assignedRole: undefined,
      });
    }
    for (const assignment of plan.assignments) {
      await ctx.db.patch(assignment.playerId as Id<"players">, {
        teamName: assignment.teamName,
        assignedRole: assignment.assignedRole,
      });
    }

    await ctx.db.insert("auditLogs", {
      roomId: room._id,
      actorLabel: admin.label ?? "Admin",
      action: "competitive_team_generation_applied",
      targetType: "roomCompetitiveTeamGeneration",
      targetId: latest?.generationId,
      targetLabel: room.roomCode,
      before: JSON.stringify({ assignedPlayerCount: plan.clearedPreviousAssignmentCount }),
      after: JSON.stringify({
        assignedPlayerCount: plan.assignments.length,
        teamCount: plan.teamCount,
      }),
      createdAt: now,
    });

    return {
      appliedPlayerCount: plan.assignments.length,
      clearedPreviousAssignmentCount: plan.clearedPreviousAssignmentCount,
      teamCount: plan.teamCount,
      warnings: plan.warnings,
      appliedAt: now,
      changed: true,
    };
  },
});

export const resetBalancedTeamsByRoom = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    const room = await getRoomByArgs(ctx, args);
    const activeRows = await ctx.db
      .query("roomCompetitiveTeamGenerations")
      .withIndex("by_roomId_active", (q) => q.eq("roomId", room._id).eq("isActive", true))
      .collect();
    const now = Date.now();
    for (const row of activeRows) {
      await ctx.db.patch(row._id, {
        isActive: false,
        resetAt: now,
        resetByAdmin: admin.label ?? "Admin",
      });
    }
    return { reset: activeRows.length };
  },
});
