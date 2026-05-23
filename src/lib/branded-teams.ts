// 10 official "Pak Login Pak" team identities used across the app.
//
// `index` is the 1-based slot the team-splitter produces. We map index →
// branded identity so admin/public/whatsapp/bracket all show the same
// branded name instead of generic "Team 1, Team 2".
//
// `accent` is the team color used for the small avatar disc + accents.
// `initials` is shown inside the disc as a logo placeholder until the
// real logo image is dropped into public/teams/<slug>.webp (see
// `logoSrc` resolver below).
//
// Adding the actual logo files later: drop a webp/png into
//   public/teams/ronda-midlane.webp
//   public/teams/cicilan-savage.webp
//   ...
// and `getBrandedTeam(...).logoSrc` will pick them up automatically.

export type BrandedTeam = {
  /** 1-based index from the team splitter. */
  index: number;
  /** Display name. */
  name: string;
  /** Slug used for the logo filename. */
  slug: string;
  /** 2–3 letter fallback shown inside the avatar disc. */
  initials: string;
  /** Accent color for the avatar disc + small UI accents. */
  accent: string;
  /** Path to the optional logo image (PNG/WEBP). */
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
  initials: string,
  accent: string,
): BrandedTeam {
  const slug = teamSlug(name);
  return {
    index,
    name,
    slug,
    initials,
    accent,
    logoSrc: `/team-logos/${slug}.png`,
  };
}

export const BRANDED_TEAMS: ReadonlyArray<BrandedTeam> = [
  makeTeam(1, "Ronda Midlane", "RM", "#3B82F6"),       // blue
  makeTeam(2, "Cicilan Savage", "CS", "#EF4444"),      // red
  makeTeam(3, "Bapak Turret", "BT", "#F59E0B"),        // amber
  makeTeam(4, "Warkop Jungler", "WJ", "#10B981"),      // green
  makeTeam(5, "Satpam Lord", "SL", "#6366F1"),         // indigo
  makeTeam(6, "Push Rank RT", "PR", "#8B5CF6"),        // violet
  makeTeam(7, "Kredit Immortal", "KI", "#EC4899"),     // pink
  makeTeam(8, "Lembur Legends", "LL", "#14B8A6"),      // teal
  makeTeam(9, "Panik Recall", "PN", "#F97316"),        // orange
  makeTeam(10, "Lord Sebelum Subuh", "LS", "#0EA5E9"), // sky
];

/**
 * Get the branded identity for a team-splitter slot. Wraps modulo so we
 * don't crash on more than 10 teams (highly unlikely for mabar).
 */
export function getBrandedTeam(index1Based: number): BrandedTeam {
  const i = ((index1Based - 1) % BRANDED_TEAMS.length + BRANDED_TEAMS.length) %
    BRANDED_TEAMS.length;
  return BRANDED_TEAMS[i];
}

/**
 * Look up a branded team by its display name. Falls back to a synthesized
 * record (with a neutral gray accent) so old rooms / unknown names still
 * render gracefully.
 */
export function findBrandedTeamByName(name: string): BrandedTeam {
  const found = BRANDED_TEAMS.find(
    (t) => t.name.toLowerCase() === name.toLowerCase().trim(),
  );
  if (found) return found;
  return {
    index: 0,
    name,
    slug: teamSlug(name) || "team",
    initials: name.slice(0, 2).toUpperCase(),
    accent: "#6b7280", // neutral gray for unknowns
    logoSrc: "",
  };
}
