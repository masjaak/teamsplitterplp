import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { anyApi } from "convex/server";
import { convexTest } from "convex-test";
import schema from "./schema";
import { convexModules } from "./test.setup";

const TEST_BOOTSTRAP_PIN = "test-only-superadmin-bootstrap-pin";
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
      expiresAt: Date.now() + 60 * 60 * 1000,
      createdAt: NOW,
      lastUsedAt: NOW,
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

let previousBootstrapPin: string | undefined;
let previousLegacyPin: string | undefined;

beforeEach(() => {
  previousBootstrapPin = process.env.SUPERADMIN_BOOTSTRAP_PIN;
  previousLegacyPin = process.env.ADMIN_PIN;
  process.env.SUPERADMIN_BOOTSTRAP_PIN = TEST_BOOTSTRAP_PIN;
  delete process.env.ADMIN_PIN;
});

afterEach(() => {
  if (previousBootstrapPin === undefined) delete process.env.SUPERADMIN_BOOTSTRAP_PIN;
  else process.env.SUPERADMIN_BOOTSTRAP_PIN = previousBootstrapPin;
  if (previousLegacyPin === undefined) delete process.env.ADMIN_PIN;
  else process.env.ADMIN_PIN = previousLegacyPin;
});

describe("admin bootstrap state machine", () => {
  // States: no_active_superadmin → bootstrap_available → active_superadmin.
  // Events: access_loaded, valid_pin, invalid_pin, missing_config, existing_superadmin.
  // Invalid transitions preserve the current Admin identity and access row.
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

  it("promotes the current Admin with the dedicated bootstrap PIN", async () => {
    const t = createTest();
    const admin = await seedAdmin(t, "owner", { role: "admin", status: "pending" });

    await expect(
      t.mutation(anyApi.auth.bootstrapSuperadmin, {
        adminToken: admin.token,
        bootstrapPin: TEST_BOOTSTRAP_PIN,
      }),
    ).resolves.toEqual({ bootstrapped: true, alreadySuperadmin: false });

    await expect(
      t.query(anyApi.auth.getCurrentAdminAccess, { adminToken: admin.token }),
    ).resolves.toMatchObject({
      role: "superadmin",
      status: "active",
      bootstrapAvailable: false,
      hasSuperadmin: true,
    });

    await expect(
      t.run(async (ctx) => {
        const access = await ctx.db
          .query("adminAccess")
          .withIndex("by_adminId", (q) => q.eq("adminId", admin.adminId))
          .unique();
        return { adminId: access?.adminId, metadata: access?.createdBy ?? access?.approvedBy };
      }),
    ).resolves.toMatchObject({ adminId: admin.adminId });
  });

  it("rejects a wrong bootstrap PIN without changing the access row", async () => {
    const t = createTest();
    const admin = await seedAdmin(t, "owner", { role: "admin", status: "pending" });

    await expect(
      t.mutation(anyApi.auth.bootstrapSuperadmin, {
        adminToken: admin.token,
        bootstrapPin: "definitely-not-the-configured-pin",
      }),
    ).rejects.toThrow("PIN bootstrap Superadmin salah.");

    await expect(
      t.query(anyApi.auth.getCurrentAdminAccess, { adminToken: admin.token }),
    ).resolves.toMatchObject({ role: "admin", status: "pending" });
  });

  it("reports missing bootstrap configuration distinctly", async () => {
    const t = createTest();
    const admin = await seedAdmin(t, "owner");
    delete process.env.SUPERADMIN_BOOTSTRAP_PIN;

    await expect(
      t.mutation(anyApi.auth.bootstrapSuperadmin, {
        adminToken: admin.token,
        bootstrapPin: "not-used",
      }),
    ).rejects.toThrow("PIN bootstrap Superadmin belum dikonfigurasi di server.");
  });

  it("does not persist or return the bootstrap secret", async () => {
    const t = createTest();
    const admin = await seedAdmin(t, "owner");

    const result = await t.mutation(anyApi.auth.bootstrapSuperadmin, {
      adminToken: admin.token,
      bootstrapPin: TEST_BOOTSTRAP_PIN,
    });
    const rows = await t.run(async (ctx) => ({
      access: await ctx.db.query("adminAccess").collect(),
      admins: await ctx.db.query("admins").collect(),
      sessions: await ctx.db.query("adminSessions").collect(),
    }));

    expect(JSON.stringify(result)).not.toContain(TEST_BOOTSTRAP_PIN);
    expect(JSON.stringify(rows)).not.toContain(TEST_BOOTSTRAP_PIN);
  });

  it("closes bootstrap for another Admin once a Superadmin exists", async () => {
    const t = createTest();
    const owner = await seedAdmin(t, "owner", { role: "superadmin", status: "active" });
    const regular = await seedAdmin(t, "regular", { role: "admin", status: "pending" });

    await expect(
      t.mutation(anyApi.auth.bootstrapSuperadmin, {
        adminToken: regular.token,
        bootstrapPin: TEST_BOOTSTRAP_PIN,
      }),
    ).rejects.toThrow("Superadmin pertama sudah diaktifkan.");

    await expect(
      t.query(anyApi.auth.getCurrentAdminAccess, { adminToken: owner.token }),
    ).resolves.toMatchObject({ role: "superadmin", status: "active" });
    await expect(
      t.query(anyApi.auth.getCurrentAdminAccess, { adminToken: regular.token }),
    ).resolves.toMatchObject({ role: "admin", status: "pending", bootstrapAvailable: false });
  });

  it("allows the current active Superadmin to retry idempotently without a PIN", async () => {
    const t = createTest();
    const admin = await seedAdmin(t, "owner", { role: "superadmin", status: "active" });
    delete process.env.SUPERADMIN_BOOTSTRAP_PIN;

    await expect(
      t.mutation(anyApi.auth.bootstrapSuperadmin, {
        adminToken: admin.token,
        bootstrapPin: "",
      }),
    ).resolves.toEqual({ bootstrapped: false, alreadySuperadmin: true });
  });
});

