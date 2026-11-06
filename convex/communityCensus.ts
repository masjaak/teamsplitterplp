// Canonical Community Census — the single server-side resolver that backs
// Community Analytics draft generation, live preview, publish validation, and
// dataset metadata. It separates, without mixing:
//
//   signed users      → account adoption metric (signedUsers table)
//   profiles          → profile coverage metric (profiles table)
//   verified members  → official community population (verified profiles)
//   mappable members  → geographic population (verified + valid location)
//
// Location priority per verified profile (strict order):
//   1. approved canonical profile location (province + cityOrRegency)
//   2. valid canonical profile domicile fields (same fields)
//   3. explicitly linked imported Database Member location (deterministic
//      linkage only: matchedProfileId or a unique matchedClerkUserId)
//   4. no location
//
// No name-based joins, no fuzzy matching, no geocoding. One row per canonical
// verified profile, deduped by profile ID.

import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import {
  canonicalLocationKey,
  resolveCanonicalLocation,
  type CanonicalLocationResult,
  type CanonicalLocationStatus,
} from "./canonicalLocation";
import { resolvePublicDisplayName } from "./dataStrip";

/** Bumped whenever the census contract changes so old snapshots are never
 *  presented as live. Also the namespace prefix for source fingerprints. */
export const CENSUS_VERSION = "census-v2";

const MAX_SCAN = 5_000;
const UNKNOWN_LOCATION = /^(?:unknown|n\/?a|none|null|-|tidak diketahui|belum diisi)$/i;

const MEMBER_STATUSES = [
  "pending_review",
  "verified_member",
  "needs_review",
  "rejected",
  "banned",
] as const;

type MemberStatus = (typeof MEMBER_STATUSES)[number];

// ---------------------------------------------------------------------------
// Input shapes (structural — accept either raw Convex docs or pure fixtures)
// ---------------------------------------------------------------------------

export interface CensusProfileInput {
  _id: string | Id<"profiles">;
  clerkUserId: string;
  ingameNickname?: string;
  displayName?: string;
  name?: string;
  plpUsername?: string;
  memberStatus?: string;
  moderationStatus?: string;
  province?: string;
  provinceNormalized?: string;
  cityOrRegency?: string;
  cityOrRegencyNormalized?: string;
  updatedAt?: number;
}

export interface CensusSignedUserInput {
  clerkUserId: string;
  profileId?: string | Id<"profiles"> | null;
  createdAt?: number;
  updatedAt?: number;
  lastSeenAt?: number;
}

export interface CensusMemberRowInput {
  id: string | Id<"memberDatabaseRows">;
  status?: string;
  province?: string;
  city?: string;
  name?: string;
  nickname?: string;
  matchedProfileId?: string | Id<"profiles"> | null;
  matchedClerkUserId?: string | null;
  updatedAt?: number;
}

// ---------------------------------------------------------------------------
// Resolved member + output shapes
// ---------------------------------------------------------------------------

export type CensusLocationSource = "profile" | "imported" | "missing";

export interface CensusResolvedMember {
  profileId: string;
  displayName: string;
  source: CensusLocationSource;
  province: string | null;
  provinceKey: string | null;
  city: string | null;
  cityKey: string | null;
  provinceId: string | null;
  cityId: string | null;
  locationId: string | null;
  entityType: "kota" | "kabupaten" | null;
  latitude: number | null;
  longitude: number | null;
  locationStatus: CanonicalLocationStatus;
  locationReason: CanonicalLocationResult["reason"];
  profileHasDomicile: boolean;
  locationConflict: boolean;
  latestSourceUpdatedAt: number;
}

export interface CensusProvinceAggregate {
  provinceId: string;
  province: string | null;
  count: number;
  cities: Array<{
    cityId: string;
    locationId: string;
    city: string | null;
    count: number;
    members: string[];
    entityType: "kota" | "kabupaten";
    lat: number;
    lng: number;
  }>;
}

