import { buildDoubleEliminationStructure } from "./double_elim_builder";
import { buildRoundRobinStructure } from "./round_robin_builder";
import { distributeTeamsIntoGroups, resolveBalancedGroupSizes } from "./round_robin_grouped";
import { buildSingleEliminationStructure } from "./single_elim_builder";
import { isPow2, nextPow2, seedPositions } from "./seed_positions";
import { groupLabel } from "./tournament_management_plan";
import type {
  AdvancementMode,
  FormatPreset,
  RoundRobinStanding,
  StageConfig,
  StagePreview,
  StagePreviewMatch,
  StageType,
  SeedingMethod,
  TournamentParticipantInput,
  TournamentStagePlan,
} from "./tournament_management_types";

function sortedParticipants(
  participants: TournamentParticipantInput[],
): TournamentParticipantInput[] {
  return [...participants].sort(
    (a, b) =>
      (a.seed ?? Number.MAX_SAFE_INTEGER) - (b.seed ?? Number.MAX_SAFE_INTEGER) ||
      a.displayName.localeCompare(b.displayName) ||
      a.id.localeCompare(b.id),
  );
}

function distributeGroups(participants: TournamentParticipantInput[], groupCount: number) {
  const groups = Array.from({ length: groupCount }, (_, index) => ({
    name: groupLabel(index),
    participantIds: [] as string[],
  }));
  const capacities = groups.map(
    (_, index) =>
      Math.floor(participants.length / groupCount) +
      (index < participants.length % groupCount ? 1 : 0),
  );
  const path =
    groupCount === 1
      ? [0]
      : [
          ...Array.from({ length: groupCount }, (_, index) => index),
          ...Array.from({ length: groupCount }, (_, index) => groupCount - index - 1),
        ];
  let index = 0;
  for (const participant of sortedParticipants(participants)) {
    while (capacities[path[index]] === 0) index = (index + 1) % path.length;
    const groupIndex = path[index];
    groups[groupIndex].participantIds.push(participant.id);
    capacities[groupIndex]--;
    index = (index + 1) % path.length;
  }
  return groups;
}

function persistedGroups(
  participants: TournamentParticipantInput[],
  groupCount: number,
): Array<{ name: string; participantIds: string[] }> | undefined {
  const groups = Array.from({ length: groupCount }, (_, index) => ({
    name: groupLabel(index),
    participantIds: [] as string[],
  }));
  const groupByName = new Map(groups.map((group) => [group.name, group]));
  if (
    participants.some((participant) => !participant.group || !groupByName.has(participant.group))
  ) {
    return undefined;
  }
  for (const participant of sortedParticipants(participants)) {
    groupByName.get(participant.group!)!.participantIds.push(participant.id);
  }
  if (groups.some((group) => group.participantIds.length < 2)) return undefined;
  return groups;
}

function resolveGroups(participants: TournamentParticipantInput[], groupCount: number) {
  return persistedGroups(participants, groupCount) ?? distributeGroups(participants, groupCount);
}

