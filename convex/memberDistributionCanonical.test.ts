import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";

const ADMIN_TOKEN = "location-admin-token";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedProfile(
  t: ReturnType<typeof createTest>,
  clerkUserId: string,
  overrides: Record<string, unknown> = {},
) {
  return await t.run(async (ctx) => {
    const now = 1_000;
    return await ctx.db.insert("profiles", {
      clerkUserId,
      whatsappName: `Member ${clerkUserId}`,
      ingameNickname: `nick-${clerkUserId}`,
      mobileLegendId: `mlbb-${clerkUserId}`,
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
      updatedAt: now,
      ...overrides,
    });
  });
}

async function seedRows(
  t: ReturnType<typeof createTest>,
  rows: Array<Record<string, unknown>>,
) {
  await t.run(async (ctx) => {
    const importId = await ctx.db.insert("memberImports", {
      fileName: "location-fixture.csv",
      uploadedAt: 100,
      rowCount: rows.length,
      status: "imported",
      source: "csv",
      createdAt: 100,
      updatedAt: 100,
    });
    for (const [index, row] of rows.entries()) {
      await ctx.db.insert("memberDatabaseRows", {
        importId,
        rowNumber: index + 1,
        mlbbNickname: `Imported ${index + 1}`,
        city: "Imported City",
        province: "Imported Province",
        status: "claimed",
        rawRow: "{}",
        normalizedSearchText: `imported ${index + 1}`,
        createdAt: 100,
        updatedAt: 100,
        ...row,
      });
    }
  });
}

function cityCount(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  result: any,
  province: string,
  city: string,
) {
  return result.provinces
    .find((row: any) => row.province === province)
    ?.cities.find((row: any) => row.city === city)?.count;
}

