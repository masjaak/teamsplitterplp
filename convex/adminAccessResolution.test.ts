import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";

const SESSION_TOKEN = "admin-access-resolution-token-1";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedAdmin(t: ReturnType<typeof createTest>, token: string) {
  return t.run(async (ctx) => {
    const now = Date.now();
    const adminId = await ctx.db.insert("admins", {
      username: token,
      passwordHash: "test",
      salt: "test",
      iterations: 1,
      label: "Test Admin",
      createdAt: now,
    });
    await ctx.db.insert("adminSessions", {
      token,
      adminId,
      expiresAt: now + 60_000,
      createdAt: now,
    });
    return { adminId, now };
  });
}

describe("canonical admin access resolution", () => {
  it("resolves Superadmin access by the Admin ID on the current session", async () => {
    const t = createTest();
    const { adminId, now } = await seedAdmin(t, SESSION_TOKEN);
    await t.run(async (ctx) => {
      await ctx.db.insert("adminAccess", {
        clerkUserId: "",
        adminId,
        role: "superadmin",
        status: "active",
        permissions: [],
        createdAt: now,
        updatedAt: now,
      });
    });

    await expect(
      t.query(anyApi.auth.getCurrentAdminAccess, { adminToken: SESSION_TOKEN }),
    ).resolves.toEqual({ role: "superadmin", status: "active", permissions: [] });
  });

  it("does not borrow Superadmin access attached to a different Admin ID", async () => {
    const t = createTest();
    const current = await seedAdmin(t, SESSION_TOKEN);
    const other = await seedAdmin(t, "admin-access-resolution-token-2");
    await t.run(async (ctx) => {
      await ctx.db.insert("adminAccess", {
        clerkUserId: "",
        adminId: other.adminId,
        role: "superadmin",
        status: "active",
        permissions: [],
        createdAt: current.now,
        updatedAt: current.now,
      });
    });

    await expect(
      t.query(anyApi.auth.getCurrentAdminAccess, { adminToken: SESSION_TOKEN }),
    ).resolves.toBeNull();
  });

  it("fails closed for a legacy session without an Admin ID", async () => {
    const t = createTest();
    const now = Date.now();
    await t.run(async (ctx) => {
      await ctx.db.insert("adminSessions", {
        token: SESSION_TOKEN,
        expiresAt: now + 60_000,
        createdAt: now,
      });
    });

    await expect(
      t.query(anyApi.notifications.listAdminMine, {
        adminToken: SESSION_TOKEN,
        paginationOpts: { numItems: 8, cursor: null },
      }),
    ).rejects.toThrow("Akses admin ditolak.");
  });

  it("requires the Dashboard capability for every dashboard data query", async () => {
    const t = createTest();
    const { adminId, now } = await seedAdmin(t, SESSION_TOKEN);
    await t.run(async (ctx) => {
      await ctx.db.insert("adminAccess", {
        clerkUserId: "",
        adminId,
        role: "admin",
        status: "active",
        permissions: [],
        createdAt: now,
        updatedAt: now,
      });
    });

    for (const reference of [
      anyApi.tournaments.dashboardSummary,
      anyApi.communityStats.getAdminDashboardStats,
      anyApi.communityStats.getAdminAnalyticsStats,
    ]) {
      await expect(t.query(reference, { adminToken: SESSION_TOKEN })).rejects.toThrow("dashboard");
    }
  });

  it("requires Analytics access for private snapshots and snapshot administration", async () => {
    const t = createTest();
    const { adminId, now } = await seedAdmin(t, SESSION_TOKEN);
    const snapshotId = await t.run(async (ctx) => {
      await ctx.db.insert("adminAccess", {
        clerkUserId: "",
        adminId,
        role: "admin",
        status: "active",
        permissions: [],
        createdAt: now,
        updatedAt: now,
      });
      return await ctx.db.insert("distributionSnapshots", {
        name: "Test draft",
        status: "draft",
        uploadedBy: "Test",
        uploadedAt: now,
        totalMembers: 0,
        totalCities: 0,
        totalProvinces: 0,
        coverage: 0,
        data: "{}",
        createdAt: now,
      });
    });

    await expect(
      t.query(anyApi.distributionSnapshots.listAdmin, { adminToken: SESSION_TOKEN }),
    ).rejects.toThrow("analytics");
    await expect(
      t.query(anyApi.distributionSnapshots.getLiveCensus, { adminToken: SESSION_TOKEN }),
    ).rejects.toThrow("analytics");
    await expect(
      t.mutation(anyApi.distributionSnapshots.generate, {
        adminToken: SESSION_TOKEN,
        name: "Unauthorized draft",
      }),
    ).rejects.toThrow("analytics");
    await expect(
      t.mutation(anyApi.distributionSnapshots.repairActiveSnapshotMembers, {
        adminToken: SESSION_TOKEN,
      }),
    ).rejects.toThrow("analytics");
    await expect(
      t.mutation(anyApi.distributionSnapshots.publishGenerated, {
        adminToken: SESSION_TOKEN,
        id: snapshotId,
      }),
    ).rejects.toThrow("analytics");
    await expect(
      t.mutation(anyApi.distributionSnapshots.archive, {
        adminToken: SESSION_TOKEN,
        id: snapshotId,
      }),
    ).rejects.toThrow("analytics");
  });

  it("does not resolve a session for a disabled Superadmin access row", async () => {
    const t = createTest();
    const { adminId } = await seedAdmin(t, SESSION_TOKEN);
    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("adminAccess", {
        clerkUserId: "",
        adminId,
        role: "superadmin",
        status: "active",
        permissions: [],
        createdAt: now,
        updatedAt: now,
      });
      const access = await ctx.db
        .query("adminAccess")
        .withIndex("by_adminId", (q) => q.eq("adminId", adminId))
        .unique();
      await ctx.db.patch(access!._id, { status: "disabled" });
    });

    await expect(
      t.query(anyApi.auth.getCurrentAdmin, { adminToken: SESSION_TOKEN }),
    ).resolves.toBeNull();
    await expect(
      t.query(anyApi.auth.getCurrentAdminAccess, { adminToken: SESSION_TOKEN }),
    ).resolves.toBeNull();
  });
});