export interface CommunityCensus {
  version: string;
  generatedAt: number;
  latestSourceUpdatedAt: number;
  sourceFingerprint: string;
  // Population (separate, never mixed)
  signedUserCount: number;
  profileCount: number;
  verifiedMemberCount: number;
  mappableMemberCount: number;
  missingLocationCount: number;
  rawOnlyLocationCount: number;
  unresolvedLocationCount: number;
  coordinateFailureCount: number;
  // Location source breakdown
  profileLocationCount: number;
  importedFallbackCount: number;
  conflictCount: number;
  // Reconciliation
  signedUsersWithoutProfile: number;
  profilesWithoutSignedUserLink: number;
  excludedPendingCount: number;
  excludedNeedsReviewCount: number;
  excludedRejectedCount: number;
  excludedBannedCount: number;
  excludedBlockedCount: number;
  excludedUnclassifiedCount: number;
  // Geographic aggregates
  totalCities: number;
  totalProvinces: number;
  provinces: CensusProvinceAggregate[];
  // Server-only member-level resolution (used for fingerprinting). Never
  // projected to a client query.
  resolvedMembers: CensusResolvedMember[];
}

export interface CensusLocationDiagnostic {
  status: CanonicalLocationStatus | "conflict";
  reason: CensusResolvedMember["locationReason"];
  province: string | null;
  city: string | null;
  count: number;
}

// ---------------------------------------------------------------------------
// Location source helpers
// ---------------------------------------------------------------------------

function cleanLocation(value: unknown): string | null {
  const text = String(value ?? "").trim();
  return text && !UNKNOWN_LOCATION.test(text) ? text : null;
}

function rawLocation(input: { province?: unknown; city?: unknown }) {
  const province = cleanLocation(input.province);
  const city = cleanLocation(input.city);
  if (!province && !city) return null;
  return { province, city };
}

function hasDomicileText(profile: CensusProfileInput): boolean {
  return cleanLocation(profile.province) !== null || cleanLocation(profile.cityOrRegency) !== null;
}

// ---------------------------------------------------------------------------
// Deterministic profile → imported-row linkage
// ---------------------------------------------------------------------------

function buildRowIndexes(rows: CensusMemberRowInput[]) {
  const byProfileId = new Map<string, CensusMemberRowInput[]>();
  const byClerkUserId = new Map<string, CensusMemberRowInput[]>();
  for (const row of rows) {
    if (row.matchedProfileId) {
      const key = String(row.matchedProfileId);
      const list = byProfileId.get(key) ?? [];
      list.push(row);
      byProfileId.set(key, list);
    }
    if (row.matchedClerkUserId) {
      const list = byClerkUserId.get(row.matchedClerkUserId) ?? [];
      list.push(row);
      byClerkUserId.set(row.matchedClerkUserId, list);
    }
  }
  return { byProfileId, byClerkUserId };
}

function linkedRowsForProfile(
  profile: CensusProfileInput,
  indexes: ReturnType<typeof buildRowIndexes>,
  profilesByClerkUserId: Map<string, string[]>,
): CensusMemberRowInput[] {
  const seen = new Map<string, CensusMemberRowInput>();
  for (const row of indexes.byProfileId.get(String(profile._id)) ?? []) {
    seen.set(String(row.id), row);
  }
  // Clerk linkage is deterministic only when the clerkUserId maps to exactly
  // one profile (avoids attributing a row to the wrong canonical profile).
  const clerkProfiles = profile.clerkUserId
    ? profilesByClerkUserId.get(profile.clerkUserId)
    : undefined;
  if (clerkProfiles && clerkProfiles.length === 1) {
    for (const row of indexes.byClerkUserId.get(profile.clerkUserId) ?? []) {
      seen.set(String(row.id), row);
    }
  }
  return [...seen.values()];
}

