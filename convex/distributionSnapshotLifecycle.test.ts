import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";

const ADMIN_TOKEN = "snapshot-lifecycle-admin";

async function seed() {
  const t = convexTest(schema, convexModules);
  const ids = await t.run(async (ctx) => {
    const now = 1_000;
    await ctx.db.insert("adminSessions", {
      token: ADMIN_TOKEN,
      expiresAt: Date.now() + 60_000,
      createdAt: now,
    });
    const profileId = await ctx.db.insert("profiles", {
      clerkUserId: "linked-member",
      whatsappName: "Private Member",
      ingameNickname: "private-member",
      mobileLegendId: "private-mlbb-id",
      mainRole: "Mid",
      currentRank: "Mythic",
      province: "Profile Province",
      provinceNormalized: "profile province",
      cityOrRegency: "Profile City",
      cityOrRegencyNormalized: "profile city",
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
      cities: [{ city: "Profile City", province: "Profile Province", count: 1 }],
      provinces: [{ province: "Profile Province", count: 1 }],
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
        province: "New Approved Province",
        provinceNormalized: "new approved province",
        cityOrRegency: "New Approved City",
        cityOrRegencyNormalized: "new approved city",
        updatedAt: 3_000,
      });
    });
    const active = await t.query(api.distributionSnapshots.getActive, {});

    expect(active?.freshnessStatus).toBe("outdated");
    expect(JSON.parse(active!.data).cities).toEqual([
      { city: "Profile City", province: "Profile Province", count: 1 },
    ]);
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
