// Phase 4 — unified member-source helpers. Pure (no Convex/DOM).
//
// memberDatabaseRows becomes the internal source of truth for member
// info. These helpers define the SAFE shape (no phone/email/rawRow),
// which statuses are usable, display/format fallbacks, and the
// province/city distribution aggregation. Convex queries + UI both use
// these so the privacy + status rules live in exactly one tested place.

import type { MemberStatus } from "./member-import";

// ---------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------

/** Internal/admin row shape (may include private fields — never returned raw). */
export interface RawMemberRow {
  id: string;
  displayName?: string | null;
  plpUsername?: string | null;
  mlbbNickname?: string | null;
  mlbbId?: string | null;
  role?: string | null;
  rank?: string | null;
  city?: string | null;
  province?: string | null;
  email?: string | null; // PRIVATE — stripped by toSafeMemberDatabaseRow
  phone?: string | null; // PRIVATE — stripped
  status: MemberStatus;
  matchedClerkUserId?: string | null;
  matchedProfileId?: string | null;
}

/** Member/public-safe row — NEVER contains phone/email/rawRow. */
export interface SafeMemberDatabaseRow {
  id: string;
  displayName?: string;
  plpUsername?: string;
  mlbbNickname?: string;
  mlbbId?: string;
  role?: string;
  rank?: string;
  city?: string;
  province?: string;
  status: MemberStatus;
  isClaimed: boolean;
  matchedProfileId?: string;
}

const clean = (v: string | null | undefined): string | undefined => {
  const s = (v ?? "").trim();
  return s ? s : undefined;
};

/** Project a raw row to the safe shape. Drops phone/email/rawRow entirely. */
export function toSafeMemberDatabaseRow(row: RawMemberRow): SafeMemberDatabaseRow {
  return {
    id: row.id,
    displayName: clean(row.displayName),
    plpUsername: clean(row.plpUsername),
    mlbbNickname: clean(row.mlbbNickname),
    mlbbId: clean(row.mlbbId),
    role: clean(row.role),
    rank: clean(row.rank),
    city: clean(row.city),
    province: clean(row.province),
    status: row.status,
    isClaimed: row.status === "claimed",
    matchedProfileId: clean(row.matchedProfileId),
  };
}

// ---------------------------------------------------------------------------
// Status usability
// ---------------------------------------------------------------------------

/** Statuses that represent a usable, selectable member record. */
export const USABLE_STATUSES: MemberStatus[] = ["unclaimed", "claimed"];

export function isUsableMemberRow(row: { status: MemberStatus }): boolean {
  return USABLE_STATUSES.includes(row.status);
}

/** Public-safe = usable in Phase 4 (no extra public exposure beyond aggregates). */
export function isPublicSafeMemberRow(row: { status: MemberStatus }): boolean {
  return isUsableMemberRow(row);
}

// ---------------------------------------------------------------------------
// Display formatting (with fallbacks)
// ---------------------------------------------------------------------------

type DisplayFields = Pick<
  SafeMemberDatabaseRow,
  "displayName" | "plpUsername" | "mlbbNickname" | "role" | "rank" | "city" | "province"
> & { displayName?: string | null; mlbbNickname?: string | null };

/** mlbbNickname > plpUsername > displayName > "Member PLP". */
export function formatMemberDisplayName(row: {
  mlbbNickname?: string | null;
  plpUsername?: string | null;
  displayName?: string | null;
}): string {
  return (
    clean(row.mlbbNickname) ?? clean(row.plpUsername) ?? clean(row.displayName) ?? "Member PLP"
  );
}

/** "City, Province" → "City" → "Province" → "Domisili belum diisi". */
export function formatMemberLocation(row: {
  city?: string | null;
  province?: string | null;
}): string {
  const city = clean(row.city);
  const province = clean(row.province);
  if (city && province) return `${city}, ${province}`;
  if (city) return city;
  if (province) return province;
  return "Domisili belum diisi";
}

