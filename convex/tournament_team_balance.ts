import { ConvexError } from "convex/values";
import { assessTeamCatalog, type BrandedTeam } from "../src/lib/branded-teams";
import {
  COMPETITIVE_CORE_ROLES,
  cleanRankStars,
  getCompetitiveRankScore,
  getFinalCompetitiveRankScore,
  type CompetitiveTeamPlayer,
  type CompetitiveTeamResult,
  type CompetitiveTeamSourcePlayer,
} from "./competitiveSelectionModel";

export const TOURNAMENT_BALANCE_VERSION = "plp-role-power-v2.1";
type FlowEdge = { to: number; reverse: number; capacity: number; cost: number; roleIndex?: number };

/** Minimum-cost matching fills each role quota while maximizing primary-role use. */
function matchRoleQuotas(players: CompetitiveTeamSourcePlayer[], teamCount: number) {
  const source = 0;
  const roleStart = players.length + 1;
  const sink = roleStart + COMPETITIVE_CORE_ROLES.length;
  const graph: FlowEdge[][] = Array.from({ length: sink + 1 }, () => []);
  const addEdge = (
    from: number,
    to: number,
    capacity: number,
    cost: number,
    roleIndex?: number,
  ) => {
    const forward: FlowEdge = { to, capacity, cost, reverse: graph[to].length, roleIndex };
    const reverse: FlowEdge = { to: from, capacity: 0, cost: -cost, reverse: graph[from].length };
    graph[from].push(forward);
    graph[to].push(reverse);
  };
  players.forEach((player, index) => {
    const node = index + 1;
    addEdge(source, node, 1, 0);
    const main = COMPETITIVE_CORE_ROLES.indexOf(
      player.mainRole as (typeof COMPETITIVE_CORE_ROLES)[number],
    );
    const secondary = COMPETITIVE_CORE_ROLES.indexOf(
      player.secondaryRoleSnapshot as (typeof COMPETITIVE_CORE_ROLES)[number],
    );
    if (main < 0 && secondary < 0)
      throw new ConvexError(
        `Peserta ${player.nickname} tidak memiliki role kompetitif yang didukung.`,
      );
    if (main >= 0) addEdge(node, roleStart + main, 1, 0, main);
    if (secondary >= 0 && secondary !== main) addEdge(node, roleStart + secondary, 1, 1, secondary);
  });
  COMPETITIVE_CORE_ROLES.forEach((_, index) => addEdge(roleStart + index, sink, teamCount, 0));
  let flow = 0;
  while (flow < players.length) {
    const distance = Array(graph.length).fill(Number.POSITIVE_INFINITY) as number[];
    const previousNode = Array(graph.length).fill(-1) as number[];
    const previousEdge = Array(graph.length).fill(-1) as number[];
    const queued = Array(graph.length).fill(false) as boolean[];
    const queue = [source];
    distance[source] = 0;
    queued[source] = true;
    for (let head = 0; head < queue.length; head++) {
      const node = queue[head];
      queued[node] = false;
      graph[node].forEach((edge, index) => {
        if (!edge.capacity || distance[node] + edge.cost >= distance[edge.to]) return;
        distance[edge.to] = distance[node] + edge.cost;
        previousNode[edge.to] = node;
        previousEdge[edge.to] = index;
        if (!queued[edge.to]) {
          queue.push(edge.to);
          queued[edge.to] = true;
        }
      });
    }
    if (!Number.isFinite(distance[sink])) {
      throw new ConvexError(
        "Kuota lima role tidak dapat dipenuhi dari primary/secondary role peserta. Periksa komposisi peserta sebelum membuat team.",
      );
    }
    for (let node = sink; node !== source; node = previousNode[node]) {
      const from = previousNode[node];
      const edge = graph[from][previousEdge[node]];
      edge.capacity--;
      graph[node][edge.reverse].capacity++;
    }
    flow++;
  }
  return players.map((player, index) => {
    const roleEdge = graph[index + 1].find(
      (edge) => edge.roleIndex !== undefined && edge.capacity === 0,
    );
    if (!roleEdge || roleEdge.roleIndex === undefined)
      throw new ConvexError("Role matching tidak lengkap.");
    const role = COMPETITIVE_CORE_ROLES[roleEdge.roleIndex];
    return { ...player, competitiveRole: role, fallbackUsed: role !== player.mainRole };
  });
}

