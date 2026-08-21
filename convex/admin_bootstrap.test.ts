import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { anyApi } from "convex/server";
import { convexTest } from "convex-test";
import schema from "./schema";
import { convexModules } from "./test.setup";

const TEST_PIN_ENV = "PLP_TEST_ADMIN_PIN";
const NOW = new Date("2026-08-21T07:00:00.000Z").getTime();

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedAdmin(
  t: ReturnType<typeof createTest>,
  username: string,
  access?: { role: string; status: string; permissions?: string[] },
) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const adminId = await ctx.db.insert("admins", {
      username,
      passwordHash: "hash",
      salt: "salt",
      iterations: 600000,
      label: username,
      createdAt: NOW,
    });
    const token = `session-${username}-token-123456`;
    await ctx.db.insert("adminSessions", {
      token,
      expiresAt: now + 60 * 60 * 1000,
      createdAt: now,
      lastUsedAt: now,
      adminId,
    });
    const accessId = access
      ? await ctx.db.insert("adminAccess", {
          clerkUserId: "",
          adminId,
          role: access.role,
          status: access.status,
          permissions: access.permissions ?? [],
          createdAt: NOW,
          updatedAt: NOW,
        })
      : null;
    return { adminId, accessId, token };
  });
}

let previousPin: string | undefined;

beforeEach(() => {
  previousPin = process.env.ADMIN_PIN;
  process.env.ADMIN_PIN = process.env[TEST_PIN_ENV] ?? crypto.randomUUID();
});

afterEach(() => {
  if (previousPin === undefined) delete process.env.ADMIN_PIN;
  else process.env.ADMIN_PIN = previousPin;
});

describe("admin bootstrap state machine", () => {
  // States: loading → bootstrap_available → superadmin | blocked.
  // Events: access_loaded, valid_pin, invalid_pin, existing_superadmin.
  // Invalid transitions must preserve the current admin role/status.
  it("exposes bootstrap availability for an eligible legacy admin with no access row", async () => {
    const t = createTest();
    const admin = await seedAdmin(t, "owner");

    await expect(
      t.query(anyApi.auth.getCurrentAdminAccess, { adminToken: admin.token }),
    ).resolves.toEqual({
      role: null,
      status: null,
      permissions: [],
      bootstrapAvailable: true,
      hasSuperadmin: false,
    });
  });

  it("makes bootstrap unavailable after any superadmin exists", async () => {
    const t = createTest();
    const owner = await seedAdmin(t, "owner", { role: "superadmin", status: "active" });
    const regular = await seedAdmin(t, "regular", { role: "admin", status: "pending" });

    await expect(
      t.mutation(anyApi.auth.bootstrapSuperadmin, {
        adminToken: regular.token,
        setupKey: process.env.ADMIN_PIN!,
      }),
    ).rejects.toThrow();

    await expect(
      t.query(anyApi.auth.getCurrentAdminAccess, { adminToken: regular.token }),
    ).resolves.toMatchObject({
      role: "admin",
      status: "pending",
      bootstrapAvailable: false,
      hasSuperadmin: true,
    });

    await expect(
      t.query(anyApi.auth.getCurrentAdminAccess, { adminToken: owner.token }),
    ).resolves.toMatchObject({ role: "superadmin", status: "active" });
    await expect(
      t.query(anyApi.auth.getCurrentAdminAccess, { adminToken: regular.token }),
    ).resolves.toMatchObject({ role: "admin", status: "pending" });
  });

  it("elevates the first eligible admin with the configured server PIN", async () => {
    const t = createTest();
    const admin = await seedAdmin(t, "owner", { role: "admin", status: "pending" });

    await expect(
      t.mutation(anyApi.auth.bootstrapSuperadmin, {
        adminToken: admin.token,
        setupKey: process.env.ADMIN_PIN!,
      }),
    ).resolves.toEqual({ bootstrapped: true, alreadySuperadmin: false });

    await expect(
      t.query(anyApi.auth.getCurrentAdminAccess, { adminToken: admin.token }),
    ).resolves.toMatchObject({
      role: "superadmin",
      status: "active",
      permissions: [],
      bootstrapAvailable: false,
      hasSuperadmin: true,
    });
  });

  it("rejects a wrong PIN without changing the access row", async () => {
    const t = createTest();
    const admin = await seedAdmin(t, "owner", { role: "admin", status: "pending" });

    await expect(
      t.mutation(anyApi.auth.bootstrapSuperadmin, {
        adminToken: admin.token,
        setupKey: "definitely-not-the-configured-pin",
      }),
    ).rejects.toThrow();

    await expect(
      t.query(anyApi.auth.getCurrentAdminAccess, { adminToken: admin.token }),
    ).resolves.toMatchObject({ role: "admin", status: "pending" });
  });

  it("reports a missing PIN configuration distinctly", async () => {
    const t = createTest();
    const admin = await seedAdmin(t, "owner");
    delete process.env.ADMIN_PIN;

    await expect(
      t.mutation(anyApi.auth.bootstrapSuperadmin, {
        adminToken: admin.token,
        setupKey: "not-used",
      }),
    ).rejects.toThrow("ADMIN_PIN belum di-set di Convex env.");
  });

  it("allows an existing superadmin to retry safely without creating another row", async () => {
    const t = createTest();
    const admin = await seedAdmin(t, "owner", { role: "superadmin", status: "active" });

    await expect(
      t.mutation(anyApi.auth.bootstrapSuperadmin, {
        adminToken: admin.token,
        setupKey: process.env.ADMIN_PIN!,
      }),
    ).resolves.toEqual({ bootstrapped: false, alreadySuperadmin: true });

    await expect(t.run(async (ctx) => ctx.db.query("adminAccess").collect())).resolves.toHaveLength(
      1,
    );
  });
});

