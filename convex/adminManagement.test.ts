import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { api } from "./_generated/api";

const NOW = Date.parse("2026-08-21T07:00:00.000Z");

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedAdmin(
  t: ReturnType<typeof createTest>,
  input: {
    token: string;
    role?: "superadmin" | "admin";
    status?: "active" | "pending" | "disabled";
    permissions?: string[];
    withAccess?: boolean;
  },
) {
  return t.run(async (ctx) => {
    const adminId = await ctx.db.insert("admins", {
      username: input.token,
      passwordHash: "test-hash",
      salt: "test-salt",
      iterations: 1,
      label: input.token,
      createdAt: NOW,
    });
    await ctx.db.insert("adminSessions", {
      token: input.token,
      adminId,
      expiresAt: Date.now() + 60_000,
      createdAt: NOW,
    });
    const accessId =
      input.withAccess === false
        ? undefined
        : await ctx.db.insert("adminAccess", {
            clerkUserId: "",
            adminId,
            role: input.role ?? "admin",
            status: input.status ?? "active",
            permissions: input.permissions ?? [],
            createdAt: NOW,
            updatedAt: NOW,
          });
    return { adminId, accessId };
  });
}

describe("canonical Admin management list", () => {
  it("allows an active Superadmin with empty permissions", async () => {
    const t = createTest();
    const owner = await seedAdmin(t, {
      token: "owner-list-token-123456",
      role: "superadmin",
      permissions: [],
    });

    const rows = await t.query(anyApi.auth.listAdminAccess, {
      adminToken: "owner-list-token-123456",
    });

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      adminId: owner.adminId,
      accessId: owner.accessId,
      role: "superadmin",
      status: "active",
      permissions: [],
    });
  });

  it("includes legacy Admin accounts without access rows as unconfigured", async () => {
    const t = createTest();
    await seedAdmin(t, {
      token: "owner-legacy-list-token-123456",
      role: "superadmin",
    });
    const regular = await seedAdmin(t, {
      token: "regular-legacy-list-token-123456",
      permissions: ["member_review"],
    });
    const legacy = await seedAdmin(t, {
      token: "legacy-list-token-123456",
      withAccess: false,
    });

    const rows = await t.query(anyApi.auth.listAdminAccess, {
      adminToken: "owner-legacy-list-token-123456",
    });
    const regularRow = rows.find((row) => row.adminId === regular.adminId);
    const legacyRow = rows.find((row) => row.adminId === legacy.adminId);

    expect(rows).toHaveLength(3);
    expect(regularRow).toMatchObject({
      role: "admin",
      status: "active",
      permissions: ["member_review"],
      accessId: regular.accessId,
    });
    expect(legacyRow).toMatchObject({
      role: null,
      status: "unconfigured",
      permissions: [],
      accessId: null,
    });
  });

  it("serializes a Superadmin plus multiple legacy Admin rows through the public query", async () => {
    const t = createTest();
    const owner = await seedAdmin(t, {
      token: "owner-runtime-list-token-123456",
      role: "superadmin",
      permissions: [],
    });
    const regular = await seedAdmin(t, {
      token: "regular-runtime-list-token-123456",
      role: "admin",
      status: "active",
      permissions: ["member_review"],
    });
    const legacy = await Promise.all(
      ["legacy-runtime-1", "legacy-runtime-2", "legacy-runtime-3"].map((token) =>
        seedAdmin(t, { token, withAccess: false }),
      ),
    );

    const rows = await t.query(api.auth.listAdminAccess, {
      adminToken: "owner-runtime-list-token-123456",
    });

    expect(rows).toHaveLength(5);
    expect(rows.find((row) => row.adminId === owner.adminId)).toMatchObject({
      role: "superadmin",
      status: "active",
      permissions: [],
      accessId: owner.accessId,
    });
    expect(rows.find((row) => row.adminId === regular.adminId)).toMatchObject({
      role: "admin",
      status: "active",
      permissions: ["member_review"],
      accessId: regular.accessId,
    });
    for (const { adminId } of legacy) {
      expect(rows.find((row) => row.adminId === adminId)).toMatchObject({
        role: null,
        status: "unconfigured",
        permissions: [],
        accessId: null,
        lastLoginAt: null,
      });
    }
  });

  it.each(["admin", "pending", "disabled"] as const)(
    "denies a non-active Superadmin state: %s",
    async (state) => {
      const t = createTest();
      await seedAdmin(t, {
        token: `denied-${state}-list-token-123456`,
        role: "admin",
        status: state === "admin" ? "active" : state,
      });

      await expect(
        t.query(anyApi.auth.listAdminAccess, {
          adminToken: `denied-${state}-list-token-123456`,
        }),
      ).rejects.toThrow("Akses admin ditolak.");
    },
  );

  it("rejects duplicate access rows deterministically", async () => {
    const t = createTest();
    await seedAdmin(t, {
      token: "duplicate-list-owner-token-123456",
      role: "superadmin",
    });
    const target = await seedAdmin(t, {
      token: "duplicate-list-target-token-123456",
      role: "admin",
    });
    await t.run(async (ctx) => {
      await ctx.db.insert("adminAccess", {
        clerkUserId: "",
        adminId: target.adminId,
        role: "admin",
        status: "active",
        permissions: [],
        createdAt: NOW,
        updatedAt: NOW,
      });
    });

    await expect(
      t.query(anyApi.auth.listAdminAccess, {
        adminToken: "duplicate-list-owner-token-123456",
      }),
    ).rejects.toThrow("Data akses Admin duplikat.");
  });

  it("rejects a dangling access row deterministically", async () => {
    const t = createTest();
    await seedAdmin(t, {
      token: "dangling-list-owner-token-123456",
      role: "superadmin",
    });
    const target = await seedAdmin(t, {
      token: "dangling-list-target-token-123456",
      role: "admin",
    });
    await t.run(async (ctx) => {
      await ctx.db.delete(target.adminId);
    });

    await expect(
      t.query(api.auth.listAdminAccess, {
        adminToken: "dangling-list-owner-token-123456",
      }),
    ).rejects.toThrow("Data akses Admin menggantung.");
  });
});
