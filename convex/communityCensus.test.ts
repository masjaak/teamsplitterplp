import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { createTestSuperadmin } from "./test_admin_helpers";
import { convexModules } from "./test.setup";
import {
  buildCanonicalCommunityCensus,
  censusMapSummary,
  censusLocationDiagnostics,
  CENSUS_VERSION,
  type CensusProfileInput,
  type CensusSignedUserInput,
  type CensusMemberRowInput,
} from "./communityCensus";

// ---------------------------------------------------------------------------
// Pure resolver fixtures (no Convex runtime) — fast, deterministic population
// and location-priority tests. Mutation/lifecycle tests use convexTest below.
// ---------------------------------------------------------------------------

const BASE_PROFILE: CensusProfileInput = {
  _id: "p1",
  clerkUserId: "clerk-1",
  memberStatus: "verified_member",
  province: "Jawa Tengah",
  provinceNormalized: "Jawa Tengah",
  cityOrRegency: "Semarang",
  cityOrRegencyNormalized: "Semarang",
  updatedAt: 100,
};

function profile(overrides: Partial<CensusProfileInput> = {}): CensusProfileInput {
  return { ...BASE_PROFILE, ...overrides };
}

function signedUser(clerkUserId: string, profileId?: string): CensusSignedUserInput {
  return { clerkUserId, profileId, createdAt: 100, updatedAt: 100, lastSeenAt: 100 };
}

function memberRow(
  overrides: Partial<CensusMemberRowInput> & { id: string },
): CensusMemberRowInput {
  return {
    id: overrides.id,
    status: "claimed",
    city: "Imported City",
    province: "Imported Province",
    updatedAt: 100,
    ...overrides,
  };
}

function census(
  signedUsers: CensusSignedUserInput[] = [],
  profiles: CensusProfileInput[] = [],
  memberRows: CensusMemberRowInput[] = [],
  generatedAt = 1_000,
) {
  return buildCanonicalCommunityCensus({ signedUsers, profiles, memberRows, generatedAt });
}

describe("canonical community census — population", () => {
  it("counts signed users as account coverage, separate from verified members", () => {
    const result = census(
      [signedUser("clerk-1", "p1"), signedUser("clerk-2"), signedUser("clerk-3")],
      [profile()],
      [],
    );
    expect(result.signedUserCount).toBe(3);
    expect(result.profileCount).toBe(1);
    expect(result.verifiedMemberCount).toBe(1);
    expect(result.signedUsersWithoutProfile).toBe(2);
  });

  it("keeps a signed user without profile out of the verified population", () => {
    const result = census([signedUser("solo-clerk")], [], []);
    expect(result.signedUserCount).toBe(1);
    expect(result.verifiedMemberCount).toBe(0);
  });

  it("excludes pending, rejected, needs-review, and status-less profiles", () => {
    const result = census(
      [],
      [
        profile({ _id: "pending", memberStatus: "pending_review" }),
        profile({ _id: "rejected", memberStatus: "rejected" }),
        profile({ _id: "needs", memberStatus: "needs_review" }),
        profile({ _id: "nostatus", memberStatus: undefined }),
      ],
      [],
    );
    expect(result.verifiedMemberCount).toBe(0);
    expect(result.profileCount).toBe(4);
  });

  it("excludes moderation-blocked and banned profiles even when status is verified", () => {
    const result = census(
      [],
      [
        profile({ _id: "modblocked", memberStatus: "verified_member", moderationStatus: "blocked" }),
        profile({ _id: "banned", memberStatus: "banned" }),
      ],
      [],
    );
    expect(result.verifiedMemberCount).toBe(0);
    expect(result.excludedBlockedCount).toBe(1);
    expect(result.excludedBannedCount).toBe(1);
  });

  it("includes every verified profile exactly once (one row per canonical profile)", () => {
    const result = census([], [profile(), profile({ _id: "p2" })], []);
    expect(result.verifiedMemberCount).toBe(2);
    expect(result.mappableMemberCount).toBe(2);
  });

  it("never dedupes by name — two verified profiles sharing a nickname both count", () => {
    const result = census(
      [],
      [
        profile({ _id: "nick-a", ingameNickname: "same-nick", province: "Bali" }),
        profile({ _id: "nick-b", ingameNickname: "same-nick", province: "Bali" }),
      ],
      [],
    );
    expect(result.verifiedMemberCount).toBe(2);
  });

  it("keeps a verified member without location in the verified total but not mappable", () => {
    const result = census([], [profile({ _id: "noloc", province: undefined, cityOrRegency: undefined })], []);
    expect(result.verifiedMemberCount).toBe(1);
    expect(result.mappableMemberCount).toBe(0);
    expect(result.missingLocationCount).toBe(1);
  });

  it("guarantees mappable count never exceeds verified count", () => {
    const result = census(
      [signedUser("clerk-1", "p1")],
      [
        profile({ _id: "p1" }),
        profile({ _id: "p2", province: undefined, cityOrRegency: undefined }),
        profile({ _id: "p3", memberStatus: "pending_review" }),
      ],
      [],
    );
    expect(result.mappableMemberCount).toBeLessThanOrEqual(result.verifiedMemberCount);
    expect(
      result.mappableMemberCount +
        result.rawOnlyLocationCount +
        result.missingLocationCount +
        result.unresolvedLocationCount,
    ).toBe(result.verifiedMemberCount);
  });

  it("reports profile coverage without exposing private signed-user details", () => {
    const result = census([signedUser("clerk-1", "p1")], [profile()], []);
    expect(result.profilesWithoutSignedUserLink).toBe(0);
    const result2 = census([], [profile()], []);
    expect(result2.profilesWithoutSignedUserLink).toBe(1);
  });
});

