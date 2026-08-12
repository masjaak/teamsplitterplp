// 40 permanent "Pak Login Pak" team identities used across the app.
//
// `key` is the stable identity; `index` is only the legacy display position. The team-splitter
// produces 1-based slot numbers; admin's Split / Reshuffle action picks a
// RANDOM subset of N branded identities from this pool (see
// `pickRandomBrandedTeams`) so the same teams aren't always picked.
//
// `code` is the short label shown in compact UI (collapsed match cards).
// `accent` is the color used for the initials fallback disc.
//
// Logo asset path: public/team-logos/<logoFile>. Files are transparent
// PNG; the badge component renders them with object-contain — no white
// box, no accent ring around the image.

export type BrandedTeam = {
  /** Stable machine identity; never derive identity from display position. */
  key: string;
  /** 1-based canonical pool index. */
  index: number;
  /** Display name. */
  name: string;
  /** Short code (CS, RM, PRT, ...). Used in compact UI. */
  code: string;
  /** Slug used for the logo filename. */
  slug: string;
  /** Original asset filename, kept beside the display identity. */
  logoFile: string;
  /** Accent color used for the initials fallback disc. */
  accent: string;
  /** Path to the logo PNG. */
  logoSrc: string;
};

export type TeamIdentity = Pick<BrandedTeam, "key" | "name" | "code" | "accent" | "logoSrc">;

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
  logoFile = `${teamSlug(name)}.png`,
): BrandedTeam {
  const slug = teamSlug(name);
  return {
    key: slug,
    index,
    name,
    code,
    slug,
    accent,
    logoFile,
    logoSrc: `/team-logos/${encodeURIComponent(logoFile)}`,
  };
}

// Codes are exactly per the user's mapping:
//   RM  CS  BT  WJ  SL  PRT  KI  LL  PR  LSS  (1-10)
//   AR  GBB  KM  JAG  WTF  BH  PDP  IIM  TGW  CEC  (11-20)
export const BRANDED_TEAMS: ReadonlyArray<BrandedTeam> = [
  makeTeam(1, "Ronda Midlane", "RM", "#3B82F6"),
  makeTeam(2, "Cicilan Savage", "CS", "#EF4444"),
  makeTeam(3, "Bapak Turret", "BT", "#F59E0B"),
  makeTeam(4, "Warkop Jungler", "WJ", "#10B981"),
  makeTeam(5, "Satpam Lord", "SL", "#6366F1"),
  makeTeam(6, "Push Rank RT", "PRT", "#8B5CF6"),
  makeTeam(7, "Kredit Immortal", "KI", "#EC4899"),
  makeTeam(8, "Lembur Legends", "LL", "#14B8A6"),
  makeTeam(9, "Panik Recall", "PR", "#F97316"),
  makeTeam(10, "Lord Sebelum Subuh", "LSS", "#0EA5E9"),
  makeTeam(11, "Arisan Roamer", "AR", "#EAB308"),
  makeTeam(12, "Galon Buff Biru", "GBB", "#06B6D4"),
  makeTeam(13, "Kontrakan Mythic", "KM", "#7C3AED"),
  makeTeam(14, "Jemput Anak Gank", "JAG", "#C2410C"),
  makeTeam(15, "Warung Team Fight", "WTF", "#EA580C"),
  makeTeam(16, "Bensin Hyper", "BH", "#DC2626"),
  makeTeam(17, "Poskampling Draft Pick", "PDP", "#475569"),
  makeTeam(18, "Izin Istri MVP", "IIM", "#D946EF"),
  makeTeam(19, "Tukang Galon Winstreak", "TGW", "#0284C7"),
  makeTeam(20, "Cicilan Epic Comeback", "CEC", "#16A34A"),
  makeTeam(21, "Absen Finger Lord", "AFL", "#0F766E", "Absen Finger Lord.png"),
  makeTeam(22, "Antar Anak Goldlane", "AAG", "#1D4ED8", "Antar Anak Goldlane.png"),
  makeTeam(23, "Anter Bensin Recall", "ABR", "#B45309", "Anter Bensin Recall.png"),
  makeTeam(24, "Bangun Pagi Winstreak", "BPW", "#047857", "Bangun Pagi Winstreak.png"),
  makeTeam(25, "Cek Tensi Roamer", "CTR", "#4338CA", "Cek Tensi Roamer.png"),
  makeTeam(26, "Cuci Motor Hyper", "CMH", "#BE123C", "Cuci Motor Hyper.png"),
  makeTeam(27, "Deadline Jungle", "DJ", "#0369A1", "Deadline Jungle.png"),
  makeTeam(28, "Grup WA Teamfight", "GWT", "#A16207", "Grup WA Teamfight.png"),
  makeTeam(29, "Jemuran Split Push", "JSP", "#7C3AED", "Jemuran Split Push.png"),
  makeTeam(30, "KPR Maniac", "KPR", "#C2410C", "KPR Maniac.png"),
  makeTeam(31, "Kasbon EpicComeback", "KEC", "#B91C1C", "Kasbon EpicComeback.png"),
  makeTeam(32, "Kerja Bakti Turtle", "KBT", "#166534", "Kerja Bakti Turtle.png"),
  makeTeam(33, "Ketua RT Goldlane", "KRT", "#0E7490", "Ketua RT Goldlane.png"),
  makeTeam(34, "Nasi Pandang Jungler", "NPJ", "#9D174D", "Nasi Pandang Jungler.png"),
  makeTeam(35, "Nonton Bola GAnk", "NBG", "#15803D", "Nonton Bola GAnk.png"),
  makeTeam(36, "Nunggu Gajian Immortal", "NGI", "#1E40AF", "Nunggu Gajian Immortal.png"),
  makeTeam(37, "Rapat Dadakan", "RD", "#A21CAF", "Rapat Dadakan.png"),
  makeTeam(38, "Remote TV Recall", "RTR", "#7E22CE", "Remote TV Recall.png"),
  makeTeam(39, "Tagihan Turret", "TT", "#075985", "Tagihan Turret.png"),
  makeTeam(40, "Kopi Hitam Midlane", "KHM", "#0F766E", "kopihitammidlane.png"),
];

