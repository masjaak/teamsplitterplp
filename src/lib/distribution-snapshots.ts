// Frontend wrappers around the Convex `distributionSnapshots` module.
import { anyApi } from "convex/server";
import { getConvexClient } from "./convex";
import { adminMutation } from "./admin-auth";
import type { CityData } from "@/services/locationAggregator";
import type { ProvinceData } from "@/services/provinceAggregator";

const api = anyApi;

export interface SnapshotData {
  cities: CityData[];
  provinces: ProvinceData[];
}

export interface DistributionSnapshot {
  id: string;
  name: string;
  status: "draft" | "active" | "archived";
  uploadedBy: string;
  uploadedAt: number;
  totalMembers: number;
  totalCities: number;
  totalProvinces: number;
  coverage: number;
  generatedAt?: number;
  publishedAt?: number;
  sourceMemberCount?: number;
  freshnessStatus?: "fresh" | "outdated" | "unknown";
  sourceVersion?: string;
  sourceFingerprint?: string;
  generatedBy?: string;
  signedUserCount?: number;
  profileCount?: number;
  verifiedMemberCount?: number;
  mappableMemberCount?: number;
  missingLocationCount?: number;
  rawOnlyLocationCount?: number;
  profileLocationCount?: number;
  importedFallbackCount?: number;
  conflictCount?: number;
  data: SnapshotData;
  /** Parsed raw rows. Set when the snapshot was published with the
   *  long-term refactor in place; null on legacy snapshots. The
   *  dashboard prefers re-aggregating from this when present so
   *  alias / lookup improvements apply without an admin re-upload. */
  members: import("@/services/excelParser").MemberRow[] | null;
}

export interface SnapshotRow {
  _id: string;
  name: string;
  status: string;
  uploadedBy: string;
  uploadedAt: number;
  totalMembers: number;
  totalCities: number;
  totalProvinces: number;
  coverage: number;
  data: string;
  generatedAt?: number;
  publishedAt?: number;
  sourceMemberCount?: number;
  sourceUpdatedAt?: number;
  unknownLocationCount?: number;
  sourceDiagnostics?: string;
  sourceVersion?: string;
  sourceFingerprint?: string;
  generatedBy?: string;
  signedUserCount?: number;
  profileCount?: number;
  verifiedMemberCount?: number;
  mappableMemberCount?: number;
  missingLocationCount?: number;
  rawOnlyLocationCount?: number;
  profileLocationCount?: number;
  importedFallbackCount?: number;
  conflictCount?: number;
  excludedPendingCount?: number;
  excludedNeedsReviewCount?: number;
  excludedRejectedCount?: number;
  excludedBannedCount?: number;
  excludedBlockedCount?: number;
  excludedUnclassifiedCount?: number;
  liveSignedUserCount?: number;
  liveProfileCount?: number;
  liveVerifiedMembers?: number;
  liveMappableMembers?: number;
  deltaVerifiedMembers?: number | null;
  deltaMappableMembers?: number | null;
  deltaCities?: number | null;
  deltaProvinces?: number | null;
  deltaMissingLocation?: number | null;
  freshnessStatus?: "fresh" | "outdated" | "unknown";
  /** Raw members JSON, populated for snapshots published with the
   *  long-term refactor in place. Legacy snapshots leave this
   *  undefined and the dashboard falls back to the cached `data`. */
  members?: string;
}

export function rowToSnapshot(r: SnapshotRow): DistributionSnapshot {
  // Parse raw members defensively: a corrupt/old payload should fall
  // through to the cached `data` blob rather than crash the page.
  type Member = import("@/services/excelParser").MemberRow;
  let members: Member[] | null = null;
  if (typeof r.members === "string" && r.members.length > 0) {
    try {
      const parsed = JSON.parse(r.members);
      if (Array.isArray(parsed)) members = parsed as Member[];
    } catch {
      members = null;
    }
  }
  let data: SnapshotData = { cities: [], provinces: [] };
  try {
    const parsed = JSON.parse(r.data);
    if (parsed && Array.isArray(parsed.cities) && Array.isArray(parsed.provinces)) {
      data = {
        cities: (parsed.cities as Array<Omit<CityData, "members">>).map((city) => ({
          ...city,
          members: [],
        })),
        provinces: parsed.provinces as ProvinceData[],
      };
    }
  } catch {
    data = { cities: [], provinces: [] };
  }
  return {
    id: r._id,
    name: r.name,
    status: r.status === "active" || r.status === "draft" ? r.status : "archived",
    uploadedBy: r.uploadedBy,
    uploadedAt: r.uploadedAt,
    totalMembers: r.totalMembers,
    totalCities: r.totalCities,
    totalProvinces: r.totalProvinces,
    coverage: r.coverage,
    generatedAt: r.generatedAt,
    publishedAt: r.publishedAt,
    sourceMemberCount: r.sourceMemberCount,
    freshnessStatus: r.freshnessStatus,
    sourceVersion: r.sourceVersion,
    sourceFingerprint: r.sourceFingerprint,
    generatedBy: r.generatedBy,
    signedUserCount: r.signedUserCount,
    profileCount: r.profileCount,
    verifiedMemberCount: r.verifiedMemberCount,
    mappableMemberCount: r.mappableMemberCount,
    missingLocationCount: r.missingLocationCount,
    rawOnlyLocationCount: r.rawOnlyLocationCount,
    profileLocationCount: r.profileLocationCount,
    importedFallbackCount: r.importedFallbackCount,
    conflictCount: r.conflictCount,
    data,
    members,
  };
}

function client() {
  const c = getConvexClient();
  if (!c) throw new Error("Missing Convex environment variable: VITE_CONVEX_URL");
  return c;
}

export interface PublishInput {
  name: string;
  uploadedBy: string;
  totalMembers: number;
  totalCities: number;
  totalProvinces: number;
  coverage: number;
  data: SnapshotData;
  /** Raw parsed members. Stored alongside `data` so the public
   *  dashboard can re-aggregate live with the latest alias /
   *  province logic — no re-upload needed when the lookup tables
   *  improve. */
  members?: import("@/services/excelParser").MemberRow[];
}

export async function publishSnapshot(input: PublishInput): Promise<string> {
  const { data, members, ...rest } = input;
  return await adminMutation<Record<string, unknown>, string>(
    api.distributionSnapshots.publish,
    {
      ...rest,
      data: JSON.stringify(data),
      ...(members ? { members: JSON.stringify(members) } : {}),
    },
  );
}

export async function generateSnapshot(
  name: string,
): Promise<{ id: string; created: boolean }> {
  return await adminMutation(api.distributionSnapshots.generate, { name });
}

export async function publishGeneratedSnapshot(id: string): Promise<void> {
  await adminMutation(api.distributionSnapshots.publishGenerated, { id });
}

export async function archiveSnapshot(id: string): Promise<void> {
  await adminMutation(api.distributionSnapshots.archive, { id });
}

export async function activateSnapshot(id: string): Promise<void> {
  await adminMutation(api.distributionSnapshots.setActive, { id });
}

export async function deleteSnapshot(id: string): Promise<void> {
  await adminMutation(api.distributionSnapshots.remove, { id });
}