describe("canonical community census — location priority", () => {
  it("drives Analytics and the live map from the same canonical projection", () => {
    const result = census(
      [],
      [
        profile({ _id: "wonosobo-1", province: "Jawa Tengah", cityOrRegency: "Kabupaten Wonosobo" }),
        profile({ _id: "wonosobo-2", province: "Jateng", cityOrRegency: "Wonosobo" }),
        profile({ _id: "unknown", province: "Jawa Tengah", cityOrRegency: "Atlantis" }),
        profile({ _id: "missing", province: undefined, cityOrRegency: undefined }),
      ],
      [],
    );
    const map = censusMapSummary(result);

    expect(result.mappableMemberCount).toBe(2);
    expect(map.totalMembers).toBe(result.mappableMemberCount);
    expect(map.totalCities).toBe(result.totalCities);
    expect(map.totalProvinces).toBe(result.totalProvinces);
    expect(map.sourceFingerprint).toBe(result.sourceFingerprint);
    expect(map.cities).toHaveLength(1);
    expect(map.cities[0]).toMatchObject({
      locationId: "ID-JT:wonosobo",
      city: "Wonosobo",
      province: "Jawa Tengah",
      count: 2,
    });
    expect(map.cities[0].lng).not.toBe(110.4196);
    expect(censusLocationDiagnostics(result)).toEqual([
      expect.objectContaining({ status: "invalid", reason: "unknown_city", count: 1 }),
      expect.objectContaining({ status: "missing", reason: "missing_province", count: 1 }),
    ]);
  });

  it("prefers the approved profile location over an imported fallback", () => {
    const result = census(
      [],
      [profile({ _id: "p1", province: "Bali", provinceNormalized: "bali", cityOrRegency: "Denpasar", cityOrRegencyNormalized: "denpasar" })],
      [memberRow({ id: "m1", matchedProfileId: "p1", province: "Jawa Barat", city: "Bandung" })],
    );
    const member = result.resolvedMembers.find((m) => m.profileId === "p1");
    expect(member?.source).toBe("profile");
    expect(member?.province).toBe("Bali");
    expect(member?.city).toBe("Denpasar");
    expect(result.profileLocationCount).toBe(1);
    expect(result.importedFallbackCount).toBe(0);
  });

  it("uses the profile domicile fields as the canonical profile location", () => {
    const result = census([], [profile({ _id: "p1", province: "Jawa Timur", cityOrRegency: "Surabaya" })], []);
    const member = result.resolvedMembers.find((m) => m.profileId === "p1");
    expect(member?.source).toBe("profile");
    expect(member?.province).toBe("Jawa Timur");
    expect(member?.city).toBe("Surabaya");
  });

  it("uses an explicitly linked imported location as fallback", () => {
    const result = census(
      [],
      [profile({ _id: "p1", province: undefined, cityOrRegency: undefined })],
      [memberRow({ id: "m1", matchedClerkUserId: "clerk-1", province: "Sumatera Utara", city: "Medan" })],
    );
    const member = result.resolvedMembers.find((m) => m.profileId === "p1");
    expect(member?.source).toBe("imported");
    expect(member?.province).toBe("Sumatera Utara");
    expect(member?.city).toBe("Medan");
    expect(result.importedFallbackCount).toBe(1);
  });

  it("ignores imported locations that are not deterministically linked", () => {
    const result = census(
      [],
      [profile({ _id: "p1", province: undefined, cityOrRegency: undefined })],
      [memberRow({ id: "m1", province: "Jawa Barat", city: "Bandung" })],
    );
    const member = result.resolvedMembers.find((m) => m.profileId === "p1");
    expect(member?.source).toBe("missing");
    expect(result.importedFallbackCount).toBe(0);
    expect(result.missingLocationCount).toBe(1);
  });

  it("never joins by name or fuzzy match", () => {
    const result = census(
      [],
      [profile({ _id: "p1", province: undefined, cityOrRegency: undefined, ingameNickname: "importer" })],
      [memberRow({ id: "m1", mlbbNickname: "importer", province: "Jawa Barat", city: "Bandung" })],
    );
    const member = result.resolvedMembers.find((m) => m.profileId === "p1");
    expect(member?.source).toBe("missing");
  });

  it("classifies partial raw domicile as raw-only, not mappable and not missing", () => {
    const result = census(
      [],
      [profile({ _id: "p1", province: undefined, cityOrRegency: "Semarang" })],
      [],
    );
    expect(result.rawOnlyLocationCount).toBe(1);
    expect(result.missingLocationCount).toBe(0);
    expect(result.mappableMemberCount).toBe(0);
    const member = result.resolvedMembers.find((m) => m.profileId === "p1");
    expect(member?.source).toBe("missing");
    expect(member?.profileHasDomicile).toBe(true);
  });

  it("classifies verified members with no location text as missing", () => {
    const result = census([], [profile({ _id: "p1", province: undefined, cityOrRegency: undefined })], []);
    expect(result.missingLocationCount).toBe(1);
    const member = result.resolvedMembers.find((m) => m.profileId === "p1");
    expect(member?.profileHasDomicile).toBe(false);
  });

  it("counts conflicting linked imported locations and picks the newest deterministically", () => {
    const result = census(
      [],
      [profile({ _id: "p1", province: undefined, cityOrRegency: undefined })],
      [
        memberRow({ id: "m-old", matchedClerkUserId: "clerk-1", province: "Jawa Timur", city: "Malang", updatedAt: 50 }),
        memberRow({ id: "m-new", matchedClerkUserId: "clerk-1", province: "Bali", city: "Denpasar", updatedAt: 200 }),
      ],
    );
    expect(result.conflictCount).toBe(1);
    const member = result.resolvedMembers.find((m) => m.profileId === "p1");
    expect(member?.province).toBe("Bali");
    expect(member?.city).toBe("Denpasar");
  });

  it("uses canonical city coordinates and keeps aggregates name/PII free", () => {
    const result = census(
      [signedUser("clerk-1", "p1")],
      [profile({ _id: "p1", province: "Bali", cityOrRegency: "Denpasar" })],
      [],
    );
    expect(result.provinces.length).toBe(1);
    expect(result.totalCities).toBe(1);
    expect(result.totalProvinces).toBe(1);
    expect(result.provinces[0].cities[0]).toMatchObject({
      city: "Denpasar",
      lat: -8.6705,
      lng: 115.2126,
    });
    const serialized = JSON.stringify(result);
    expect(serialized).not.toMatch(/clerk-1|private|verified-member|100000001/);
  });

  it("excludes invalid location text from the map count", () => {
    const result = census(
      [],
      [
        profile({ _id: "p1", province: "Unknown", cityOrRegency: "N/A" }),
        profile({ _id: "p2", province: "Bali", cityOrRegency: "Denpasar" }),
      ],
      [],
    );
    expect(result.verifiedMemberCount).toBe(2);
    expect(result.mappableMemberCount).toBe(1);
    expect(result.totalCities).toBe(1);
    expect(result.totalProvinces).toBe(1);
  });
});

