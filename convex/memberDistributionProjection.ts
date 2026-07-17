import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";

const MAX_SCAN = 5000;
const UNKNOWN_LOCATION = /^(?:unknown|n\/?a|none|null|-|tidak diketahui|belum diisi)$/i;

type MemberRow = {
  _id: Id<"memberDatabaseRows">;
  status: string;
  city?: string;
  province?: string;
  matchedProfileId?: Id<"profiles">;
  matchedClerkUserId?: string;
  updatedAt?: number;
};

type ProfileRow = {
  _id: Id<"profiles">;
  clerkUserId: string;
  memberStatus?: string;
  province?: string;
  provinceNormalized?: string;
  cityOrRegency?: string;
  cityOrRegencyNormalized?: string;
  updatedAt?: number;
};

type CanonicalLocation = {
  status: "claimed" | "unclaimed";
  province: string | null;
  provinceKey: string | null;
  city: string | null;
  cityKey: string | null;
  source: "profile" | "imported" | "unresolved";
  sourceUpdatedAt: number;
  ambiguousLink: boolean;
};

function cleanLocation(value: unknown): string | null {
  const text = String(value ?? "").trim();
  return text && !UNKNOWN_LOCATION.test(text) ? text : null;
}

function locationKey(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

function validLocation(input: {
  province?: unknown;
  provinceNormalized?: unknown;
  city?: unknown;
  cityNormalized?: unknown;
}) {
  const province = cleanLocation(input.province);
  const city = cleanLocation(input.city);
  if (!province || !city) return null;
  return {
    province,
    provinceKey: cleanLocation(input.provinceNormalized) ?? locationKey(province),
    city,
    cityKey: cleanLocation(input.cityNormalized) ?? locationKey(city),
  };
}

function legacyLocation(input: { province?: unknown; city?: unknown }) {
  const province = cleanLocation(input.province);
  const city = cleanLocation(input.city);
  if (!province && !city) return null;
  return {
    province,
    provinceKey: province ? locationKey(province) : null,
    city,
    cityKey: city ? locationKey(city) : null,
  };
}

function buildProfileIndexes(profiles: ProfileRow[]) {
  const byId = new Map(profiles.map((profile) => [String(profile._id), profile]));
  const byClerk = new Map<string, ProfileRow[]>();
  for (const profile of profiles) {
    const rows = byClerk.get(profile.clerkUserId) ?? [];
    rows.push(profile);
    byClerk.set(profile.clerkUserId, rows);
  }
  return { byId, byClerk };
}

function linkedProfile(
  row: MemberRow,
  indexes: ReturnType<typeof buildProfileIndexes>,
): { profile: ProfileRow | null; ambiguous: boolean } {
  const byId = row.matchedProfileId ? indexes.byId.get(String(row.matchedProfileId)) : undefined;
  const clerkMatches = row.matchedClerkUserId
    ? (indexes.byClerk.get(row.matchedClerkUserId) ?? [])
    : [];
  if (clerkMatches.length > 1) return { profile: null, ambiguous: true };
  const byClerk = clerkMatches[0];
  if (row.matchedProfileId && row.matchedClerkUserId) {
    if (!byId || !byClerk || String(byId._id) !== String(byClerk._id)) {
      return { profile: null, ambiguous: true };
    }
  }
  return { profile: byId ?? byClerk ?? null, ambiguous: false };
}

function canonicalLocation(
  row: MemberRow,
  indexes: ReturnType<typeof buildProfileIndexes>,
): CanonicalLocation {
  const link = linkedProfile(row, indexes);
  const profileLocation =
    !link.ambiguous && link.profile?.memberStatus === "verified_member"
      ? validLocation({
          province: link.profile.province,
          provinceNormalized: link.profile.provinceNormalized,
          city: link.profile.cityOrRegency,
          cityNormalized: link.profile.cityOrRegencyNormalized,
        })
      : null;
  const importedLocation = legacyLocation({ province: row.province, city: row.city });
  const location = profileLocation ?? importedLocation;
  return {
    status: row.status === "claimed" ? "claimed" : "unclaimed",
    province: location?.province ?? null,
    provinceKey: location?.provinceKey ?? null,
    city: location?.city ?? null,
    cityKey: location?.cityKey ?? null,
    source: profileLocation ? "profile" : importedLocation ? "imported" : "unresolved",
    sourceUpdatedAt: Math.max(
      row.updatedAt ?? 0,
      profileLocation ? (link.profile?.updatedAt ?? 0) : 0,
    ),
    ambiguousLink: link.ambiguous,
  };
}

function dedupeLinkedRows(rows: MemberRow[], indexes: ReturnType<typeof buildProfileIndexes>) {
  const unlinked: MemberRow[] = [];
  const linked = new Map<string, MemberRow>();
  for (const row of rows) {
    const link = linkedProfile(row, indexes);
    if (link.ambiguous || !link.profile) {
      unlinked.push(row);
      continue;
    }
    const key = String(link.profile._id);
    const current = linked.get(key);
    if (
      !current ||
      (row.updatedAt ?? 0) > (current.updatedAt ?? 0) ||
      ((row.updatedAt ?? 0) === (current.updatedAt ?? 0) && String(row._id) > String(current._id))
    ) {
      linked.set(key, row);
    }
  }
  return {
    rows: [...unlinked, ...linked.values()],
    duplicateCount: rows.length - unlinked.length - linked.size,
  };
}

export function buildCanonicalMemberDistribution(
  rows: MemberRow[],
  profiles: ProfileRow[],
  generatedAt = Date.now(),
) {
  const indexes = buildProfileIndexes(profiles);
  const deduped = dedupeLinkedRows(rows, indexes);
  const locations = deduped.rows.map((row) => canonicalLocation(row, indexes));
  const provinceMap = new Map<
    string,
    {
      province: string;
      count: number;
      claimed: number;
      unclaimed: number;
      cities: Map<string, { city: string; count: number }>;
    }
  >();
  let totalClaimed = 0;
  let totalUnclaimed = 0;

  for (const location of locations) {
    if (location.status === "claimed") totalClaimed += 1;
    else totalUnclaimed += 1;
    if (!location.province && !location.city) continue;
    const provinceKey = location.provinceKey ?? "__without_province__";
    const province = provinceMap.get(provinceKey) ?? {
      province: location.province ?? "Tanpa Provinsi",
      count: 0,
      claimed: 0,
      unclaimed: 0,
      cities: new Map(),
    };
    province.count += 1;
    if (location.status === "claimed") province.claimed += 1;
    else province.unclaimed += 1;
    if (location.city && location.cityKey) {
      const city = province.cities.get(location.cityKey) ?? { city: location.city, count: 0 };
      city.count += 1;
      province.cities.set(location.cityKey, city);
    }
    provinceMap.set(provinceKey, province);
  }

  const provinces = [...provinceMap.values()]
    .map((province) => ({
      province: province.province,
      count: province.count,
      claimedCount: province.claimed,
      unclaimedCount: province.unclaimed,
      cities: [...province.cities.values()].sort(
        (left, right) => right.count - left.count || left.city.localeCompare(right.city),
      ),
    }))
    .sort(
      (left, right) => right.count - left.count || left.province.localeCompare(right.province),
    );
  const unknownLocationCount = locations.filter((row) => row.source === "unresolved").length;

  return {
    totalMembers: locations.length,
    totalClaimed,
    totalUnclaimed,
    totalCities: provinces.reduce((count, province) => count + province.cities.length, 0),
    totalProvinces: provinces.length,
    unknownLocationCount,
    resolvedProfileLocationCount: locations.filter((row) => row.source === "profile").length,
    importedLocationCount: locations.filter((row) => row.source === "imported").length,
    ambiguousLinkCount: locations.filter((row) => row.ambiguousLink).length,
    duplicateSuppressedCount: deduped.duplicateCount,
    coverage: locations.length
      ? Number((((locations.length - unknownLocationCount) / locations.length) * 100).toFixed(2))
      : 0,
    latestSourceUpdatedAt: locations.reduce(
      (latest, row) => Math.max(latest, row.sourceUpdatedAt),
      0,
    ),
    generatedAt,
    provinces,
  };
}

export async function getCanonicalMemberDistribution(
  ctx: QueryCtx | MutationCtx,
  generatedAt = Date.now(),
) {
  const [unclaimed, claimed, profiles] = await Promise.all([
    ctx.db
      .query("memberDatabaseRows")
      .withIndex("by_status", (q) => q.eq("status", "unclaimed"))
      .take(MAX_SCAN),
    ctx.db
      .query("memberDatabaseRows")
      .withIndex("by_status", (q) => q.eq("status", "claimed"))
      .take(MAX_SCAN),
    ctx.db.query("profiles").collect(),
  ]);
  return {
    ...buildCanonicalMemberDistribution(
      [...unclaimed, ...claimed] as MemberRow[],
      profiles as ProfileRow[],
      generatedAt,
    ),
    capped: unclaimed.length >= MAX_SCAN || claimed.length >= MAX_SCAN,
  };
}