describe("admin management authorization", () => {
  it("enrolls a newly registered admin as pending with no permissions", async () => {
    const t = createTest();

    await expect(
      t.action(anyApi.auth.registerAdmin, {
        setupKey: process.env.ADMIN_PIN!,
        username: "new-admin",
        password: "safe-test-password",
        label: "New Admin",
      }),
    ).resolves.toEqual({ username: "new-admin" });

    await expect(
      t.run(async (ctx) => {
        const admin = await ctx.db
          .query("admins")
          .withIndex("by_username", (q) => q.eq("username", "new-admin"))
          .unique();
        const access = admin
          ? await ctx.db
              .query("adminAccess")
              .withIndex("by_adminId", (q) => q.eq("adminId", admin._id))
              .unique()
          : null;
        return (
          access && { role: access.role, status: access.status, permissions: access.permissions }
        );
      }),
    ).resolves.toEqual({ role: "admin", status: "pending", permissions: [] });
  });

  it("denies regular admins list and delete even with admin_management permission", async () => {
    const t = createTest();
    const regular = await seedAdmin(t, "regular", {
      role: "admin",
      status: "active",
      permissions: ["admin_management"],
    });
    const target = await seedAdmin(t, "target", { role: "admin", status: "pending" });

    await expect(t.query(anyApi.auth.listAdmins, { adminToken: regular.token })).rejects.toThrow();
    await expect(
      t.mutation(anyApi.auth.deleteAdmin, { adminToken: regular.token, id: target.adminId }),
    ).rejects.toThrow();
    await expect(t.run(async (ctx) => ctx.db.get(target.adminId))).resolves.not.toBeNull();
  });

  it("allows a superadmin to activate and scope a pending admin", async () => {
    const t = createTest();
    const superadmin = await seedAdmin(t, "owner", { role: "superadmin", status: "active" });
    const regular = await seedAdmin(t, "regular", { role: "admin", status: "pending" });

    await expect(
      t.query(anyApi.auth.listAdmins, { adminToken: superadmin.token }),
    ).resolves.toHaveLength(2);
    await expect(
      t.mutation(anyApi.auth.activateAdmin, {
        adminToken: superadmin.token,
        accessId: regular.accessId!,
      }),
    ).resolves.toEqual({ activated: true });
    await expect(
      t.mutation(anyApi.auth.grantPermission, {
        adminToken: superadmin.token,
        accessId: regular.accessId!,
        capability: "member_review",
      }),
    ).resolves.toEqual({ granted: true });
    await expect(
      t.mutation(anyApi.auth.revokePermission, {
        adminToken: superadmin.token,
        accessId: regular.accessId!,
        capability: "member_review",
      }),
    ).resolves.toEqual({ revoked: true });
  });
});