describe("canonical member distribution", () => {
  it("prefers an approved Profile location for an exact linked member", async () => {
    const t = createTest();
    const profileId = await seedProfile(t, "linked-user");
    await seedRows(t, [{ matchedProfileId: profileId, matchedClerkUserId: "linked-user" }]);

    const result = await t.query(api.memberDirectory.getMemberDistributionFromDatabase, {});

    expect(result.totalMembers).toBe(1);
    expect(cityCount(result as never, "Profile Province", "Profile City")).toBe(1);
    expect(cityCount(result as never, "Imported Province", "Imported City")).toBeUndefined();
    expect(JSON.stringify(result)).not.toMatch(/linked-user|profiles|memberDatabaseRows|profileId/);
  });

  it("keeps exact Clerk linkage and imported/unlinked fallbacks without fuzzy nickname merging", async () => {
    const t = createTest();
    await seedProfile(t, "legacy-link", { province: undefined, cityOrRegency: undefined });
    await seedProfile(t, "same-nickname", {
      ingameNickname: "imported 3",
      province: "Wrong Province",
      cityOrRegency: "Wrong City",
    });
    await seedRows(t, [
      { matchedClerkUserId: "legacy-link", city: "Legacy City", province: "Legacy Province" },
      { status: "unclaimed", city: "Unlinked City", province: "Unlinked Province" },
      { status: "unclaimed", mlbbNickname: "imported 3", city: "Name City", province: "Name Province" },
    ]);

    const result = await t.query(api.memberDirectory.getMemberDistributionFromDatabase, {});

    expect(result.totalMembers).toBe(3);
    expect(cityCount(result as never, "Legacy Province", "Legacy City")).toBe(1);
    expect(cityCount(result as never, "Unlinked Province", "Unlinked City")).toBe(1);
    expect(cityCount(result as never, "Name Province", "Name City")).toBe(1);
    expect(cityCount(result as never, "Wrong Province", "Wrong City")).toBeUndefined();
  });

  it("counts repeated rows for one exact linked member only once", async () => {
    const t = createTest();
    const profileId = await seedProfile(t, "duplicate-link");
    await seedRows(t, [
      { matchedProfileId: profileId, matchedClerkUserId: "duplicate-link", updatedAt: 100 },
      { matchedProfileId: profileId, matchedClerkUserId: "duplicate-link", updatedAt: 200 },
    ]);

    const result = await t.query(api.memberDirectory.getMemberDistributionFromDatabase, {});

    expect(result.totalMembers).toBe(1);
    expect(result.duplicateSuppressedCount).toBe(1);
    expect(cityCount(result as never, "Profile Province", "Profile City")).toBe(1);
  });

  it("keeps legacy city-only imports in a deterministic province fallback", async () => {
    const t = createTest();
    await seedRows(t, [{ status: "unclaimed", city: "Legacy City Only", province: undefined }]);

    const result = await t.query(api.memberDirectory.getMemberDistributionFromDatabase, {});

    expect(result.totalMembers).toBe(1);
    expect(result.unknownLocationCount).toBe(0);
    expect(cityCount(result as never, "Tanpa Provinsi", "Legacy City Only")).toBe(1);
  });

  it("keeps pending/rejected updates out and applies an approved update reactively", async () => {
    const t = createTest();
    const profileId = await seedProfile(t, "approval-user", {
      province: "Approved Old Province",
      provinceNormalized: "approved old province",
      cityOrRegency: "Approved Old City",
      cityOrRegencyNormalized: "approved old city",
    });
    await seedRows(t, [{ matchedProfileId: profileId, matchedClerkUserId: "approval-user" }]);
    const requestId = await t.run(async (ctx) => {
      await ctx.db.insert("adminSessions", {
        token: ADMIN_TOKEN,
        label: "Location Admin",
        expiresAt: Date.now() + 60_000,
        createdAt: Date.now(),
      });
      return await ctx.db.insert("profileUpdateRequests", {
        profileId,
        currentSnapshot: {},
        proposedChanges: {
          province: "Approved New Province",
          provinceNormalized: "approved new province",
          cityOrRegency: "Approved New City",
          cityOrRegencyNormalized: "approved new city",
        },
        changedFields: [
          "province",
          "provinceNormalized",
          "cityOrRegency",
          "cityOrRegencyNormalized",
        ],
        status: "pending",
        submittedAt: 2_000,
        createdAt: 2_000,
        updatedAt: 2_000,
      });
    });

    const pending = await t.query(api.memberDirectory.getMemberDistributionFromDatabase, {});
    expect(cityCount(pending as never, "Approved Old Province", "Approved Old City")).toBe(1);

    await t.mutation(api.profiles.approveProfileUpdateRequest, {
      adminToken: ADMIN_TOKEN,
      requestId,
    });
    const approved = await t.query(api.memberDirectory.getMemberDistributionFromDatabase, {});
    expect(cityCount(approved as never, "Approved New Province", "Approved New City")).toBe(1);

    const rejectedRequestId = await t.run(async (ctx) =>
      await ctx.db.insert("profileUpdateRequests", {
        profileId,
        currentSnapshot: {},
        proposedChanges: { province: "Rejected Province", cityOrRegency: "Rejected City" },
        changedFields: ["province", "cityOrRegency"],
        status: "pending",
        submittedAt: 3_000,
        createdAt: 3_000,
        updatedAt: 3_000,
      }),
    );
    await t.mutation(api.profiles.rejectProfileUpdateRequest, {
      adminToken: ADMIN_TOKEN,
      requestId: rejectedRequestId,
      reason: "Fixture rejection",
    });
    const rejected = await t.query(api.memberDirectory.getMemberDistributionFromDatabase, {});
    expect(cityCount(rejected as never, "Approved New Province", "Approved New City")).toBe(1);
    expect(cityCount(rejected as never, "Rejected Province", "Rejected City")).toBeUndefined();
  });

  it("fails ambiguous links closed and counts invalid locations as unresolved", async () => {
    const t = createTest();
    const first = await seedProfile(t, "first-link", {
      province: "First Province",
      cityOrRegency: "First City",
    });
    await seedProfile(t, "second-link", {
      province: "Second Province",
      cityOrRegency: "Second City",
    });
    await seedRows(t, [
      {
        matchedProfileId: first,
        matchedClerkUserId: "second-link",
        city: "Safe Fallback City",
        province: "Safe Fallback Province",
      },
      { status: "unclaimed", city: "N/A", province: "Unknown" },
    ]);

    const result = await t.query(api.memberDirectory.getMemberDistributionFromDatabase, {});

    expect(cityCount(result as never, "Safe Fallback Province", "Safe Fallback City")).toBe(1);
    expect(cityCount(result as never, "First Province", "First City")).toBeUndefined();
    expect(cityCount(result as never, "Second Province", "Second City")).toBeUndefined();
    expect(result.unknownLocationCount).toBe(1);
    expect(result.totalMembers).toBe(2);
  });
});