export function buildStagePreview(
  stagePlan: TournamentStagePlan,
  participants: TournamentParticipantInput[],
): StagePreview {
  if (participants.length < 2) throw new Error("Minimal 2 participant terpilih.");
  const ordered = sortedParticipants(participants);
  if (stagePlan.type === "round_robin") {
    if (stagePlan.config.balanced) {
      const maxPerGroup = stagePlan.config.maxTeamsPerGroup ?? 8;
      const groupCount = resolveBalancedGroupSizes(ordered.length, maxPerGroup).length;
      const groups =
        persistedGroups(ordered, groupCount) ??
        distributeTeamsIntoGroups(
          ordered.map((participant) => participant.id),
          maxPerGroup,
        ).map((participantIds, index) => ({ name: groupLabel(index), participantIds }));
      const matches: StagePreviewMatch[] = [];
      let matchNumber = 1;
      for (const group of groups) {
        for (const match of buildRoundRobinStructure(group.participantIds).matches) {
          matches.push({
            key: `g${group.name}-m${match.matchNumber}`,
            group: group.name,
            section: "round_robin",
            round: match.round,
            matchNumber: matchNumber++,
            participantAId: match.teamA,
            participantBId: match.teamB,
            status: "scheduled",
          });
        }
      }
      const minGroupSize = Math.min(...groups.map((group) => group.participantIds.length));
      return {
        matches,
        participantCount: ordered.length,
        requiredMinimum: minGroupSize >= 2 ? ordered.length : minGroupSize * 2,
        byeCount: 0,
        groups,
      };
    }
    const groups = resolveGroups(ordered, stagePlan.config.groupCount);
    const matches: StagePreviewMatch[] = [];
    let matchNumber = 1;
    for (const group of groups) {
      const structure = buildRoundRobinStructure(group.participantIds);
      for (const match of structure.matches) {
        matches.push({
          key: `g${group.name}-m${match.matchNumber}`,
          group: group.name,
          section: "round_robin",
          round: match.round,
          matchNumber: matchNumber++,
          participantAId: match.teamA,
          participantBId: match.teamB,
          status: "scheduled",
        });
      }
    }
    return {
      matches,
      participantCount: ordered.length,
      requiredMinimum: stagePlan.config.groupCount * 2,
      byeCount: 0,
      groups,
    };
  }

  if (stagePlan.type === "single_elimination") {
    const ids = ordered.map((participant) => participant.id);
    // The builder pairs neighbours; qualifier seeds must meet 1vN, 2v(N-1) (A1-B2, B1-A2 crossover).
    const seated =
      stagePlan.source === "previous_stage" && isPow2(ids.length)
        ? seedPositions(ids.length).map((seed) => ids[seed - 1])
        : ids;
    const structure = buildSingleEliminationStructure(seated);
    const keyByNumber = new Map(
      structure.matches.map((match) => [match.matchNumber, `se-m${match.matchNumber}`]),
    );
    const matches: StagePreviewMatch[] = structure.matches.map((match) => ({
      key: keyByNumber.get(match.matchNumber)!,
      round: match.round,
      matchNumber: match.matchNumber,
      participantAId: match.teamA,
      participantBId: match.teamB,
      status: "scheduled",
      nextMatchKey:
        match.nextMatchNumber === undefined ? undefined : keyByNumber.get(match.nextMatchNumber),
      nextSlot: match.nextSlot,
    }));
    if (stagePlan.config.thirdPlace && structure.totalRounds >= 2) {
      const key = "se-third-place";
      const semifinals = matches.filter((match) => match.round === structure.totalRounds - 1);
      semifinals.forEach((match, index) => {
        match.loserNextMatchKey = key;
        match.loserNextSlot = index === 0 ? "A" : "B";
      });
      matches.push({
        key,
        section: "third_place",
        round: structure.totalRounds,
        matchNumber: Math.max(...matches.map((match) => match.matchNumber)) + 1,
        status: "scheduled",
      });
    }
    return {
      matches,
      participantCount: ordered.length,
      requiredMinimum: 2,
      bracketSize: nextPow2(ordered.length),
      byeCount: nextPow2(ordered.length) - ordered.length,
      groups: [],
    };
  }

  if (ordered.length < 4) throw new Error("Double elimination membutuhkan minimal 4 participant.");
  const bracketSize = nextPow2(ordered.length);
  const positions = seedPositions(bracketSize);
  const seats = positions.map((seed) =>
    seed <= ordered.length ? ordered[seed - 1].id : `__bye_${seed}__`,
  );
  const structure = buildDoubleEliminationStructure(
    seats,
    stagePlan.config.grandFinalReset === true,
  );
  const keyByNumber = new Map(
    structure.matches.map((match) => [
      match.matchNumber,
      match.isGrandFinalReset ? "de-gf-reset" : `de-m${match.matchNumber}`,
    ]),
  );
  const participantId = (value: string | undefined) =>
    value?.startsWith("__bye_") ? undefined : value;
  return {
    matches: structure.matches.map((match) => {
      const participantAId = participantId(match.teamA);
      const participantBId = participantId(match.teamB);
      const openingBye =
        match.section === "winner" &&
        match.round === 1 &&
        Boolean(participantAId) !== Boolean(participantBId);
      return {
        key: keyByNumber.get(match.matchNumber)!,
        section: match.section,
        isGrandFinalReset: match.isGrandFinalReset,
        round: match.round,
        matchNumber: match.matchNumber,
        participantAId,
        participantBId,
        status: match.isGrandFinalReset ? "conditional" : openingBye ? "bye" : "scheduled",
        winnerParticipantId: openingBye ? (participantAId ?? participantBId) : undefined,
        nextMatchKey:
          match.nextMatchNumber === undefined ? undefined : keyByNumber.get(match.nextMatchNumber),
        nextSlot: match.nextSlot,
        loserNextMatchKey:
          match.loserNextMatchNumber === undefined
            ? undefined
            : keyByNumber.get(match.loserNextMatchNumber),
        loserNextSlot: match.loserNextSlot,
      };
    }),
    participantCount: ordered.length,
    requiredMinimum: 4,
    bracketSize,
    byeCount: bracketSize - ordered.length,
    groups: [],
  };
}

