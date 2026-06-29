export const MYTHIC_RANKS = [
  "Mythic",
  "Mythical Honor",
  "Mythical Glory",
  "Mythical Immortal",
] as const;

const MYTHIC_RANK_SET = new Set<string>(MYTHIC_RANKS);

export function isMythicRank(rank: string | null | undefined): boolean {
  return MYTHIC_RANK_SET.has(String(rank ?? ""));
}

export function cleanRankStarsValue(
  value: string | number | null | undefined,
  rank: string | null | undefined,
): number | undefined | null {
  if (!isMythicRank(rank)) return undefined;
  if (value === "" || value === null || value === undefined) return 0;
  const stars = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(stars) || stars < 0 || stars > 9999) return null;
  return stars;
}

export function formatRankWithStars(rank: string, rankStars: number | null | undefined): string {
  if (!isMythicRank(rank) || !rankStars || rankStars <= 0) return rank;
  return `${rank} · ${rankStars} bintang`;
}
