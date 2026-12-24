import { ConvexError, v } from "convex/values";
import { mutation, query, type QueryCtx, type MutationCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import { toAdminDistributionSnapshot, toPublicDistributionSnapshot } from "./dataStrip";
import {
  CENSUS_VERSION,
  censusSummary,
  censusSnapshotMemberRows,
  getCanonicalCommunityCensus,
  type CommunityCensus,
} from "./communityCensus";
import { canonicalLocationKey } from "./canonicalLocation";

type SnapshotRow = Record<string, unknown> & {
  _id: import("./_generated/dataModel").Id<"distributionSnapshots">;
  status: string;
  uploadedAt: number;
  data: string;
  members?: string;
  totalCities?: number;
  totalProvinces?: number;
  generatedAt?: number;
  publishedAt?: number;
  sourceMemberCount?: number;
  sourceUpdatedAt?: number;
  sourceVersion?: string;
  sourceFingerprint?: string;
  verifiedMemberCount?: number;
  mappableMemberCount?: number;
  signedUserCount?: number;
  profileCount?: number;
  missingLocationCount?: number;
  unresolvedLocationCount?: number;
  coordinateFailureCount?: number;
};

async function activeRows(ctx: QueryCtx | MutationCtx) {
  return await ctx.db
    .query("distributionSnapshots")
    .withIndex("by_status", (q) => q.eq("status", "active"))
    .collect();
}

function sortTime(row: SnapshotRow) {
  return row.publishedAt ?? row.generatedAt ?? row.uploadedAt;
}

/** A snapshot is fresh only when it was generated from the same canonical
 *  census contract AND still matches the live verified population. Legacy
 *  rows (no census sourceVersion) report "unknown" — we never claim they
 *  derive from verified profiles without evidence. */
function freshnessStatus(row: SnapshotRow, census: CommunityCensus) {
  if (row.sourceVersion !== CENSUS_VERSION || row.sourceFingerprint === undefined) {
    return "unknown";
  }
  return row.sourceFingerprint === census.sourceFingerprint ? "fresh" : "outdated";
}

function censusSnapshotData(census: CommunityCensus) {
  return JSON.stringify({
    cities: census.provinces.flatMap((province) =>
      province.cities.map((city) => ({
        cityId: city.cityId,
        locationId: city.locationId,
        city: city.city,
        province: province.province,
        provinceId: province.provinceId,
        count: city.count,
        entityType: city.entityType,
        lat: city.lat,
        lng: city.lng,
        resolved: true,
      })),
    ),
    provinces: census.provinces.map((province) => ({
      provinceId: province.provinceId,
      province: province.province,
      count: province.count,
    })),
  });
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export const getActive = query({
  args: {},
  handler: async (ctx) => {
    const rows = (await activeRows(ctx)) as SnapshotRow[];
    rows.sort((a, b) => sortTime(b) - sortTime(a));
    if (!rows[0]) return null;
    const census = await getCanonicalCommunityCensus(ctx);
    return {
      ...toPublicDistributionSnapshot(rows[0]),
      freshnessStatus: freshnessStatus(rows[0], census),
    };
  },
});

export const listAll = query({
  args: {},
  handler: async (ctx) => {
    const rows = ((await ctx.db.query("distributionSnapshots").collect()) as SnapshotRow[]).filter(
      (row) => row.status !== "draft",
    );
    rows.sort((a, b) => sortTime(b) - sortTime(a));
    return rows.map(toPublicDistributionSnapshot);
  },
});

export const listAdmin = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdminCapability(ctx, adminToken, "analytics");
    const [rows, census] = await Promise.all([
      ctx.db.query("distributionSnapshots").collect() as Promise<SnapshotRow[]>,
      getCanonicalCommunityCensus(ctx),
    ]);
    rows.sort((a, b) => sortTime(b) - sortTime(a));
    return rows.map((row) => {
      // Deltas only make sense when comparing the same metric. Census rows
      // store the full breakdown; legacy rows cannot produce a comparable
      // delta and report null instead of a fabricated 0.
      const comparable =
        row.sourceVersion === CENSUS_VERSION &&
        row.mappableMemberCount !== undefined &&
        row.verifiedMemberCount !== undefined;
      return {
        ...toAdminDistributionSnapshot(row),
        liveSignedUserCount: census.signedUserCount,
        liveProfileCount: census.profileCount,
        liveVerifiedMembers: census.verifiedMemberCount,
        liveMappableMembers: census.mappableMemberCount,
        deltaVerifiedMembers: comparable ? census.verifiedMemberCount - row.verifiedMemberCount! : null,
        deltaMappableMembers: comparable ? census.mappableMemberCount - row.mappableMemberCount! : null,
        deltaCities:
          comparable && row.totalCities !== undefined ? census.totalCities - row.totalCities : null,
        deltaProvinces:
          comparable && row.totalProvinces !== undefined
            ? census.totalProvinces - row.totalProvinces
            : null,
        deltaMissingLocation:
          comparable && row.missingLocationCount !== undefined
            ? census.missingLocationCount - row.missingLocationCount
            : null,
        freshnessStatus: freshnessStatus(row, census),
      };
    });
  },
});