export function generateTournamentV2Teams(
  input: CompetitiveTeamSourcePlayer[],
  catalog: readonly BrandedTeam[],
): { teams: CompetitiveTeamResult[]; warnings: string[]; averageScore: number; scoreGap: number } {
  if (input.length < 10 || input.length % 5 !== 0)
    throw new ConvexError("Kuota harus membentuk team penuh berisi lima pemain.");
  if (new Set(input.map((player) => player.playerId)).size !== input.length)
    throw new ConvexError("Peserta memiliki player ID ganda.");
  const teamCount = input.length / 5;
  const readiness = assessTeamCatalog(teamCount, catalog);
  if (!readiness.canAssignCatalog)
    throw new ConvexError(`Team catalog: ${readiness.blocker ?? "kapasitas tidak didukung"}`);
  const warnings: string[] = [];
  const players = input
    .map((player) => {
      const tier = getCompetitiveRankScore(player.rank);
      if (tier === null)
        warnings.push(
          `Rank ${player.rank || "kosong"} memakai skor 0 karena belum memiliki pemetaan.`,
        );
      const stars = cleanRankStars(player.rankStars, player.rank);
      return {
        ...player,
        rankStars: stars,
        rankScore: getFinalCompetitiveRankScore(tier ?? 0, stars),
      };
    })
    .sort((a, b) => b.rankScore - a.rankScore || a.playerId.localeCompare(b.playerId));
  const assigned = matchRoleQuotas(players, teamCount);
  const teams = catalog.slice(0, teamCount).map((identity, index) => ({
    teamName: identity.name,
    teamIndex: index + 1,
    players: [] as CompetitiveTeamPlayer[],
    totalScore: 0,
    immortals: 0,
    highRanks: 0,
  }));
  const highRank = (rank: string) =>
    ["Mythical Immortal", "Mythical Glory", "Mythical Honor"].includes(rank);
  for (const role of COMPETITIVE_CORE_ROLES) {
    const group = assigned
      .filter((player) => player.competitiveRole === role)
      .sort((a, b) => b.rankScore - a.rankScore || a.playerId.localeCompare(b.playerId));
    for (const player of group) {
      const available = teams.filter(
        (team) => !team.players.some((member) => member.assignedCompetitiveRole === role),
      );
      available.sort(
        (a, b) =>
          (player.rank === "Mythical Immortal" ? a.immortals - b.immortals : 0) ||
          (highRank(player.rank) ? a.highRanks - b.highRanks : 0) ||
          a.totalScore - b.totalScore ||
          a.teamIndex - b.teamIndex,
      );
      const team = available[0];
      if (!team) throw new ConvexError("Quota role assignment melebihi jumlah team.");
      const { createdAt: _createdAt, ...snapshot } = player;
      team.players.push({ ...snapshot, assignedCompetitiveRole: role });
      team.totalScore += player.rankScore;
      team.immortals += Number(player.rank === "Mythical Immortal");
      team.highRanks += Number(highRank(player.rank));
    }
  }
  if (teams.some((team) => team.players.length !== 5))
    throw new ConvexError("Generation menghasilkan team yang tidak penuh.");
  const totals = teams.map((team) => team.totalScore);
  const averageScore = Math.round(totals.reduce((sum, value) => sum + value, 0) / teamCount);
  const scoreGap = Math.max(...totals) - Math.min(...totals);
  if (scoreGap > 250_000)
    warnings.push("Score gap antar team masih tinggi; periksa balance preview sebelum approval.");
  return {
    teams: teams.map((team) => ({
      teamName: team.teamName,
      teamIndex: team.teamIndex,
      players: team.players,
      totalScore: team.totalScore,
      averageScore,
      scoreGapFromAverage: team.totalScore - averageScore,
      roleCoverage: [...COMPETITIVE_CORE_ROLES],
    })),
    warnings: [...new Set(warnings)],
    averageScore,
    scoreGap,
  };
}
