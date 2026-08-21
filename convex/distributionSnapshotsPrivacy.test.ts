import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { createTestSuperadmin } from "./test_admin_helpers";
import { convexModules } from "./test.setup";

const ADMIN_TOKEN = "distribution-admin-token";
const PRIVATE_DATA = JSON.stringify({
  cities: [
    {
      city: "Jakarta",
      province: "DKI Jakarta",
      count: 2,
      lat: -6.2,
      lng: 106.8,
      resolved: true,
      approx: false,
      members: ["Private Member", { mlbbId: "private-mlbb", whatsapp: "081234567890" }],
      profileId: "profile_secret",
    },
  ],
  provinces: [{ province: "DKI Jakarta", count: 2, email: "private@example.com" }],
});
const RAW_MEMBERS = JSON.stringify([
  {
    name: "Private Member",
    city: "Jakarta",
    province: "DKI Jakarta",
    clerkUserId: "user_secret",
  },
]);

async function seed() {
  const t = convexTest(schema, convexModules);
  const snapshotId = await t.run(async (ctx) => {
    const now = Date.now();
    await createTestSuperadmin(ctx, ADMIN_TOKEN, { now });
    return await ctx.db.insert("distributionSnapshots", {
      name: "Security Fixture",
      status: "active",
      uploadedBy: "Admin Fixture",
      uploadedAt: now,
      totalMembers: 2,
      totalCities: 1,
      totalProvinces: 1,
      coverage: 100,
      data: PRIVATE_DATA,
      members: RAW_MEMBERS,
      createdAt: now,
    });
  });
  return { t, snapshotId };
}

describe("public distribution snapshot privacy", () => {
  it("keeps signed-out aggregate reads usable without nested identity data", async () => {
    const { t } = await seed();

    const active = await t.query(api.distributionSnapshots.getActive, {});
    const all = await t.query(api.distributionSnapshots.listAll, {});
    const data = JSON.parse(active!.data);

    expect(all).toHaveLength(1);
    expect(data).toEqual({
      cities: [
        {
          city: "Jakarta",
          province: "DKI Jakarta",
          count: 2,
          lat: -6.2,
          lng: 106.8,
          resolved: true,
          approx: false,
        },
      ],
      provinces: [{ province: "DKI Jakarta", count: 2 }],
    });
    expect(data.cities[0]).not.toHaveProperty("members");
    expect(JSON.stringify([active, all])).not.toMatch(
      /Private Member|private-mlbb|081234567890|private@example\.com|profile_secret|user_secret/,
    );
  });

  it("returns only safe display names from the member drilldown", async () => {
    const { t, snapshotId } = await seed();

    const city = await t.query(api.distributionSnapshots.getCityMembers, {
      datasetId: snapshotId,
      cityKey: "Jakarta",
    });

    expect(city.members).toEqual(["Private Member"]);
    expect(JSON.stringify(city)).not.toMatch(
      /private-mlbb|081234567890|private@example|profile_secret|user_secret/,
    );
  });

  it("keeps stored and admin snapshot data intact behind requireAdmin", async () => {
    const { t, snapshotId } = await seed();

    await expect(
      t.query(api.distributionSnapshots.listAdmin, { adminToken: "not-an-admin-token" }),
    ).rejects.toThrow("Akses admin ditolak");

    const adminRows = await t.query(api.distributionSnapshots.listAdmin, {
      adminToken: ADMIN_TOKEN,
    });
    const stored = await t.run(async (ctx) => await ctx.db.get(snapshotId));

    expect(adminRows[0].data).toBe(PRIVATE_DATA);
    expect(adminRows[0].members).toBe(RAW_MEMBERS);
    expect(stored?.data).toBe(PRIVATE_DATA);
    expect(stored?.members).toBe(RAW_MEMBERS);
  });
});