function pickLinkedLocation(
  rows: CensusMemberRowInput[],
): { province: string | null; city: string | null; conflict: boolean } | null {
  if (rows.length === 0) return null;
  const sorted = [...rows].sort(
    (a, b) =>
      (b.updatedAt ?? 0) - (a.updatedAt ?? 0) || String(b.id).localeCompare(String(a.id)),
  );
  const best = rawLocation({ province: sorted[0].province, city: sorted[0].city });
  if (!best) return null;
  const distinct = new Set(
    rows.map((row) => {
      const loc = rawLocation({ province: row.province, city: row.city });
      return loc ? canonicalLocationKey(loc.city, loc.province) : "none";
    }),
  );
  return { ...best, conflict: distinct.size > 1 };
}

// ---------------------------------------------------------------------------
// Fingerprint (deterministic, stable across retries, changes with source)
// ---------------------------------------------------------------------------

function hashString(input: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

function buildSourceFingerprint(resolved: CensusResolvedMember[]): string {
  const lines = resolved
    .map(
      (member) =>
        `${member.profileId}|${member.source}|${member.locationStatus}|${member.locationReason ?? ""}|${member.locationId ?? ""}|${member.province ?? ""}|${member.city ?? ""}`,
    )
    .sort();
  return `${CENSUS_VERSION}:${hashString(lines.join(";"))}`;
}

// ---------------------------------------------------------------------------
// Canonical member-status classification
// ---------------------------------------------------------------------------

function storedMemberStatus(profile: CensusProfileInput): MemberStatus | null {
  if (profile.memberStatus && (MEMBER_STATUSES as readonly string[]).includes(profile.memberStatus)) {
    return profile.memberStatus as MemberStatus;
  }
  return null;
}

type VerifiedExclusion =
  | "blocked"
  | "banned"
  | "rejected"
  | "needs_review"
  | "pending_review"
  | "unclassified"
  | null;

function verifiedExclusion(profile: CensusProfileInput): VerifiedExclusion {
  if (profile.moderationStatus === "blocked") return "blocked";
  const status = storedMemberStatus(profile);
  if (status === "banned") return "banned";
  if (status === "rejected") return "rejected";
  if (status === "needs_review") return "needs_review";
  if (status === "pending_review") return "pending_review";
  if (status === "verified_member") return null;
  return "unclassified";
}

// ---------------------------------------------------------------------------
// Pure resolver
// ---------------------------------------------------------------------------

export function buildCanonicalCommunityCensus(input: {
  signedUsers: CensusSignedUserInput[];
  profiles: CensusProfileInput[];
  memberRows: CensusMemberRowInput[];
  generatedAt?: number;
}): CommunityCensus {
  const generatedAt = input.generatedAt ?? Date.now();
  const profilesByClerkUserId = new Map<string, string[]>();
  for (const profile of input.profiles) {
    const list = profilesByClerkUserId.get(profile.clerkUserId) ?? [];
    list.push(String(profile._id));
    profilesByClerkUserId.set(profile.clerkUserId, list);
  }
  const signedClerkIds = new Set(input.signedUsers.map((user) => user.clerkUserId));
  const profileIds = new Set(input.profiles.map((profile) => String(profile._id)));

  const signedUsersWithProfile = input.signedUsers.filter((user) =>
    user.profileId ? profileIds.has(String(user.profileId)) : false,
  ).length;

  const rowIndexes = buildRowIndexes(input.memberRows);

  const resolvedMembers: CensusResolvedMember[] = [];
  let signedUserCount = input.signedUsers.length;
  let profileCount = input.profiles.length;
  let excludedPendingCount = 0;
  let excludedNeedsReviewCount = 0;
  let excludedRejectedCount = 0;
  let excludedBannedCount = 0;
  let excludedBlockedCount = 0;
  let excludedUnclassifiedCount = 0;

  for (const profile of input.profiles) {
    const exclusion = verifiedExclusion(profile);
    if (exclusion) {
      if (exclusion === "pending_review") excludedPendingCount += 1;
      else if (exclusion === "needs_review") excludedNeedsReviewCount += 1;
      else if (exclusion === "rejected") excludedRejectedCount += 1;
      else if (exclusion === "banned") excludedBannedCount += 1;
      else if (exclusion === "blocked") excludedBlockedCount += 1;
      else excludedUnclassifiedCount += 1;
      continue;
    }

    const linkedRows = linkedRowsForProfile(profile, rowIndexes, profilesByClerkUserId);
    const profileRaw = rawLocation({ province: profile.province, city: profile.cityOrRegency });
    const fallback = pickLinkedLocation(linkedRows);
    const profileHasDomicile = hasDomicileText(profile);

    let source: CensusLocationSource;
    let selectedRaw: { province: string | null; city: string | null } | null;
    let location: CanonicalLocationResult;
    let locationConflict = false;

    if (profileRaw) {
      source = profileRaw.province && profileRaw.city ? "profile" : "missing";
      selectedRaw = profileRaw;
      location = resolveCanonicalLocation(profileRaw);
      if (fallback) {
        locationConflict =
          canonicalLocationKey(profileRaw.city, profileRaw.province) !==
          canonicalLocationKey(fallback.city, fallback.province);
      }
    } else if (fallback) {
      source = "imported";
      selectedRaw = fallback;
      location = resolveCanonicalLocation(fallback);
      locationConflict = fallback.conflict;
    } else {
      source = "missing";
      selectedRaw = null;
      location = resolveCanonicalLocation({});
    }

    const firstLinkedRow = linkedRows[0];
    const displayName = resolvePublicDisplayName({
      approvedNickname: profile.ingameNickname ?? firstLinkedRow?.nickname,
      plpUsername: profile.plpUsername,
      displayName: profile.displayName,
      legacyDisplayName: profile.name ?? firstLinkedRow?.name,
    });

    const latestSourceUpdatedAt = Math.max(
      profile.updatedAt ?? 0,
      ...linkedRows.map((row) => row.updatedAt ?? 0),
    );

    resolvedMembers.push({
      profileId: String(profile._id),
      displayName,
      source,
      province: location.province ?? selectedRaw?.province ?? null,
      provinceKey: location.provinceId ?? null,
      city: location.city ?? selectedRaw?.city ?? null,
      cityKey: location.locationId ?? null,
      provinceId: location.provinceId ?? null,
      cityId: location.cityId ?? null,
      locationId: location.locationId ?? null,
      entityType: location.entityType ?? null,
      latitude: location.lat ?? null,
      longitude: location.lng ?? null,
      locationStatus: location.status,
      locationReason: location.reason,
      profileHasDomicile,
      locationConflict,
      latestSourceUpdatedAt,
    });
  }

  // Geographic aggregates — one bucket per canonical province/city key.
  const provinceMap = new Map<
    string,
    {
      provinceId: string;
      province: string | null;
      count: number;
      cities: Map<
        string,
        {
          cityId: string;
          locationId: string;
          city: string | null;
          count: number;
          members: string[];
          entityType: "kota" | "kabupaten";
          lat: number;
          lng: number;
        }
      >;
    }
  >();
  let mappableMemberCount = 0;
  let profileLocationCount = 0;
  let importedFallbackCount = 0;
  let missingLocationCount = 0;
  let rawOnlyLocationCount = 0;
  let unresolvedLocationCount = 0;
  let coordinateFailureCount = 0;
  let conflictCount = 0;
  let latestSourceUpdatedAt = 0;

  for (const member of resolvedMembers) {
    latestSourceUpdatedAt = Math.max(latestSourceUpdatedAt, member.latestSourceUpdatedAt);
    if (member.locationConflict) conflictCount += 1;
    if (member.locationStatus !== "mappable") {
      if (member.locationStatus === "missing" || member.locationStatus === "partial") {
        if (member.profileHasDomicile) rawOnlyLocationCount += 1;
        else missingLocationCount += 1;
      } else {
        unresolvedLocationCount += 1;
        if (member.locationStatus === "unmappable_coordinate") coordinateFailureCount += 1;
      }
      continue;
    }
    if (member.source === "profile") profileLocationCount += 1;
    else if (member.source === "imported") importedFallbackCount += 1;
    mappableMemberCount += 1;

    const provinceKey = member.provinceId!;
    let bucket = provinceMap.get(provinceKey);
    if (!bucket) {
      bucket = { provinceId: provinceKey, province: member.province, count: 0, cities: new Map() };
      provinceMap.set(provinceKey, bucket);
    }
    bucket.count += 1;
    if (member.city && member.locationId && member.cityId && member.entityType && member.latitude !== null && member.longitude !== null) {
      const city = bucket.cities.get(member.locationId) ?? {
        cityId: member.cityId,
        locationId: member.locationId,
        city: member.city,
        count: 0,
        members: [],
        entityType: member.entityType,
        lat: member.latitude,
        lng: member.longitude,
      };
      city.count += 1;
      city.members.push(member.displayName);
      bucket.cities.set(member.locationId, city);
    }
  }

  const provinces = [...provinceMap.values()]
    .map((bucket) => ({
      provinceId: bucket.provinceId,
      province: bucket.province,
      count: bucket.count,
      cities: [...bucket.cities.values()].sort(
        (left, right) => right.count - left.count || String(left.city).localeCompare(String(right.city)),
      ),
    }))
    .sort((left, right) => right.count - left.count || String(left.province).localeCompare(String(right.province)));

  const verifiedMemberCount = resolvedMembers.length;

  return {
    version: CENSUS_VERSION,
    generatedAt,
    latestSourceUpdatedAt,
    sourceFingerprint: buildSourceFingerprint(resolvedMembers),
    signedUserCount,
    profileCount,
    verifiedMemberCount,
    mappableMemberCount,
    missingLocationCount,
    rawOnlyLocationCount,
    unresolvedLocationCount,
    coordinateFailureCount,
    profileLocationCount,
    importedFallbackCount,
    conflictCount,
    signedUsersWithoutProfile: signedUserCount - signedUsersWithProfile,
    profilesWithoutSignedUserLink: input.profiles.filter(
      (profile) => !signedClerkIds.has(profile.clerkUserId),
    ).length,
    excludedPendingCount,
    excludedNeedsReviewCount,
    excludedRejectedCount,
    excludedBannedCount,
    excludedBlockedCount,
    excludedUnclassifiedCount,
    totalCities: provinces.reduce((count, province) => count + province.cities.length, 0),
    totalProvinces: provinces.length,
    provinces,
    resolvedMembers,
  };
}

// ---------------------------------------------------------------------------
// Convex read path
// ---------------------------------------------------------------------------

export async function getCanonicalCommunityCensus(
  ctx: QueryCtx | MutationCtx,
  generatedAt = Date.now(),
) {
  const [signedUsers, profiles, memberRows] = await Promise.all([
    ctx.db.query("signedUsers").collect(),
    ctx.db.query("profiles").collect(),
    ctx.db.query("memberDatabaseRows").take(MAX_SCAN),
  ]);
  return buildCanonicalCommunityCensus({
    signedUsers: signedUsers as CensusSignedUserInput[],
    profiles: profiles.filter((profile) => !profile.membershipDeletedAt) as CensusProfileInput[],
    memberRows: memberRows.map((row) => ({ ...row, id: String(row._id) })) as CensusMemberRowInput[],
    generatedAt,
  });
}

/** Public-safe census summary — aggregates only, never member-level data. */
export function censusSummary(census: CommunityCensus) {
  return {
    sourceVersion: census.version,
    generatedAt: census.generatedAt,
    latestSourceUpdatedAt: census.latestSourceUpdatedAt,
    sourceFingerprint: census.sourceFingerprint,
    signedUserCount: census.signedUserCount,
    profileCount: census.profileCount,
    verifiedMemberCount: census.verifiedMemberCount,
    mappableMemberCount: census.mappableMemberCount,
    missingLocationCount: census.missingLocationCount,
    rawOnlyLocationCount: census.rawOnlyLocationCount,
    unresolvedLocationCount: census.unresolvedLocationCount,
    coordinateFailureCount: census.coordinateFailureCount,
    profileLocationCount: census.profileLocationCount,
    importedFallbackCount: census.importedFallbackCount,
    conflictCount: census.conflictCount,
    signedUsersWithoutProfile: census.signedUsersWithoutProfile,
    profilesWithoutSignedUserLink: census.profilesWithoutSignedUserLink,
    excludedPendingCount: census.excludedPendingCount,
    excludedNeedsReviewCount: census.excludedNeedsReviewCount,
    excludedRejectedCount: census.excludedRejectedCount,
    excludedBannedCount: census.excludedBannedCount,
    excludedBlockedCount: census.excludedBlockedCount,
    excludedUnclassifiedCount: census.excludedUnclassifiedCount,
    totalCities: census.totalCities,
    totalProvinces: census.totalProvinces,
    locationDiagnostics: censusLocationDiagnostics(census),
    provinces: census.provinces.map((p) => ({
      provinceId: p.provinceId,
      province: p.province,
      count: p.count,
      cities: p.cities.map((c) => ({
        cityId: c.cityId,
        locationId: c.locationId,
        city: c.city,
        count: c.count,
        entityType: c.entityType,
        lat: c.lat,
        lng: c.lng,
      })),
    })),
  };
}

/** Aggregate-only diagnostics for Superadmin/admin data-quality review. */
export function censusLocationDiagnostics(census: CommunityCensus): CensusLocationDiagnostic[] {
  const groups = new Map<string, CensusLocationDiagnostic>();
  for (const member of census.resolvedMembers) {
    if (member.locationStatus === "mappable" && !member.locationConflict) continue;
    const status = member.locationConflict ? "conflict" : member.locationStatus;
    const key = `${status}|${member.locationReason ?? ""}|${member.province ?? ""}|${member.city ?? ""}`;
    const current = groups.get(key);
    if (current) current.count += 1;
    else {
      groups.set(key, {
        status,
        reason: member.locationReason,
        province: member.province,
        city: member.city,
        count: 1,
      });
    }
  }
  return [...groups.values()].sort(
    (left, right) => right.count - left.count || left.status.localeCompare(right.status),
  );
}

/** Public map read model. It contains only canonical aggregates and their
 * validated centroids; member names stay behind getCityMembers. */
export function censusMapSummary(census: CommunityCensus) {
  return {
    sourceVersion: census.version,
    sourceFingerprint: census.sourceFingerprint,
    generatedAt: census.generatedAt,
    latestSourceUpdatedAt: census.latestSourceUpdatedAt,
    totalMembers: census.mappableMemberCount,
    totalCities: census.totalCities,
    totalProvinces: census.totalProvinces,
    verifiedMemberCount: census.verifiedMemberCount,
    missingLocationCount: census.missingLocationCount,
    rawOnlyLocationCount: census.rawOnlyLocationCount,
    unresolvedLocationCount: census.unresolvedLocationCount,
    cities: census.provinces.flatMap((province) =>
      province.cities.map((city) => ({
        cityId: city.cityId,
        locationId: city.locationId,
        city: city.city!,
        provinceId: province.provinceId,
        province: province.province!,
        count: city.count,
        lat: city.lat,
        lng: city.lng,
        resolved: true,
        approx: false,
        members: [],
      })),
    ),
    provinces: census.provinces.map((province) => ({
      provinceId: province.provinceId,
      province: province.province!,
      count: province.count,
    })),
  };
}

/** Safe member snapshot rows projected for member-level drilldown queries. */
export function censusSnapshotMemberRows(census: CommunityCensus) {
  return census.resolvedMembers
    .filter((m) => m.locationStatus === "mappable" && m.city !== null && m.province !== null)
    .map((m) => ({
      name: m.displayName,
      city: m.city!,
      province: m.province!,
      cityKey: m.cityKey!,
      provinceKey: m.provinceKey!,
      cityId: m.cityId!,
      provinceId: m.provinceId!,
      locationId: m.locationId!,
    }));
}