/** Live census preview for the Community Analytics page — aggregates only,
 *  never member-level rows. */
export const getLiveCensus = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdminCapability(ctx, adminToken, "analytics");
    const census = await getCanonicalCommunityCensus(ctx);
    return censusSummary(census);
  },
});

export const getCityMembers = query({
  args: {
    datasetId: v.optional(v.id("distributionSnapshots")),
    cityKey: v.string(),
    provinceKey: v.optional(v.string()),
    locationId: v.optional(v.string()),
  },
  handler: async (ctx, { datasetId, cityKey, provinceKey, locationId }) => {
    if (!datasetId) {
      const census = await getCanonicalCommunityCensus(ctx);
      const targetLocationId = locationId ?? (
        cityKey.includes(":") ? cityKey : canonicalLocationKey(cityKey, provinceKey)
      );
      let members = census.resolvedMembers.filter(
        (member) => member.locationStatus === "mappable" && member.locationId === targetLocationId,
      );
      if (members.length === 0 && !provinceKey && !locationId) {
        const cityNorm = cityKey.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
        members = census.resolvedMembers.filter(
          (member) =>
            member.locationStatus === "mappable" &&
            member.city?.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim() === cityNorm,
        );
      }
      const first = members[0];
      return {
        status: members.length > 0 ? "complete" : "zero_members",
        city: first?.city ?? cityKey,
        province: first?.province ?? provinceKey ?? "Unknown",
        aggregateCount: members.length,
        members: members.map((member) => member.displayName),
        visibleMemberCount: members.length,
        unresolvedMemberCount: 0,
        consistencyStatus: members.length > 0 ? "complete" : "zero_members",
        snapshotVersion: census.version,
        sourceFingerprint: census.sourceFingerprint,
      };
    }

    let snapshotRow: SnapshotRow | null = null;
    snapshotRow = (await ctx.db.get(datasetId)) as SnapshotRow | null;

    if (!snapshotRow) {
      return {
        city: cityKey,
        province: "Unknown",
        aggregateCount: 0,
        members: [],
        visibleMemberCount: 0,
        unresolvedMemberCount: 0,
        consistencyStatus: "zero_members",
        snapshotVersion: undefined,
      };
    }

    const targetLocationId = locationId ?? (cityKey.includes(":") ? cityKey : canonicalLocationKey(cityKey, provinceKey));
    const keyNorm = cityKey.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
    const provinceNorm = provinceKey?.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

    let cityLabel = cityKey;
    let provinceLabel = "Unknown";
    let aggregateCount = 0;
    try {
      const parsedData = JSON.parse(snapshotRow.data);
      if (parsedData && Array.isArray(parsedData.cities)) {
        const matches = parsedData.cities.filter((c: any) => {
          const k = String(c.city).normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
          const province = String(c.province)
            .normalize("NFKC")
            .toLowerCase()
            .replace(/\s+/g, " ")
            .trim();
          return (
            (c.locationId === targetLocationId || (k === keyNorm && (!provinceNorm || province === provinceNorm)))
          );
        });
        if (matches[0]) {
          cityLabel = matches[0].city;
          provinceLabel = matches.length === 1 ? matches[0].province : "Multiple provinces";
          aggregateCount = matches.reduce(
            (sum: number, matched: any) =>
              sum + (typeof matched.count === "number" ? matched.count : 0),
            0,
          );
        }
      }
    } catch {
      // fail-safe fallback
    }

    if (!snapshotRow.members) {
      return {
        status: "legacy_unavailable",
        city: cityLabel,
        province: provinceLabel,
        aggregateCount,
        members: [],
        visibleMemberCount: 0,
        unresolvedMemberCount: aggregateCount,
        consistencyStatus: "legacy_unavailable",
        snapshotVersion: snapshotRow.sourceVersion,
      };
    }

    let memberRows: Array<{
      name: string;
      city: string;
      province: string;
      cityKey?: string;
      provinceKey?: string;
      locationId?: string;
    }> = [];
    let memberProjectionValid = true;
    try {
      const parsed = JSON.parse(snapshotRow.members);
      memberProjectionValid = Array.isArray(parsed);
      if (memberProjectionValid) memberRows = parsed;
    } catch {
      memberProjectionValid = false;
    }

    const cityMemberRows = memberRows.filter((m) => {
      const k = m.locationId ?? m.cityKey ?? (m.city ? m.city.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim() : "");
      const rawCity = m.city
        ? m.city.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim()
        : "";
      const province = m.provinceKey ?? m.province;
      const exactLocationMatch = m.locationId === targetLocationId;
      const provinceMatch =
        !provinceNorm ||
        province.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim() === provinceNorm ||
        (m.locationId?.split(":")[0] ?? "").toLowerCase() === provinceNorm;
      return (
        (exactLocationMatch || k === targetLocationId || k === keyNorm || rawCity === keyNorm) &&
        (exactLocationMatch || provinceMatch)
      );
    });
    const visibleNames = cityMemberRows.map((m) => m.name).filter(Boolean);
    if (cityMemberRows[0]) {
      if (cityMemberRows[0].city) cityLabel = cityMemberRows[0].city;
      if (cityMemberRows[0].province) provinceLabel = cityMemberRows[0].province;
    }

    const visibleMemberCount = visibleNames.length;
    const unresolvedMemberCount = Math.max(0, aggregateCount - visibleMemberCount);
    const consistencyStatus =
      !memberProjectionValid || aggregateCount !== visibleMemberCount + unresolvedMemberCount
        ? "corrupt"
        : aggregateCount === 0
          ? "zero_members"
          : unresolvedMemberCount > 0
            ? "partial_identity"
            : "complete";

    return {
      status: consistencyStatus,
      city: cityLabel,
      province: provinceLabel,
      aggregateCount,
      members: visibleNames,
      visibleMemberCount,
      unresolvedMemberCount,
      consistencyStatus,
      snapshotVersion: snapshotRow.sourceVersion,
    };
  },
});

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export const generate = mutation({
  args: {
    adminToken: v.string(),
    name: v.string(),
    uploadedBy: v.optional(v.string()),
  },
  handler: async (ctx, { adminToken, name, uploadedBy }) => {
    const { session } = await requireAdminCapability(ctx, adminToken, "analytics");
    void uploadedBy; // actor is always server-derived from the admin session
    const now = Date.now();
    const census = await getCanonicalCommunityCensus(ctx, now);
    const actor = session.label ?? "admin";
    const title = name.trim() || "Canonical Community Census";

    // Idempotent generation: a draft with the same title AND identical source
    // fingerprint already exists → return it. A changed source legitimately
    // creates a new revision; the fingerprint makes retries safe.
    const existingDraft = await ctx.db
      .query("distributionSnapshots")
      .withIndex("by_status", (q) => q.eq("status", "draft"))
      .collect();
    const match = existingDraft.find(
      (row) => row.name === title && row.sourceFingerprint === census.sourceFingerprint,
    );
    if (match) return { id: match._id, created: false };

    const id = await ctx.db.insert("distributionSnapshots", {
      name: title,
      status: "draft",
      uploadedBy: actor,
      uploadedAt: now,
      totalMembers: census.mappableMemberCount,
      totalCities: census.totalCities,
      totalProvinces: census.totalProvinces,
      coverage: census.verifiedMemberCount
        ? Number(((census.mappableMemberCount / census.verifiedMemberCount) * 100).toFixed(2))
        : 0,
      data: censusSnapshotData(census),
      generatedAt: now,
      sourceMemberCount: census.verifiedMemberCount,
      sourceUpdatedAt: census.latestSourceUpdatedAt,
      unknownLocationCount: census.missingLocationCount,
      sourceVersion: census.version,
      sourceFingerprint: census.sourceFingerprint,
      generatedBy: actor,
      signedUserCount: census.signedUserCount,
      profileCount: census.profileCount,
      verifiedMemberCount: census.verifiedMemberCount,
      mappableMemberCount: census.mappableMemberCount,
      missingLocationCount: census.missingLocationCount,
      unresolvedLocationCount: census.unresolvedLocationCount,
      coordinateFailureCount: census.coordinateFailureCount,
      rawOnlyLocationCount: census.rawOnlyLocationCount,
      profileLocationCount: census.profileLocationCount,
      importedFallbackCount: census.importedFallbackCount,
      conflictCount: census.conflictCount,
      excludedPendingCount: census.excludedPendingCount,
      excludedNeedsReviewCount: census.excludedNeedsReviewCount,
      excludedRejectedCount: census.excludedRejectedCount,
      excludedBannedCount: census.excludedBannedCount,
      excludedBlockedCount: census.excludedBlockedCount,
      excludedUnclassifiedCount: census.excludedUnclassifiedCount,
      sourceDiagnostics: JSON.stringify({
        signedUsersWithoutProfile: census.signedUsersWithoutProfile,
        profilesWithoutSignedUserLink: census.profilesWithoutSignedUserLink,
        profileLocations: census.profileLocationCount,
        importedLocations: census.importedFallbackCount,
        rawOnlyLocations: census.rawOnlyLocationCount,
        missingLocations: census.missingLocationCount,
        unresolvedLocations: census.unresolvedLocationCount,
        coordinateFailures: census.coordinateFailureCount,
        conflicts: census.conflictCount,
        excludedPending: census.excludedPendingCount,
        excludedNeedsReview: census.excludedNeedsReviewCount,
        excludedRejected: census.excludedRejectedCount,
        excludedBanned: census.excludedBannedCount,
        excludedBlocked: census.excludedBlockedCount,
        excludedUnclassified: census.excludedUnclassifiedCount,
      }),
      createdAt: now,
    });
    return { id, created: true };
  },
});

