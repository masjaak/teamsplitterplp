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
