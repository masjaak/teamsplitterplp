import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { createTestSuperadmin } from "./test_admin_helpers";
import { convexModules } from "./test.setup";

const ADMIN_TOKEN = "snapshot-lifecycle-admin";

async function seed() {
  const t = convexTest(schema, convexModules);
  const ids = await t.run(async (ctx) => {
    const now = 1_000;
    await createTestSuperadmin(ctx, ADMIN_TOKEN);
    const profileId = await ctx.db.insert("profiles", {
      clerkUserId: "linked-member",
      whatsappName: "Private Member",
      ingameNickname: "private-member",
      mobileLegendId: "private-mlbb-id",
      mainRole: "Mid",
      currentRank: "Mythic",
      province: "Banten",
      provinceNormalized: "banten",
      cityOrRegency: "Tangerang Selatan",
      cityOrRegencyNormalized: "tangerang selatan",
      memberStatus: "verified_member",
      participationStatus: "active",
      allowNotifications: true,
      calendarConnected: false,
      registrationMode: "solo",
      createdAt: now,
      updatedAt: 2_000,
    });
    const importId = await ctx.db.insert("memberImports", {
      fileName: "canonical-source.csv",
      uploadedAt: now,
      rowCount: 1,
      status: "imported",
      source: "csv",
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("memberDatabaseRows", {
      importId,
      rowNumber: 1,
      displayName: "Private Member",
      mlbbNickname: "private-member",
      mlbbId: "private-mlbb-id",
      email: "private@example.com",
      phone: "081234567890",
      city: "Imported City",
      province: "Imported Province",
      status: "claimed",
      matchedClerkUserId: "linked-member",
      matchedProfileId: profileId,
      rawRow: "{}",
      normalizedSearchText: "private member",
      createdAt: now,
      updatedAt: now,
    });
    const oldSnapshotId = await ctx.db.insert("distributionSnapshots", {
      name: "Legacy active",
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
      members: JSON.stringify([{ name: "Legacy Private Member" }]),
      createdAt: 500,
    });
    return { oldSnapshotId, profileId };
  });
  return { t, ...ids };
}

describe("canonical distribution snapshot lifecycle", () => {
  // Snapshot state machine:
  // draft(A) --publish while live=A--> active(A)
  // draft(A) --publish while live=B--> rejected stale draft(A)
  // active(A) --repair while live=B--> rejected immutable active(A)
  it("generates a sanitized draft from the canonical location projection", async () => {
    const { t, oldSnapshotId } = await seed();

    const { id } = await t.mutation(api.distributionSnapshots.generate, {
      adminToken: ADMIN_TOKEN,
      name: "Canonical draft",
      uploadedBy: "Admin Fixture",
    });
    const generated = await t.run(async (ctx) => await ctx.db.get(id));
    const oldSnapshot = await t.run(async (ctx) => await ctx.db.get(oldSnapshotId));
    const data = JSON.parse(generated!.data);

    expect(generated).toMatchObject({
      status: "draft",
      totalMembers: 1,
      totalCities: 1,
      totalProvinces: 1,
      sourceMemberCount: 1,
      unknownLocationCount: 0,
    });
    expect(generated?.generatedAt).toEqual(expect.any(Number));
    expect(generated?.publishedAt).toBeUndefined();
    expect(generated?.members).toBeUndefined();
    expect(data).toEqual({
      cities: [{
        cityId: "ID-BT:tangerang-selatan",
        locationId: "ID-BT:tangerang-selatan",
        city: "Tangerang Selatan",
        province: "Banten",
        provinceId: "ID-BT",
        count: 1,
        entityType: "kota",
        lat: -6.29,
        lng: 106.72,
        resolved: true,
      }],
      provinces: [{ provinceId: "ID-BT", province: "Banten", count: 1 }],
    });
    expect(JSON.stringify(generated)).not.toMatch(
      /Private Member|private-member|private-mlbb|private@example|081234567890|linked-member|profileId/,
    );
    expect(oldSnapshot).toMatchObject({ status: "active", members: expect.any(String) });
  });

  it("requires admin and publishes exactly one generated snapshot without deleting history", async () => {
    const { t, oldSnapshotId } = await seed();
    await expect(
      t.mutation(api.distributionSnapshots.generate, {
        adminToken: "invalid-token",
        name: "Denied",
        uploadedBy: "Nope",
      }),
    ).rejects.toThrow("Akses admin ditolak");
    const { id } = await t.mutation(api.distributionSnapshots.generate, {
      adminToken: ADMIN_TOKEN,
      name: "Publish me",
      uploadedBy: "Admin Fixture",
    });

    await expect(
      t.mutation(api.distributionSnapshots.publishGenerated, {
        adminToken: "invalid-token",
        id,
      }),
    ).rejects.toThrow("Akses admin ditolak");
    await t.mutation(api.distributionSnapshots.publishGenerated, {
      adminToken: ADMIN_TOKEN,
      id,
    });

    const rows = await t.run(async (ctx) => await ctx.db.query("distributionSnapshots").collect());
    expect(rows).toHaveLength(2);
    expect(rows.filter((row) => row.status === "active")).toHaveLength(1);
    expect(rows.find((row) => row._id === id)).toMatchObject({
      status: "active",
      publishedAt: expect.any(Number),
    });
    expect(rows.find((row) => row._id === oldSnapshotId)?.status).toBe("archived");
  });

  it("returns safe freshness metadata and matching canonical aggregates", async () => {
    const { t } = await seed();
    const { id } = await t.mutation(api.distributionSnapshots.generate, {
      adminToken: ADMIN_TOKEN,
      name: "Fresh snapshot",
      uploadedBy: "Admin Fixture",
    });
    await t.mutation(api.distributionSnapshots.publishGenerated, { adminToken: ADMIN_TOKEN, id });

    const [active, canonical] = await Promise.all([
      t.query(api.distributionSnapshots.getActive, {}),
      t.query(api.memberDirectory.getMemberDistributionFromDatabase, {}),
    ]);
    const publicJson = JSON.stringify(active);

    expect(active).toMatchObject({
      totalMembers: canonical.totalMembers,
      totalCities: canonical.totalCities,
      totalProvinces: canonical.totalProvinces,
      sourceMemberCount: canonical.totalMembers,
      freshnessStatus: "fresh",
      generatedAt: expect.any(Number),
      publishedAt: expect.any(Number),
    });
    expect(publicJson).not.toMatch(
      /Private Member|private-member|private-mlbb|private@example|081234567890|linked-member|sourceDiagnostics/,
    );
  });

  it("marks the published aggregate outdated after an approved canonical location changes", async () => {
    const { t, profileId } = await seed();
    const { id } = await t.mutation(api.distributionSnapshots.generate, {
      adminToken: ADMIN_TOKEN,
      name: "Soon outdated",
      uploadedBy: "Admin Fixture",
    });
    await t.mutation(api.distributionSnapshots.publishGenerated, { adminToken: ADMIN_TOKEN, id });

    await t.run(async (ctx) => {
      await ctx.db.patch(profileId, {
        province: "Jawa Timur",
        provinceNormalized: "jawa timur",
        cityOrRegency: "Surabaya",
        cityOrRegencyNormalized: "surabaya",
        updatedAt: 3_000,
      });
    });
    const active = await t.query(api.distributionSnapshots.getActive, {});

    expect(active?.freshnessStatus).toBe("outdated");
    expect(JSON.parse(active!.data).cities).toEqual([
      {
        cityId: "ID-BT:tangerang-selatan",
        locationId: "ID-BT:tangerang-selatan",
        city: "Tangerang Selatan",
        province: "Banten",
        provinceId: "ID-BT",
        count: 1,
        entityType: "kota",
        lat: -6.29,
        lng: 106.72,
        resolved: true,
      },
    ]);
  });

  it("keeps city aggregate and drilldown members consistent across generate→publish when the census moved", async () => {
    const { t, profileId } = await seed();
    const { id } = await t.mutation(api.distributionSnapshots.generate, {
      adminToken: ADMIN_TOKEN,
      name: "Consistent snapshot",
      uploadedBy: "Admin Fixture",
    });

    await t.run(async (ctx) => {
      await ctx.db.patch(profileId, {
        province: "Jawa Timur",
        provinceNormalized: "jawa timur",
        cityOrRegency: "Surabaya",
        cityOrRegencyNormalized: "surabaya",
        updatedAt: 3_000,
      });
    });

    await expect(
      t.mutation(api.distributionSnapshots.publishGenerated, { adminToken: ADMIN_TOKEN, id }),
    ).rejects.toThrow("Draft sudah tidak sesuai dengan census terbaru. Generate draft baru.");

    const staleDraft = await t.run(async (ctx) => await ctx.db.get(id));
    expect(staleDraft?.status).toBe("draft");

    const { id: replacementId } = await t.mutation(api.distributionSnapshots.generate, {
      adminToken: ADMIN_TOKEN,
      name: "Consistent replacement snapshot",
      uploadedBy: "Admin Fixture",
    });
    await t.mutation(api.distributionSnapshots.publishGenerated, {
      adminToken: ADMIN_TOKEN,
      id: replacementId,
    });

    const [movedCity, oldCity] = await Promise.all([
      t.query(api.distributionSnapshots.getCityMembers, { cityKey: "Surabaya", provinceKey: "Jawa Timur" }),
      t.query(api.distributionSnapshots.getCityMembers, { cityKey: "Tangerang Selatan", provinceKey: "Banten" }),
    ]);
    const historicalCity = await t.query(api.distributionSnapshots.getCityMembers, {
      datasetId: replacementId,
      cityKey: "ID-JI:surabaya",
      provinceKey: "Jawa Timur",
      locationId: "ID-JI:surabaya",
    });

    expect(movedCity.aggregateCount).toBe(movedCity.visibleMemberCount);
    expect(movedCity.aggregateCount).toBe(1);
    expect(movedCity.visibleMemberCount).toBe(1);
    expect(movedCity.unresolvedMemberCount).toBe(0);
    expect(movedCity.consistencyStatus).toBe("complete");
    expect(oldCity.aggregateCount).toBe(oldCity.visibleMemberCount);
    expect(oldCity.aggregateCount).toBe(0);
    expect(historicalCity).toMatchObject({
      aggregateCount: 1,
      visibleMemberCount: 1,
      members: ["private-member"],
      consistencyStatus: "complete",
    });
  });

  it("rejects repair when the active snapshot fingerprint differs from the live census", async () => {
    const { t, profileId } = await seed();
    const { id } = await t.mutation(api.distributionSnapshots.generate, {
      adminToken: ADMIN_TOKEN,
      name: "Immutable active snapshot",
    });
    await t.mutation(api.distributionSnapshots.publishGenerated, { adminToken: ADMIN_TOKEN, id });
    const before = await t.run(async (ctx) => await ctx.db.get(id));

    await t.run(async (ctx) => {
      await ctx.db.patch(profileId, {
        province: "Jawa Timur",
        provinceNormalized: "jawa timur",
        cityOrRegency: "Surabaya",
        cityOrRegencyNormalized: "surabaya",
        updatedAt: 3_000,
      });
    });

    await expect(
      t.mutation(api.distributionSnapshots.repairActiveSnapshotMembers, {
        adminToken: ADMIN_TOKEN,
      }),
    ).rejects.toThrow("Snapshot aktif tidak sesuai dengan census terbaru");
    const after = await t.run(async (ctx) => await ctx.db.get(id));
    expect(after?.members).toBe(before?.members);
    expect(after?.sourceFingerprint).toBe(before?.sourceFingerprint);
  });

  it("repairs a missing member projection only when the active fingerprint still matches", async () => {
    const { t } = await seed();
    const { id } = await t.mutation(api.distributionSnapshots.generate, {
      adminToken: ADMIN_TOKEN,
      name: "Repairable active snapshot",
    });
    await t.mutation(api.distributionSnapshots.publishGenerated, { adminToken: ADMIN_TOKEN, id });
    await t.run(async (ctx) => await ctx.db.patch(id, { members: undefined }));

    await expect(
      t.mutation(api.distributionSnapshots.repairActiveSnapshotMembers, {
        adminToken: ADMIN_TOKEN,
      }),
    ).resolves.toEqual({ repaired: true, count: 1 });
    const repaired = await t.query(api.distributionSnapshots.getCityMembers, {
      cityKey: "Tangerang Selatan",
      provinceKey: "Banten",
    });
    expect(repaired).toMatchObject({
      aggregateCount: 1,
      visibleMemberCount: 1,
      consistencyStatus: "complete",
    });
  });

  it("treats a publish retry as idempotent", async () => {
    const { t } = await seed();
    const { id } = await t.mutation(api.distributionSnapshots.generate, {
      adminToken: ADMIN_TOKEN,
      name: "Retry-safe snapshot",
    });

    await t.mutation(api.distributionSnapshots.publishGenerated, { adminToken: ADMIN_TOKEN, id });
    await t.mutation(api.distributionSnapshots.publishGenerated, { adminToken: ADMIN_TOKEN, id });

    const rows = await t.run(async (ctx) => await ctx.db.query("distributionSnapshots").collect());
    expect(rows.filter((row) => row.status === "active")).toHaveLength(1);
    expect(rows.filter((row) => row._id === id)).toHaveLength(1);
  });

  it("does not substitute live members into a legacy snapshot without member rows", async () => {
    const { t, oldSnapshotId } = await seed();
    await t.run(async (ctx) => {
      await ctx.db.patch(oldSnapshotId, {
        data: JSON.stringify({
          cities: [{ city: "Profile City", province: "Profile Province", count: 99 }],
          provinces: [{ province: "Profile Province", count: 99 }],
        }),
        members: undefined,
      });
    });

    const result = await t.query(api.distributionSnapshots.getCityMembers, {
      datasetId: oldSnapshotId,
      cityKey: "Profile City",
    });

    expect(result.members).toEqual([]);
    expect(result.visibleMemberCount).toBe(0);
    expect(result.consistencyStatus).toBe("legacy_unavailable");
  });

  it("labels aggregate/member mismatches as corrupt", async () => {
    const { t, oldSnapshotId } = await seed();
    await t.run(async (ctx) => {
      await ctx.db.patch(oldSnapshotId, {
        data: JSON.stringify({
          cities: [{ city: "Legacy City", province: "Legacy Province", count: 1 }],
          provinces: [{ province: "Legacy Province", count: 1 }],
        }),
        members: JSON.stringify([
          { name: "Member One", city: "Legacy City", province: "Legacy Province" },
          { name: "Member Two", city: "Legacy City", province: "Legacy Province" },
        ]),
      });
    });

    const result = await t.query(api.distributionSnapshots.getCityMembers, {
      datasetId: oldSnapshotId,
      cityKey: "Legacy City",
    });

    expect(result.aggregateCount).toBe(1);
    expect(result.visibleMemberCount).toBe(2);
    expect(result.unresolvedMemberCount).toBe(0);
    expect(result.consistencyStatus).toBe("corrupt");
  });

  it("keeps canonical city IDs province-scoped", async () => {
    const { t, profileId } = await seed();
    await t.run(async (ctx) => {
      await ctx.db.patch(profileId, {
        province: "Banten",
        provinceNormalized: "banten",
        cityOrRegency: "Tangerang Selatan",
        cityOrRegencyNormalized: "tangerang selatan",
      });
      await ctx.db.insert("profiles", {
        clerkUserId: "second-linked-member",
        whatsappName: "Second Member",
        ingameNickname: "second-member",
        mobileLegendId: "second-private-mlbb-id",
        mainRole: "Gold",
        currentRank: "Mythic",
        province: "Jawa Barat",
        provinceNormalized: "jawa barat",
        cityOrRegency: "Bandung",
        cityOrRegencyNormalized: "bandung",
        memberStatus: "verified_member",
        participationStatus: "active",
        allowNotifications: true,
        calendarConnected: false,
        registrationMode: "solo",
        createdAt: 1_000,
        updatedAt: 2_000,
      });
    });
    const { id } = await t.mutation(api.distributionSnapshots.generate, {
      adminToken: ADMIN_TOKEN,
      name: "Province-scoped city snapshot",
    });
    await t.mutation(api.distributionSnapshots.publishGenerated, { adminToken: ADMIN_TOKEN, id });

    const [one, two, unscoped] = await Promise.all([
      t.query(api.distributionSnapshots.getCityMembers, {
        cityKey: "Tangerang Selatan",
        provinceKey: "Banten",
      }),
      t.query(api.distributionSnapshots.getCityMembers, {
        cityKey: "Bandung",
        provinceKey: "Jawa Barat",
      }),
      t.query(api.distributionSnapshots.getCityMembers, { cityKey: "Tangerang Selatan" }),
    ]);

    expect(one).toMatchObject({
      aggregateCount: 1,
      visibleMemberCount: 1,
      members: ["private-member"],
    });
    expect(two).toMatchObject({
      aggregateCount: 1,
      visibleMemberCount: 1,
      members: ["second-member"],
    });
    expect(one.consistencyStatus).toBe("complete");
    expect(two.consistencyStatus).toBe("complete");
    expect(unscoped).toMatchObject({ aggregateCount: 1, visibleMemberCount: 1 });
    expect(unscoped.consistencyStatus).toBe("complete");
  });

  it("keeps drafts out of public history and protects live diagnostics", async () => {
    const { t } = await seed();
    await t.mutation(api.distributionSnapshots.generate, {
      adminToken: ADMIN_TOKEN,
      name: "Private draft",
      uploadedBy: "Admin Fixture",
    });

    const publicRows = await t.query(api.distributionSnapshots.listAll, {});
    expect(publicRows.map((row) => row.name)).not.toContain("Private draft");
    await expect(
      t.query(api.distributionSnapshots.listAdmin, { adminToken: "invalid-token" }),
    ).rejects.toThrow("Akses admin ditolak");
    const adminRows = await t.query(api.distributionSnapshots.listAdmin, {
      adminToken: ADMIN_TOKEN,
    });
    expect(adminRows.find((row) => row.name === "Private draft")).toMatchObject({
      liveVerifiedMembers: 1,
      liveMappableMembers: 1,
      deltaVerifiedMembers: 0,
      deltaMappableMembers: 0,
      freshnessStatus: "fresh",
    });
  });
});
