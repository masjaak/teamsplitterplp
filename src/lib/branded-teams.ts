// 20 permanent "Pak Login Pak" team identities used across the app.
//
// `index` is the canonical position in the pool. The team-splitter
// produces 1-based slot numbers; admin's Split / Reshuffle action picks a
// RANDOM subset of N branded identities from this pool (see
// `pickRandomBrandedTeams`) so the same teams aren't always picked.
//
// `code` is the short label shown in compact UI (collapsed match cards).
// `accent` is the color used for the initials fallback disc.
//
// Logo asset path: public/team-logos/<slug>.png. Files are transparent
// PNG; the badge component renders them with object-contain — no white
// box, no accent ring around the image.

export type BrandedTeam = {
  /** 1-based canonical pool index. */
  index: number;
  /** Display name. */
  name: string;
  /** Short code (CS, RM, PRT, ...). Used in compact UI. */
  code: string;
  /** Slug used for the logo filename. */
  slug: string;
  /** Accent color used for the initials fallback disc. */
  accent: string;
  /** Path to the logo PNG. */
  logoSrc: string;
};

function teamSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function makeTeam(
  index: number,
  name: string,
  code: string,
  accent: string,
): BrandedTeam {
  const slug = teamSlug(name);
  return {
    index,
    name,
    code,
    slug,
    accent,
    logoSrc: `/team-logos/${slug}.png`,
  };
}

// Codes are exactly per the user's mapping:
//   RM  CS  BT  WJ  SL  PRT  KI  LL  PR  LSS  (1-10)
//   AR  GBB  KM  JAG  WTF  BH  PDP  IIM  TGW  CEC  (11-20)
export const BRANDED_TEAMS: ReadonlyArray<BrandedTeam> = [
  makeTeam(1, "Ronda Midlane",       "RM",  "#3B82F6"),
  makeTeam(2, "Cicilan Savage",      "CS",  "#EF4444"),
  makeTeam(3, "Bapak Turret",        "BT",  "#F59E0B"),
  makeTeam(4, "Warkop Jungler",      "WJ",  "#10B981"),
  makeTeam(5, "Satpam Lord",         "SL",  "#6366F1"),
  makeTeam(6, "Push Rank RT",        "PRT", "#8B5CF6"),
  makeTeam(7, "Kredit Immortal",     "KI",  "#EC4899"),
  makeTeam(8, "Lembur Legends",      "LL",  "#14B8A6"),
  makeTeam(9, "Panik Recall",        "PR",  "#F97316"),
  makeTeam(10, "Lord Sebelum Subuh", "LSS", "#0EA5E9"),
  makeTeam(11, "Arisan Roamer",          "AR",  "#EAB308"),
  makeTeam(12, "Galon Buff Biru",        "GBB", "#06B6D4"),
  makeTeam(13, "Kontrakan Mythic",       "KM",  "#7C3AED"),
  makeTeam(14, "Jemput Anak Gank",       "JAG", "#C2410C"),
  makeTeam(15, "Warung Team Fight",      "WTF", "#EA580C"),
  makeTeam(16, "Bensin Hyper",           "BH",  "#DC2626"),
  makeTeam(17, "Poskampling Draft Pick", "PDP", "#475569"),
  makeTeam(18, "Izin Istri MVP",         "IIM", "#D946EF"),
  makeTeam(19, "Tukang Galon Winstreak", "TGW", "#0284C7"),
  makeTeam(20, "Cicilan Epic Comeback",  "CEC", "#16A34A"),
];

/**
 * Get the canonical branded identity at a given pool position.
 * Modulo-safe so 11+ team splits don't crash.
 */
export function getBrandedTeam(index1Based: number): BrandedTeam {
  const len = BRANDED_TEAMS.length;
  const i = ((index1Based - 1) % len + len) % len;
  return BRANDED_TEAMS[i];
}

/**
 * Look up a branded team by its display name. Returns a synthesized
 * neutral-gray record for unknown / legacy names so old data renders
 * without crashing.
 */
export function findBrandedTeamByName(name: string): BrandedTeam {
  const found = BRANDED_TEAMS.find(
    (t) => t.name.toLowerCase() === name.toLowerCase().trim(),
  );
  if (found) return found;
  return {
    index: 0,
    name,
    code: name.slice(0, 3).toUpperCase(),
    slug: teamSlug(name) || "team",
    accent: "#6b7280",
    logoSrc: "",
  };
}

/**
 * Pick `count` distinct branded identities at random from the pool.
 * Used by admin's Split / Reshuffle so the same teams aren't always
 * picked — every regen feels fresh.
 *
 * Pure: when `rng` is provided, output is deterministic. The default
 * `Math.random` makes production picks non-repeating.
 */
export function pickRandomBrandedTeams(
  count: number,
  rng: () => number = Math.random,
): BrandedTeam[] {
  if (count <= 0) return [];
  const pool = [...BRANDED_TEAMS];
  // Fisher–Yates shuffle, in-place on the local copy.
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  // If caller asks for more teams than the pool, wrap around (matches
  // getBrandedTeam's modulo behavior). Mabar with >10 teams is exotic
  // but we don't crash on it.
  if (count <= pool.length) return pool.slice(0, count);
  const out: BrandedTeam[] = [];
  while (out.length < count) {
    out.push(...pool);
  }
  return out.slice(0, count);
}
