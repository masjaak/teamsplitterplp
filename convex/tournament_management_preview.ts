import { buildDoubleEliminationStructure } from "./double_elim_builder";
import { buildRoundRobinStructure } from "./round_robin_builder";
import { distributeTeamsIntoGroups, resolveBalancedGroupSizes } from "./round_robin_grouped";
import { buildSingleEliminationStructure } from "./single_elim_builder";
import { nextPow2, seedPositions } from "./seed_positions";
import { groupLabel } from "./tournament_management_plan";
import { rankRoundRobin } from "../src/lib/tournament-round-robin";
export { rankRoundRobin } from "../src/lib/tournament-round-robin";
import type {
  AdvancementMode,
  FormatPreset,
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
    const structure = buildSingleEliminationStructure(ordered.map((participant) => participant.id));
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