describe("Superadmin-owned Admin provisioning", () => {
  it("creates an active Admin with selected existing capabilities and no PIN", async () => {
    const t = createTest();
    const superadmin = await seedAdmin(t, "owner", { role: "superadmin", status: "active" });
    process.env.ADMIN_PIN = "legacy-master-pin-that-must-not-be-read";

    await expect(
      t.action(anyApi.auth.createAdmin, {
        adminToken: superadmin.token,
        username: "new-admin",
        password: "safe-test-password",
        label: "New Admin",
        permissions: ["member_review", "announcements"],
      }),
    ).resolves.toEqual({ username: "new-admin" });

    const created = await t.run(async (ctx) => {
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
      return { admin, access };
    });

    expect(created.access).toMatchObject({
      role: "admin",
      status: "active",
      permissions: ["member_review", "announcements"],
      createdBy: String(superadmin.adminId),
      approvedBy: String(superadmin.adminId),
    });
    expect(JSON.stringify(created)).not.toContain("safe-test-password");
    await expect(
      t.action(anyApi.auth.loginAdmin, {
        username: "new-admin",
        password: "safe-test-password",
      }),
    ).resolves.toMatchObject({ label: "New Admin" });
  });

  it("rejects invalid capabilities at the provisioning boundary", async () => {
    const t = createTest();
    const superadmin = await seedAdmin(t, "owner", { role: "superadmin", status: "active" });

    await expect(
      t.action(anyApi.auth.createAdmin, {
        adminToken: superadmin.token,
        username: "new-admin",
        password: "safe-test-password",
        permissions: ["not-a-capability"],
      }),
    ).rejects.toThrow("Capability tidak valid.");
  });

  it.each([
    ["regular", "active"],
    ["pending", "pending"],
    ["disabled", "disabled"],
  ] as const)("denies %s Admin provisioning", async (_name, status) => {
    const t = createTest();
    const regular = await seedAdmin(t, "regular", { role: "admin", status });

    await expect(
      t.action(anyApi.auth.createAdmin, {
        adminToken: regular.token,
        username: "blocked-admin",
        password: "safe-test-password",
        permissions: ["member_review"],
      }),
    ).rejects.toThrow();
  });

  it("keeps every Admin-management endpoint Superadmin-only", async () => {
    const t = createTest();
    const superadmin = await seedAdmin(t, "owner", { role: "superadmin", status: "active" });
    const regular = await seedAdmin(t, "regular", {
      role: "admin",
      status: "active",
      permissions: ["admin_management", "member_review"],
    });
    const target = await seedAdmin(t, "target", { role: "admin", status: "pending" });

    await expect(t.query(anyApi.auth.listAdmins, { adminToken: regular.token })).rejects.toThrow();
    await expect(
      t.query(anyApi.auth.listAdminAccess, { adminToken: regular.token }),
    ).rejects.toThrow();
    await expect(
      t.mutation(anyApi.auth.deleteAdmin, { adminToken: regular.token, id: target.adminId }),
    ).rejects.toThrow();
    await expect(
      t.mutation(anyApi.auth.activateAdmin, {
        adminToken: regular.token,
        accessId: target.accessId!,
      }),
    ).rejects.toThrow();
    await expect(
      t.mutation(anyApi.auth.disableAdmin, {
        adminToken: regular.token,
        accessId: target.accessId!,
      }),
    ).rejects.toThrow();
    await expect(
      t.mutation(anyApi.auth.grantPermission, {
        adminToken: regular.token,
        accessId: target.accessId!,
        capability: "member_review",
      }),
    ).rejects.toThrow();
    await expect(
      t.mutation(anyApi.auth.revokePermission, {
        adminToken: regular.token,
        accessId: target.accessId!,
        capability: "member_review",
      }),
    ).rejects.toThrow();

    await expect(t.query(anyApi.auth.listAdmins, { adminToken: superadmin.token })).resolves.toHaveLength(3);
    await expect(t.run(async (ctx) => ctx.db.get(target.adminId))).resolves.not.toBeNull();
  });
});
