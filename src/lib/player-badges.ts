// Player "Hall of Fame" badges — curated registry keyed by NORMALIZED
// nickname (trim + lowercase, matching the server's `normalize`). A player's
// achievements follow their in-game nickname across rooms/seasons, since
// nickname is the only cross-room identity the app has.
//
// This mirrors the branded-teams pattern: a small curated catalog in code.
// Adding a badge = one entry here. (An admin-managed DB version can come
// later without changing the consumer API.)

export type BadgeTier = "legendary" | "champion" | "mvp";

export type PlayerBadge = {
  /** Short display label, e.g. "S1 Final MVP". */
  label: string;
  tier: BadgeTier;
  /** Optional season number for grouping / future filtering. */
  season?: number;
};

/** Visual treatment per tier. `ring`/`glow` are applied to the player's
 *  avatar/card; `chip` styles the inline badge pill. */
export const BADGE_STYLE: Record<
  BadgeTier,
  { label: string; chip: string; ring: string; glow: string }
> = {
  legendary: {
    label: "Legendary",
    chip: "bg-amber-100 text-amber-900 border border-amber-300",
    ring: "ring-2 ring-amber-400",
    glow: "shadow-[0_0_0_2px_rgba(251,191,36,0.35),0_4px_16px_rgba(251,191,36,0.35)]",
  },
  champion: {
    label: "Champion",
    chip: "bg-violet-100 text-violet-900 border border-violet-300",
    ring: "ring-2 ring-violet-400",
    glow: "shadow-[0_0_0_2px_rgba(167,139,250,0.35),0_4px_16px_rgba(167,139,250,0.3)]",
  },
  mvp: {
    label: "MVP",
    chip: "bg-emerald-100 text-emerald-900 border border-emerald-300",
    ring: "ring-2 ring-emerald-400",
    glow: "shadow-[0_0_0_2px_rgba(52,211,153,0.35),0_4px_16px_rgba(52,211,153,0.3)]",
  },
};

const TIER_PRIORITY: BadgeTier[] = ["legendary", "champion", "mvp"];

function normalizeNick(nickname: string): string {
  return nickname.trim().toLowerCase();
}

// ---------------------------------------------------------------------------
// The curated registry. Key = normalized nickname.
// Seeded with the real Pak Login Pak Season 1 grand-final MVP.
// ---------------------------------------------------------------------------
const REGISTRY: Record<string, PlayerBadge[]> = {
  // William — Roamer — Grand Final MVP, Season 1.
  senjatarahasia: [{ label: "S1 Final MVP", tier: "legendary", season: 1 }],
};

/** All badges for a nickname (empty array when none). */
export function getPlayerBadges(nickname: string | undefined | null): PlayerBadge[] {
  if (!nickname) return [];
  return REGISTRY[normalizeNick(nickname)] ?? [];
}

/** The highest-tier badge for a nickname, or null. Drives the card border. */
export function getTopBadge(nickname: string | undefined | null): PlayerBadge | null {
  return topBadgeOf(getPlayerBadges(nickname));
}

/** Highest-tier badge from an already-resolved list. */
export function topBadgeOf(badges: PlayerBadge[]): PlayerBadge | null {
  if (badges.length === 0) return null;
  return [...badges].sort(
    (a, b) => TIER_PRIORITY.indexOf(a.tier) - TIER_PRIORITY.indexOf(b.tier),
  )[0];
}

/** Merge the code seed with admin/DB badges, de-duped by label. */
export function mergeBadges(a: PlayerBadge[], b: PlayerBadge[]): PlayerBadge[] {
  const seen = new Set<string>();
  const out: PlayerBadge[] = [];
  for (const badge of [...a, ...b]) {
    const key = badge.label.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(badge);
  }
  return out;
}

/** Normalized nickname key (mirrors the server `normalize`). */
export function normalizeNickname(nickname: string): string {
  return normalizeNick(nickname);
}