export type TeamCatalogReadiness = {
  requiredTeamCount: number;
  availableCatalogCount: number;
  uniqueCatalogCount: number;
  invalidCatalogEntries: string[];
  missingLogoEntries: string[];
  duplicateNameEntries: string[];
  duplicateKeyEntries: string[];
  duplicateLogoEntries: string[];
  canAssignCatalog: boolean;
  blocker?: string;
};

export function normalizeTeamCatalogName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

function duplicateValues(values: string[]): string[] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].filter(([, count]) => count > 1).map(([value]) => value);
}

export function assessTeamCatalog(
  requiredTeamCount: number,
  catalog: readonly BrandedTeam[] = BRANDED_TEAMS,
): TeamCatalogReadiness {
  const required = Number.isFinite(requiredTeamCount)
    ? Math.max(0, Math.floor(requiredTeamCount))
    : 0;
  const normalizedNames = catalog.map((team) => normalizeTeamCatalogName(team.name));
  const keys = catalog.map((team) => team.key.trim().toLowerCase());
  const logos = catalog.map((team) => team.logoSrc.trim());
  const duplicateNameEntries = duplicateValues(normalizedNames);
  const duplicateKeyEntries = duplicateValues(keys);
  const duplicateLogoEntries = duplicateValues(logos.filter(Boolean));
  const invalidCatalogEntries = catalog
    .filter(
      (team) => !team.key.trim() || !normalizeTeamCatalogName(team.name) || !team.logoFile.trim(),
    )
    .map((team) => team.name);
  const missingLogoEntries = catalog
    .filter((team) => !team.logoFile.trim() || !team.logoSrc.trim())
    .map((team) => team.name);
  const duplicateNames = new Set(duplicateNameEntries);
  const duplicateKeys = new Set(duplicateKeyEntries);
  const duplicateLogos = new Set(duplicateLogoEntries);
  const available = catalog.filter(
    (team) =>
      team.key.trim() &&
      normalizeTeamCatalogName(team.name) &&
      team.logoFile.trim() &&
      team.logoSrc.trim() &&
      !duplicateNames.has(normalizeTeamCatalogName(team.name)) &&
      !duplicateKeys.has(team.key.trim().toLowerCase()) &&
      !duplicateLogos.has(team.logoSrc.trim()),
  );
  const uniqueCatalogCount = new Set(available.map((team) => team.key)).size;
  const canAssignCatalog =
    invalidCatalogEntries.length === 0 &&
    missingLogoEntries.length === 0 &&
    duplicateNameEntries.length === 0 &&
    duplicateKeyEntries.length === 0 &&
    duplicateLogoEntries.length === 0 &&
    uniqueCatalogCount >= required;
  const blocker = canAssignCatalog
    ? undefined
    : invalidCatalogEntries.length ||
        missingLogoEntries.length ||
        duplicateNameEntries.length ||
        duplicateKeyEntries.length ||
        duplicateLogoEntries.length
      ? "Team catalog memiliki identity atau logo yang tidak valid."
      : `Team catalog hanya memiliki ${uniqueCatalogCount} identity untuk ${required} team.`;

  return {
    requiredTeamCount: required,
    availableCatalogCount: available.length,
    uniqueCatalogCount,
    invalidCatalogEntries,
    missingLogoEntries,
    duplicateNameEntries,
    duplicateKeyEntries,
    duplicateLogoEntries,
    canAssignCatalog,
    blocker,
  };
}

/**
 * Get the canonical branded identity at a legacy display position.
 * Modulo-safe so old numeric UI callers don't crash.
 */
export function getBrandedTeam(index1Based: number): BrandedTeam {
  const len = BRANDED_TEAMS.length;
  const i = (((index1Based - 1) % len) + len) % len;
  return BRANDED_TEAMS[i];
}

/**
 * Look up a branded team by its display name. Returns a synthesized
 * neutral-gray record for unknown / legacy names so old data renders
 * without crashing.
 */
export function findBrandedTeamByName(name: string): BrandedTeam {
  const found = BRANDED_TEAMS.find((t) => t.name.toLowerCase() === name.toLowerCase().trim());
  if (found) return found;
  return {
    key: teamSlug(name) || "team",
    index: 0,
    name,
    code: name.slice(0, 3).toUpperCase(),
    slug: teamSlug(name) || "team",
    logoFile: "",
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
  catalog: readonly BrandedTeam[] = BRANDED_TEAMS,
): BrandedTeam[] {
  if (count <= 0) return [];
  const pool = [...catalog];
  const readiness = assessTeamCatalog(count, pool);
  if (!readiness.canAssignCatalog) {
    throw new Error(readiness.blocker ?? "Team catalog belum siap.");
  }
  // Fisher–Yates shuffle, in-place on the local copy.
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}
