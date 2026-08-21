// Balanced group distribution + per-group Round Robin match generation.
//
// For N participating teams and a default max of 8 per group:
//   groupCount = ceil(N / 8)
//   Teams are distributed as evenly as possible (diff ≤ 1).
//   Each group runs its own internal Round Robin (circle method).
//   No cross-group matches.

import { buildRoundRobinStructure } from "./round_robin_builder";

const DEFAULT_MAX_PER_GROUP = 8;

const GROUP_LABELS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/**
 * Pure helper: given N teams and a max-per-group size, returns an
 * array of group sizes. The sizes are balanced (diff ≤ 1), no group
 * exceeds maxPerGroup, and sum === teamCount.
 *
 * Example: resolveBalancedGroupSizes(17) → [6, 6, 5]
 */
export function resolveBalancedGroupSizes(
  teamCount: number,
  maxPerGroup: number = DEFAULT_MAX_PER_GROUP,
): number[] {
  if (teamCount <= 0) return [];
  if (teamCount <= maxPerGroup) return [teamCount];

  const groupCount = Math.ceil(teamCount / maxPerGroup);
  const baseSize = Math.floor(teamCount / groupCount);
  const remainder = teamCount % groupCount;

  const sizes: number[] = [];
  for (let i = 0; i < groupCount; i++) {
    sizes.push(i < remainder ? baseSize + 1 : baseSize);
  }
  return sizes;
}

/**
 * Distribute teams into balanced groups. Returns an array of groups,
 * each group being an array of team names. The distribution follows
 * the same logic as resolveBalancedGroupSizes but assigns actual teams.
 *
 * Teams follow deterministic serpentine seeding while target capacities keep
 * the first `remainder` groups one team larger when a remainder exists.
 */
export function distributeTeamsIntoGroups<T>(
  teams: readonly T[],
  maxPerGroup: number = DEFAULT_MAX_PER_GROUP,
): T[][] {
  const sizes = resolveBalancedGroupSizes(teams.length, maxPerGroup);
  const groups = sizes.map(() => [] as T[]);
  const capacities = [...sizes];
  const groupCount = groups.length;
  const path =
    groupCount === 1
      ? [0]
      : [
          ...Array.from({ length: groupCount }, (_, index) => index),
          ...Array.from({ length: groupCount }, (_, index) => groupCount - index - 1),
        ];
  let pathIndex = 0;
  for (const team of teams) {
    while (capacities[path[pathIndex]] === 0) pathIndex = (pathIndex + 1) % path.length;
    const groupIndex = path[pathIndex];
    groups[groupIndex].push(team);
    capacities[groupIndex]--;
    pathIndex = (pathIndex + 1) % path.length;
  }
  return groups;
}

export type RoundRobinGroupMatch = {
  groupLabel: string;
  round: number;
  matchNumber: number;
  teamA: string;
  teamB: string;
  status: "scheduled";
};

/**
 * Generate Round Robin matches for each group. Uses the existing
 * circle-method builder from round_robin_builder.ts internally.
 * No cross-group matches.
 */
export function generateRoundRobinPerGroup(groups: string[][]): RoundRobinGroupMatch[] {
  const allMatches: RoundRobinGroupMatch[] = [];
  let globalMatchNumber = 1;

  for (let gi = 0; gi < groups.length; gi++) {
    const group = groups[gi];
    const label = gi < GROUP_LABELS.length ? GROUP_LABELS[gi] : `Group ${gi + 1}`;

    if (group.length < 2) continue;

    const structure = buildRoundRobinStructure(group);
    for (const seed of structure.matches) {
      allMatches.push({
        groupLabel: label,
        round: seed.round,
        matchNumber: globalMatchNumber++,
        teamA: seed.teamA,
        teamB: seed.teamB,
        status: "scheduled",
      });
    }
  }

  return allMatches;
}