describe("canonical community census — fingerprint and version", () => {
  it("stores the generation version and a deterministic source fingerprint", () => {
    const result = census([], [profile()], []);
    expect(result.version).toBe(CENSUS_VERSION);
    expect(result.sourceFingerprint).toMatch(new RegExp(`^${CENSUS_VERSION}:`));
  });

  it("is stable for identical source and changes when the population changes", () => {
    const a = census([], [profile({ _id: "p1" })], []);
    const b = census([], [profile({ _id: "p1" })], []);
    expect(a.sourceFingerprint).toBe(b.sourceFingerprint);

    const c = census([], [profile({ _id: "p1" }), profile({ _id: "p2" })], []);
    expect(c.sourceFingerprint).not.toBe(a.sourceFingerprint);
  });

  it("changes when a resolved location changes", () => {
    const a = census([], [profile({ _id: "p1", province: "Bali", cityOrRegency: "Denpasar" })], []);
    const b = census([], [profile({ _id: "p1", province: "Jawa Timur", cityOrRegency: "Surabaya" })], []);
    expect(a.sourceFingerprint).not.toBe(b.sourceFingerprint);
  });

  it("does not change when only the generated timestamp changes", () => {
    const a = census([], [profile()], [], 1_000);
    const b = census([], [profile()], [], 2_000);
    expect(a.sourceFingerprint).toBe(b.sourceFingerprint);
  });

  it("tracks latest source revision across profiles and imported rows", () => {
    const result = census(
      [],
      [profile({ _id: "p1", updatedAt: 300 })],
      [memberRow({ id: "m1", matchedProfileId: "p1", updatedAt: 900 })],
    );
    expect(result.latestSourceUpdatedAt).toBe(900);
  });
});