export function orderQualifierIds(
  qualifierIds: string[],
  standings: Array<{ participantId: string; group?: string; rank: number }>,
  method: Exclude<SeedingMethod, "manual">,
): string[] {
  const qualifiers = new Set(qualifierIds);
  const byRank = new Map<number, Array<{ participantId: string; group?: string }>>();
  for (const row of standings) {
    if (!qualifiers.has(row.participantId)) continue;
    const group = byRank.get(row.rank) ?? [];
    group.push(row);
    byRank.set(row.rank, group);
  }
  const ordered = [...byRank.entries()]
    .sort(([rankA], [rankB]) => rankA - rankB)
    .flatMap(([rank, rows]) => {
      const sorted = rows.sort(
        (a, b) =>
          (a.group ?? "").localeCompare(b.group ?? "") ||
          a.participantId.localeCompare(b.participantId),
      );
      return method === "snake" && rank % 2 === 0 ? sorted.reverse() : sorted;
    })
    .map((row) => row.participantId);
  return ordered.length === qualifierIds.length ? ordered : qualifierIds;
}

export function rankRoundRobin(input: {
  participants: TournamentParticipantInput[];
  matches: Array<{
    participantAId: string;
    participantBId: string;
    scoreA: number;
    scoreB: number;
  }>;
  pointsWin: number;
  pointsLoss: number;
  topN: number;
}): {
  standings: RoundRobinStanding[];
  qualifierIds: string[];
  unresolvedParticipantIds: string[];
  canAdvance: boolean;
} {
  const rows = new Map<string, Omit<RoundRobinStanding, "rank">>();
  for (const participant of sortedParticipants(input.participants)) {
    rows.set(participant.id, {
      participantId: participant.id,
      played: 0,
      wins: 0,
      losses: 0,
      points: 0,
      gameWins: 0,
      gameLosses: 0,
      scoreDiff: 0,
    });
  }
  const headToHead = new Map<string, string>();
  for (const match of input.matches) {
    const a = rows.get(match.participantAId);
    const b = rows.get(match.participantBId);
    if (!a || !b || match.scoreA === match.scoreB) continue;
    a.played++;
    b.played++;
    a.gameWins += match.scoreA;
    a.gameLosses += match.scoreB;
    b.gameWins += match.scoreB;
    b.gameLosses += match.scoreA;
    a.scoreDiff += match.scoreA - match.scoreB;
    b.scoreDiff += match.scoreB - match.scoreA;
    const winner = match.scoreA > match.scoreB ? a : b;
    const loser = winner === a ? b : a;
    winner.wins++;
    winner.points += input.pointsWin;
    loser.losses++;
    loser.points += input.pointsLoss;
    headToHead.set([a.participantId, b.participantId].sort().join(":"), winner.participantId);
  }
  const primaryCompare = (
    a: Omit<RoundRobinStanding, "rank">,
    b: Omit<RoundRobinStanding, "rank">,
  ) => b.points - a.points || b.wins - a.wins;
  const scoreCompare = (a: Omit<RoundRobinStanding, "rank">, b: Omit<RoundRobinStanding, "rank">) =>
    b.scoreDiff - a.scoreDiff || b.gameWins - a.gameWins;
  const automaticTie = (a: Omit<RoundRobinStanding, "rank">, b: Omit<RoundRobinStanding, "rank">) =>
    primaryCompare(a, b) === 0 && scoreCompare(a, b) === 0;
  const ordered = [...rows.values()].sort((a, b) => {
    const primary = primaryCompare(a, b);
    if (primary !== 0) return primary;
    const direct = headToHead.get([a.participantId, b.participantId].sort().join(":"));
    if (direct === a.participantId) return -1;
    if (direct === b.participantId) return 1;
    return scoreCompare(a, b) || a.participantId.localeCompare(b.participantId);
  });
  const standings = ordered.map((row, index) => ({ ...row, rank: index + 1 }));
  const boundaryA = ordered[input.topN - 1];
  const boundaryB = ordered[input.topN];
  const unresolvedParticipantIds: string[] = [];
  if (boundaryA && boundaryB && automaticTie(boundaryA, boundaryB)) {
    const tied = ordered.filter((row) => automaticTie(row, boundaryA));
    const direct =
      tied.length === 2
        ? headToHead.get([tied[0].participantId, tied[1].participantId].sort().join(":"))
        : undefined;
    if (!direct) {
      unresolvedParticipantIds.push(...tied.map((row) => row.participantId));
    }
  }
  return {
    standings,
    qualifierIds:
      unresolvedParticipantIds.length === 0
        ? ordered.slice(0, input.topN).map((row) => row.participantId)
        : [],
    unresolvedParticipantIds,
    canAdvance: unresolvedParticipantIds.length === 0,
  };
}