export function formatMemberRoleRank(row: { role?: string | null; rank?: string | null }): {
  role: string;
  rank: string;
} {
  return {
    role: clean(row.role) ?? "Role belum diisi",
    rank: clean(row.rank) ?? "Rank belum diisi",
  };
}

// ---------------------------------------------------------------------------
// Status badge
// ---------------------------------------------------------------------------

export type StatusBadgeTone = "emerald" | "sky" | "amber" | "rose" | "zinc";

export function deriveMemberStatusBadge(status: MemberStatus): {
  label: string;
  tone: StatusBadgeTone;
} {
  switch (status) {
    case "claimed":
      return { label: "Tersambung", tone: "emerald" };
    case "unclaimed":
      return { label: "Belum tersambung", tone: "sky" };
    case "duplicate":
      return { label: "Duplicate", tone: "amber" };
    case "needs_review":
      return { label: "Perlu dicek", tone: "amber" };
    case "inactive":
      return { label: "Nonaktif", tone: "zinc" };
    default:
      return { label: status, tone: "zinc" };
  }
}

// ---------------------------------------------------------------------------
// Distribution aggregation
// ---------------------------------------------------------------------------

export interface ProvinceDistribution {
  province: string;
  count: number;
  claimedCount: number;
  unclaimedCount: number;
  cities: Array<{ city: string; count: number }>;
}

export interface MemberDistribution {
  totalMembers: number;
  totalClaimed: number;
  totalUnclaimed: number;
  totalCities: number;
  totalProvinces: number;
  unknownLocationCount: number;
  provinces: ProvinceDistribution[];
}

type DistRow = {
  status: MemberStatus;
  city?: string | null;
  province?: string | null;
};

/**
 * Aggregate usable rows (claimed + unclaimed) by province → city. Rows
 * with neither city nor province are counted in totalMembers but tallied
 * separately as unknownLocationCount (not placed on the map). Excludes
 * duplicate / inactive / needs_review entirely.
 */
export function aggregateMemberDistribution(rows: DistRow[]): MemberDistribution {
  const usable = rows.filter(isUsableMemberRow);

  const provinceMap = new Map<
    string,
    { count: number; claimed: number; unclaimed: number; cities: Map<string, number> }
  >();
  const distinctCities = new Set<string>();
  let totalClaimed = 0;
  let totalUnclaimed = 0;
  let unknownLocationCount = 0;

  for (const row of usable) {
    if (row.status === "claimed") totalClaimed += 1;
    else totalUnclaimed += 1;

    const city = clean(row.city);
    const province = clean(row.province);
    if (!city && !province) {
      unknownLocationCount += 1;
      continue;
    }
    const provinceKey = province ?? "Tanpa Provinsi";
    const entry = provinceMap.get(provinceKey) ?? {
      count: 0,
      claimed: 0,
      unclaimed: 0,
      cities: new Map<string, number>(),
    };
    entry.count += 1;
    if (row.status === "claimed") entry.claimed += 1;
    else entry.unclaimed += 1;
    if (city) {
      entry.cities.set(city, (entry.cities.get(city) ?? 0) + 1);
      distinctCities.add(city);
    }
    provinceMap.set(provinceKey, entry);
  }

  const provinces: ProvinceDistribution[] = [...provinceMap.entries()]
    .map(([province, e]) => ({
      province,
      count: e.count,
      claimedCount: e.claimed,
      unclaimedCount: e.unclaimed,
      cities: [...e.cities.entries()]
        .map(([city, count]) => ({ city, count }))
        .sort((a, b) => b.count - a.count || a.city.localeCompare(b.city)),
    }))
    .sort((a, b) => b.count - a.count || a.province.localeCompare(b.province));

  return {
    totalMembers: usable.length,
    totalClaimed,
    totalUnclaimed,
    totalCities: distinctCities.size,
    totalProvinces: provinceMap.size,
    unknownLocationCount,
    provinces,
  };
}

export type { DisplayFields };