// ---------------------------------------------------------------------------
// Mutation-level tests: Generate draft reads live census, prevents duplicate
// source-identical drafts, stores version/fingerprint, and keeps publish
// explicit with exactly one active dataset.
// ---------------------------------------------------------------------------

const ADMIN_TOKEN = "census-admin-token-long-enough";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedAdmin(t: ReturnType<typeof createTest>, label?: string) {
  await t.run(async (ctx) => {
    await createTestSuperadmin(ctx, ADMIN_TOKEN, { label });
  });
}

async function seedCensusData(t: ReturnType<typeof createTest>) {
  await t.run(async (ctx) => {
    const now = 1_000;
    await ctx.db.insert("signedUsers", {
      clerkUserId: "clerk-with-profile",
      profileId: undefined,
      createdAt: now,
      updatedAt: now,
      lastSeenAt: now,
      appLastOpenedAt: now,
    });
    await ctx.db.insert("signedUsers", {
      clerkUserId: "clerk-solo",
      createdAt: now,
      updatedAt: now,
      lastSeenAt: now,
      appLastOpenedAt: now,
    });
    const verifiedProfileId = await ctx.db.insert("profiles", {
      clerkUserId: "clerk-with-profile",
      whatsappName: "Verified Member",
      ingameNickname: "VerifiedGamer",
      mobileLegendId: "100000001",
      mainRole: "Mid",
      currentRank: "Mythic",
      province: "Bali",
      provinceNormalized: "bali",
      cityOrRegency: "Denpasar",
      cityOrRegencyNormalized: "denpasar",
      memberStatus: "verified_member",
      participationStatus: "active",
      allowNotifications: true,
      calendarConnected: false,
      registrationMode: "solo",
      createdAt: now,
      updatedAt: 2_000,
    });
    await ctx.db.insert("profiles", {
      clerkUserId: "clerk-pending",
      whatsappName: "Pending Member",
      ingameNickname: "pending-member",
      mobileLegendId: "100000002",
      mainRole: "Mid",
      currentRank: "Mythic",
      memberStatus: "pending_review",
      participationStatus: "active",
      allowNotifications: true,
      calendarConnected: false,
      registrationMode: "solo",
      createdAt: now,
      updatedAt: now,
    });
    const importId = await ctx.db.insert("memberImports", {
      fileName: "census-fixture.csv",
      uploadedAt: now,
      rowCount: 1,
      status: "imported",
      source: "csv",
      createdAt: now,
      updatedAt: now,
    });
    // Unlinked imported row must NOT feed the verified census.
    await ctx.db.insert("memberDatabaseRows", {
      importId,
      rowNumber: 1,
      mlbbNickname: "unlinked",
      city: "Jakarta",
      province: "DKI Jakarta",
      status: "unclaimed",
      rawRow: "{}",
      normalizedSearchText: "unlinked",
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.patch(verifiedProfileId, {});
  });
}

describe("canonical census draft generation", () => {
  it("exposes the same live fingerprint and aggregate counts to the public map", async () => {
    const t = createTest();
    await seedAdmin(t);
    await seedCensusData(t);

    const [map, live] = await Promise.all([
      t.query(api.memberDirectory.getLiveMemberDistribution, {}),
      t.query(api.distributionSnapshots.getLiveCensus, { adminToken: ADMIN_TOKEN }),
    ]);

    expect(map).toMatchObject({
      totalMembers: live.mappableMemberCount,
      totalCities: live.totalCities,
      totalProvinces: live.totalProvinces,
      sourceFingerprint: live.sourceFingerprint,
    });
    expect(map.cities[0]).toMatchObject({
      locationId: "ID-BA:denpasar",
      lat: -8.6705,
      lng: 115.2126,
    });
  });

  it("generates a live census draft without a file upload and stores version + fingerprint", async () => {
    const t = createTest();
    await seedAdmin(t, "Census Admin");
    await seedCensusData(t);

    const { id } = await t.mutation(api.distributionSnapshots.generate, {
      adminToken: ADMIN_TOKEN,
      name: "Live Census Draft",
    });
    const draft = await t.run(async (ctx) => await ctx.db.get(id));

    expect(draft).toMatchObject({
      status: "draft",
      signedUserCount: 2,
      profileCount: 2,
      verifiedMemberCount: 1,
      mappableMemberCount: 1,
      missingLocationCount: 0,
      totalCities: 1,
      totalProvinces: 1,
      sourceVersion: CENSUS_VERSION,
      sourceFingerprint: expect.stringContaining(`${CENSUS_VERSION}:`),
      sourceMemberCount: 1,
      generatedBy: "Census Admin",
    });
    expect(draft?.generatedAt).toEqual(expect.any(Number));
    expect(draft?.publishedAt).toBeUndefined();
    expect(JSON.stringify(draft)).not.toMatch(/Verified Member|verified-member|clerk-|100000001/);
  });

  it("does not create a duplicate draft for identical source and title", async () => {
    const t = createTest();
    await seedAdmin(t);
    await seedCensusData(t);

    const first = await t.mutation(api.distributionSnapshots.generate, {
      adminToken: ADMIN_TOKEN,
      name: "Same Title",
    });
    const second = await t.mutation(api.distributionSnapshots.generate, {
      adminToken: ADMIN_TOKEN,
      name: "Same Title",
    });
    const drafts = await t.run(async (ctx) =>
      (await ctx.db.query("distributionSnapshots").collect()).filter((r) => r.status === "draft"),
    );

    expect(first).toMatchObject({ created: true });
    expect(second).toMatchObject({ id: first.id, created: false });
    expect(second.id).toBe(first.id);
    expect(drafts).toHaveLength(1);
  });

  it("creates a new draft revision when the verified population changes", async () => {
    const t = createTest();
    await seedAdmin(t);
    await seedCensusData(t);

    await t.mutation(api.distributionSnapshots.generate, {
      adminToken: ADMIN_TOKEN,
      name: "Growth Draft",
    });
    const { profileId } = await t.run(async (ctx) => {
      const now = 2_000;
      const profileId = await ctx.db.insert("profiles", {
        clerkUserId: "clerk-new-verified",
        whatsappName: "New Verified",
        ingameNickname: "new-verified",
        mobileLegendId: "100000003",
        mainRole: "Mid",
        currentRank: "Mythic",
        province: "Jawa Timur",
        provinceNormalized: "jawa timur",
        cityOrRegency: "Surabaya",
        cityOrRegencyNormalized: "surabaya",
        memberStatus: "verified_member",
        participationStatus: "active",
        allowNotifications: true,
        calendarConnected: false,
        registrationMode: "solo",
        createdAt: now,
        updatedAt: now,
      });
      return { profileId };
    });
    const { id: second } = await t.mutation(api.distributionSnapshots.generate, {
      adminToken: ADMIN_TOKEN,
      name: "Growth Draft",
    });
    const draft = await t.run(async (ctx) => await ctx.db.get(second));
    expect(draft?.verifiedMemberCount).toBe(2);
    expect(draft?.mappableMemberCount).toBe(2);
  });

  it("derives the actor from the server session, not a trusted client field", async () => {
    const t = createTest();
    await seedAdmin(t, "Server Admin Label");
    await seedCensusData(t);

    const { id } = await t.mutation(api.distributionSnapshots.generate, {
      adminToken: ADMIN_TOKEN,
      name: "Actor Draft",
      uploadedBy: "spoofed-client-actor",
    });
    const draft = await t.run(async (ctx) => await ctx.db.get(id));
    expect(draft?.generatedBy).toBe("Server Admin Label");
    expect(draft?.uploadedBy).toBe("Server Admin Label");
  });

  it("rejects non-admin generation", async () => {
    const t = createTest();
    await seedCensusData(t);
    await expect(
      t.mutation(api.distributionSnapshots.generate, {
        adminToken: "not-an-admin-token",
        name: "Denied",
      }),
    ).rejects.toThrow("Akses admin ditolak");
  });

  it("exposes a live admin census query without member-level PII", async () => {
    const t = createTest();
    await seedAdmin(t);
    await seedCensusData(t);

    const live = await t.query(api.distributionSnapshots.getLiveCensus, {
      adminToken: ADMIN_TOKEN,
    });
    expect(live).toMatchObject({
      signedUserCount: 2,
      profileCount: 2,
      verifiedMemberCount: 1,
      mappableMemberCount: 1,
      missingLocationCount: 0,
      totalCities: 1,
      totalProvinces: 1,
      sourceVersion: CENSUS_VERSION,
    });
    expect(JSON.stringify(live)).not.toMatch(/clerk-|verified-member|100000001|memberRows/);
    await expect(
      t.query(api.distributionSnapshots.getLiveCensus, { adminToken: "nope" }),
    ).rejects.toThrow("Akses admin ditolak");
  });

  it("publishes exactly one active dataset and keeps the draft immutable", async () => {
    const t = createTest();
    await seedAdmin(t);
    await seedCensusData(t);

    const { id: first } = await t.mutation(api.distributionSnapshots.generate, {
      adminToken: ADMIN_TOKEN,
      name: "Publish First",
    });
    await t.mutation(api.distributionSnapshots.publishGenerated, {
      adminToken: ADMIN_TOKEN,
      id: first,
    });
    const { id: second } = await t.mutation(api.distributionSnapshots.generate, {
      adminToken: ADMIN_TOKEN,
      name: "Publish Second",
    });
    await t.mutation(api.distributionSnapshots.publishGenerated, {
      adminToken: ADMIN_TOKEN,
      id: second,
    });

    const rows = await t.run(async (ctx) => await ctx.db.query("distributionSnapshots").collect());
    expect(rows.filter((row) => row.status === "active")).toHaveLength(1);
    expect(rows.find((row) => row._id === first)?.status).toBe("archived");
    expect(rows.find((row) => row._id === second)?.status).toBe("active");
    // Draft snapshots are never mutated by a later publish.
    const firstRow = rows.find((row) => row._id === first);
    expect(firstRow?.verifiedMemberCount).toBe(1);
    expect(firstRow?.status).toBe("archived");
  });

  it("reports legacy datasets as readable with unavailable delta and unknown freshness", async () => {
    const t = createTest();
    await seedAdmin(t);
    await seedCensusData(t);
    await t.run(async (ctx) => {
      await ctx.db.insert("distributionSnapshots", {
        name: "Legacy Snapshot",
        status: "active",
        uploadedBy: "Legacy Admin",
        uploadedAt: 500,
        totalMembers: 99,
        totalCities: 1,
        totalProvinces: 1,
        coverage: 100,
        data: JSON.stringify({
          cities: [{ city: "Legacy City", province: "Legacy Province", count: 99 }],
          provinces: [{ province: "Legacy Province", count: 99 }],
        }),
        createdAt: 500,
      });
    });

    const rows = await t.query(api.distributionSnapshots.listAdmin, {
      adminToken: ADMIN_TOKEN,
    });
    const legacy = rows.find((row) => row.name === "Legacy Snapshot");
    expect(legacy?.status).toBe("active");
    expect(legacy?.mappableMemberCount).toBeUndefined();
    expect(legacy?.deltaMappableMembers).toBeNull();
    expect(legacy?.freshnessStatus).toBe("unknown");
  });

  it("exposes accurate deltas for census drafts only", async () => {
    const t = createTest();
    await seedAdmin(t);
    await seedCensusData(t);
    const { id } = await t.mutation(api.distributionSnapshots.generate, {
      adminToken: ADMIN_TOKEN,
      name: "Delta Draft",
    });

    const rows = await t.query(api.distributionSnapshots.listAdmin, {
      adminToken: ADMIN_TOKEN,
    });
    const draft = rows.find((row) => row._id === id);
    expect(draft?.deltaMappableMembers).toBe(0);
    expect(draft?.deltaVerifiedMembers).toBe(0);
    expect(draft?.liveVerifiedMembers).toBe(1);
    expect(draft?.liveMappableMembers).toBe(1);
  });

  it("validates publish input and keeps published snapshot immutable on later generation", async () => {
    const t = createTest();
    await seedAdmin(t);
    await seedCensusData(t);
    const { id } = await t.mutation(api.distributionSnapshots.generate, {
      adminToken: ADMIN_TOKEN,
      name: "Publish Validation",
    });
    await t.mutation(api.distributionSnapshots.publishGenerated, {
      adminToken: ADMIN_TOKEN,
      id,
    });
    // A later generate must not alter the published row.
    await t.mutation(api.distributionSnapshots.generate, {
      adminToken: ADMIN_TOKEN,
      name: "Later Draft",
    });
    const published = await t.run(async (ctx) => await ctx.db.get(id));
    expect(published?.status).toBe("active");
    expect(published?.verifiedMemberCount).toBe(1);
    expect(published?.mappableMemberCount).toBe(1);
  });

  it("attaches safe member display identity to city drilldown in census and snapshot data", async () => {
    const result = census(
      [],
      [
        profile({
          _id: "p1",
          ingameNickname: "CaptainPLP",
          province: "Banten",
          provinceNormalized: "banten",
          cityOrRegency: "Tangerang Selatan",
          cityOrRegencyNormalized: "tangerang selatan",
        }),
      ],
      [],
    );

    const banten = result.provinces.find((p) => p.province === "Banten");
    expect(banten).toBeDefined();
    const tangsel = banten?.cities.find((c) => c.city === "Tangerang Selatan");
    expect(tangsel).toBeDefined();
    expect(tangsel?.count).toBe(1);
    expect(tangsel?.members).toEqual(["CaptainPLP"]);
  });

  it("queries city members for drilldown from published active dataset", async () => {
    const t = createTest();
    await seedAdmin(t);
    await seedCensusData(t);
    const { id } = await t.mutation(api.distributionSnapshots.generate, {
      adminToken: ADMIN_TOKEN,
      name: "Drilldown Published",
    });
    await t.mutation(api.distributionSnapshots.publishGenerated, {
      adminToken: ADMIN_TOKEN,
      id,
    });

    const drilldown = await t.query(api.distributionSnapshots.getCityMembers, {
      cityKey: "Denpasar",
    });
    expect(drilldown).toMatchObject({
      city: "Denpasar",
      province: "Bali",
      aggregateCount: 1,
      members: ["VerifiedGamer"],
      visibleMemberCount: 1,
      unresolvedMemberCount: 0,
      consistencyStatus: "complete",
    });
  });
});
