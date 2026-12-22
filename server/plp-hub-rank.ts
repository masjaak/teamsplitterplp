// Kept apart from convex/profileValidation.ts so the feed function stays small; the test compares both.
export const HUB_RANKS = [
  "Warrior",
  "Elite",
  "Master",
  "Grandmaster",
  "Epic",
  "Legend",
  "Mythic",
  "Mythical Honor",
  "Mythical Glory",
  "Mythical Immortal",
];

/** Latest rank of a profile for the Hub feed. Stars only exist from Mythic up; unknown values are left out. */
export function hubRank(rank: unknown, stars: unknown): { rank?: string; rank_stars?: number } {
  if (typeof rank !== "string" || !HUB_RANKS.includes(rank)) return {};
  if (!rank.startsWith("Myth") || !/^\d{1,4}$/.test(String(stars ?? ""))) return { rank };
  return { rank, rank_stars: Number(stars) };
}