export const repairActiveSnapshotMembers = mutation({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdminCapability(ctx, adminToken, "analytics");
    const active = await activeRows(ctx);
    if (active.length === 0) return { repaired: false, reason: "No active snapshot" };

    const census = await getCanonicalCommunityCensus(ctx);
    if (
      active.some(
        (row) =>
          row.sourceVersion !== CENSUS_VERSION ||
          row.sourceFingerprint !== census.sourceFingerprint,
      )
    ) {
      throw new ConvexError(
        "Snapshot aktif tidak sesuai dengan census terbaru. Generate dan publish snapshot baru.",
      );
    }
    const memberRows = censusSnapshotMemberRows(census);
    const membersJson = JSON.stringify(memberRows);

    let count = 0;
    for (const row of active) {
      if (!row.members) {
        await ctx.db.patch(row._id, { members: membersJson });
        count++;
      }
    }
    return { repaired: true, count };
  },
});

export const publishGenerated = mutation({
  args: { adminToken: v.string(), id: v.id("distributionSnapshots") },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdminCapability(ctx, adminToken, "analytics");
    const target = await ctx.db.get(id);
    if (!target) {
      throw new ConvexError("Snapshot draft tidak ditemukan.");
    }
    if (target.status === "active") return null;
    if (target.status !== "draft") throw new ConvexError("Snapshot draft tidak ditemukan.");
    // Publish validation: the selected draft must be a consistent census
    // snapshot. Legacy/corrupt rows are rejected instead of being promoted.
    // Publishing uses the immutable draft the admin chose — it never
    // regenerates and never requires the draft to equal live.
    const comparable = target.sourceVersion === CENSUS_VERSION;
    if (comparable) {
      const verified = target.verifiedMemberCount as number | undefined;
      const mappable = target.mappableMemberCount as number | undefined;
      if (verified === undefined || mappable === undefined) {
        throw new ConvexError("Snapshot draft tidak valid: metrik census tidak lengkap.");
      }
      if (verified < 0 || mappable < 0 || mappable > verified) {
        throw new ConvexError("Snapshot draft tidak valid: agregat census inkonsisten.");
      }
      const parsed = parseSnapshotData(target.data);
      if (
        !parsed ||
        target.totalCities !== parsed.cities.length ||
        target.totalProvinces !== parsed.provinces.length
      ) {
        throw new ConvexError("Snapshot draft tidak valid: agregat lokasi tidak konsisten.");
      }
    }
    const census = await getCanonicalCommunityCensus(ctx);
    if (target.sourceFingerprint !== census.sourceFingerprint) {
      throw new ConvexError("Draft sudah tidak sesuai dengan census terbaru. Generate draft baru.");
    }
    const membersJson = JSON.stringify(censusSnapshotMemberRows(census));

    for (const row of await activeRows(ctx)) {
      await ctx.db.patch(row._id, { status: "archived" });
    }
    await ctx.db.patch(id, { status: "active", publishedAt: Date.now(), members: membersJson });
    return null;
  },
});

function parseSnapshotData(value: string | undefined): { cities: unknown[]; provinces: unknown[] } | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    if (
      parsed &&
      Array.isArray(parsed.cities) &&
      Array.isArray(parsed.provinces)
    ) {
      return { cities: parsed.cities, provinces: parsed.provinces };
    }
  } catch {
    return null;
  }
  return null;
}

export const archive = mutation({
  args: { adminToken: v.string(), id: v.id("distributionSnapshots") },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdminCapability(ctx, adminToken, "analytics");
    if (!(await ctx.db.get(id))) throw new ConvexError("Snapshot sudah tidak ada.");
    await ctx.db.patch(id, { status: "archived" });
    return null;
  },
});
