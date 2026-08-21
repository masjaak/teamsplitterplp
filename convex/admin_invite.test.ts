import { describe, expect, it } from "vitest";
import { anyApi } from "convex/server";
import { convexTest } from "convex-test";
import schema from "./schema";
import { convexModules } from "./test.setup";

const NOW = new Date("2026-08-21T07:00:00.000Z").getTime();
const GENERIC_INVITE_ERROR = "PIN undangan tidak valid atau sudah tidak berlaku.";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedAdmin(
  t: ReturnType<typeof createTest>,
  username: string,
  access: { role: string; status: string; permissions?: string[] },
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
    const accessId = await ctx.db.insert("adminAccess", {
      clerkUserId: "",
      adminId,
      role: access.role,
      status: access.status,
      permissions: access.permissions ?? [],
      createdAt: NOW,
      updatedAt: NOW,
    });
    return { adminId, accessId, token };
  });
}

async function readInvites(t: ReturnType<typeof createTest>) {
  return await t.run(async (ctx) => {
    // The table is intentionally introduced by this test before the schema implementation.
    // @ts-expect-error adminInvites is the contract under test.
    return await ctx.db.query("adminInvites").collect();
  });
}

describe("Admin invite lifecycle", () => {
  it("lets only an active Superadmin generate a hashed, expiring invite", async () => {
    const t = createTest();
    const owner = await seedAdmin(t, "owner", { role: "superadmin", status: "active" });

    const result = await t.action(anyApi.auth.createAdminInvite, {
      adminToken: owner.token,
      permissions: ["tournament_management", "member_review"],
      expiresInDays: 7,
    });

    expect(result.code).toMatch(/^PLP-[A-Z2-9]{4}(?:-[A-Z2-9]{4}){3}$/);
    expect(result.permissions).toEqual(["tournament_management", "member_review"]);

    const rows = await readInvites(t);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      status: "active",
      permissions: ["tournament_management", "member_review"],
      createdByAdminId: owner.adminId,
    });
    expect(rows[0].codeHash).toHaveLength(64);
    expect(JSON.stringify(rows[0])).not.toContain(result.code);
    expect(rows[0].expiresAt).toBeGreaterThan(rows[0].createdAt);
  });

  it.each([
    ["regular", "admin", "active"],
    ["disabled", "admin", "disabled"],
    ["pending", "admin", "pending"],
  ] as const)("denies invite generation for %s Admin", async (_name, role, status) => {
    const t = createTest();
    const admin = await seedAdmin(t, "blocked", { role, status });

    await expect(
      t.action(anyApi.auth.createAdminInvite, {
        adminToken: admin.token,
        permissions: ["member_review"],
      }),
    ).rejects.toThrow();
  });

  it("keeps Admin management Superadmin-only and applies grant/revoke/disable immediately", async () => {
    const t = createTest();
    const owner = await seedAdmin(t, "owner", { role: "superadmin", status: "active" });
    const regular = await seedAdmin(t, "regular", {
      role: "admin",
      status: "active",
      permissions: ["admin_management"],
    });
    const disabled = await seedAdmin(t, "disabled", { role: "admin", status: "disabled" });

    await expect(
      t.query(anyApi.auth.listAdminInvites, { adminToken: regular.token }),
    ).rejects.toThrow();
    await expect(
      t.query(anyApi.auth.listAdminInvites, { adminToken: disabled.token }),
    ).rejects.toThrow();

    await t.mutation(anyApi.auth.grantPermission, {
      adminToken: owner.token,
      accessId: regular.accessId,
      capability: "member_review",
    });
    await expect(t.run(async (ctx) => ctx.db.get(regular.accessId!))).resolves.toMatchObject({
      permissions: ["admin_management", "member_review"],
    });
    await t.mutation(anyApi.auth.revokePermission, {
      adminToken: owner.token,
      accessId: regular.accessId,
      capability: "member_review",
    });
    await expect(t.run(async (ctx) => ctx.db.get(regular.accessId!))).resolves.toMatchObject({
      permissions: ["admin_management"],
    });
    await t.mutation(anyApi.auth.disableAdmin, {
      adminToken: owner.token,
      accessId: regular.accessId,
    });
    await expect(t.run(async (ctx) => ctx.db.get(regular.accessId!))).resolves.toMatchObject({
      status: "disabled",
    });

    await expect(
      t.mutation(anyApi.auth.disableAdmin, {
        adminToken: owner.token,
        accessId: owner.accessId,
      }),
    ).rejects.toThrow("superadmin sendiri");
    await expect(
      t.mutation(anyApi.auth.deleteAdmin, {
        adminToken: owner.token,
        id: owner.adminId,
      }),
    ).rejects.toThrow("superadmin sendiri");
  });

  it("registers one active Admin, copies permissions, and consumes the invite", async () => {
    const t = createTest();
    const owner = await seedAdmin(t, "owner", { role: "superadmin", status: "active" });
    const invite = await t.action(anyApi.auth.createAdminInvite, {
      adminToken: owner.token,
      permissions: ["member_review", "announcements"],
      expiresInDays: 7,
    });

    await expect(
      t.action(anyApi.auth.registerAdminWithInvite, {
        inviteCode: invite.code,
        username: "new-admin",
        label: "New Admin",
        password: "safe-test-password",
      }),
    ).resolves.toEqual({ username: "new-admin" });

    const state = await t.run(async (ctx) => {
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
      // @ts-expect-error adminInvites is the contract under test.
      const invites = await ctx.db.query("adminInvites").collect();
      return { admin, access, invite: invites[0] };
    });

    expect(state.access).toMatchObject({
      role: "admin",
      status: "active",
      permissions: ["member_review", "announcements"],
    });
    expect(state.invite).toMatchObject({ status: "used", usedByAdminId: state.admin?._id });
    expect(JSON.stringify(state)).not.toContain("safe-test-password");
    await expect(
      t.action(anyApi.auth.loginAdmin, {
        username: "new-admin",
        password: "safe-test-password",
      }),
    ).resolves.toMatchObject({ label: "New Admin" });
  }, 30_000);

  it("rejects invalid, used, revoked, and expired codes without revealing lifecycle state", async () => {
    const t = createTest();
    const owner = await seedAdmin(t, "owner", { role: "superadmin", status: "active" });
    const invite = await t.action(anyApi.auth.createAdminInvite, {
      adminToken: owner.token,
      permissions: ["member_review"],
    });

    await expect(
      t.action(anyApi.auth.registerAdminWithInvite, {
        inviteCode: "PLP-AAAA-BBBB-CCCC-DDDD",
        username: "missing",
        password: "safe-test-password",
      }),
    ).rejects.toThrow(GENERIC_INVITE_ERROR);

    await t.action(anyApi.auth.registerAdminWithInvite, {
      inviteCode: invite.code,
      username: "used-once",
      password: "safe-test-password",
    });
    await expect(
      t.action(anyApi.auth.registerAdminWithInvite, {
        inviteCode: invite.code,
        username: "used-twice",
        password: "safe-test-password",
      }),
    ).rejects.toThrow(GENERIC_INVITE_ERROR);

    const revoked = await t.action(anyApi.auth.createAdminInvite, {
      adminToken: owner.token,
      permissions: [],
    });
    const revokedRow = (await readInvites(t)).find(
      (row) => row.codeHash !== undefined && row.status === "active",
    );
    await t.mutation(anyApi.auth.revokeAdminInvite, {
      adminToken: owner.token,
      inviteId: revokedRow._id,
    });
    await expect(
      t.action(anyApi.auth.registerAdminWithInvite, {
        inviteCode: revoked.code,
        username: "revoked",
        password: "safe-test-password",
      }),
    ).rejects.toThrow(GENERIC_INVITE_ERROR);

    const expired = await t.action(anyApi.auth.createAdminInvite, {
      adminToken: owner.token,
      permissions: [],
    });
    const expiredRow = (await readInvites(t)).find(
      (row) => row.status === "active" && row._id !== revokedRow._id,
    );
    await t.run(async (ctx) => {
      // @ts-expect-error adminInvites is the contract under test.
      await ctx.db.patch(expiredRow._id, { expiresAt: Date.now() - 1 });
    });
    await expect(
      t.action(anyApi.auth.registerAdminWithInvite, {
        inviteCode: expired.code,
        username: "expired",
        password: "safe-test-password",
      }),
    ).rejects.toThrow(GENERIC_INVITE_ERROR);
    expect((await readInvites(t)).find((row) => row._id === expiredRow._id).status).toBe("expired");
  }, 60_000);

  it("does not consume an invite on username collision", async () => {
    const t = createTest();
    const owner = await seedAdmin(t, "owner", { role: "superadmin", status: "active" });
    await seedAdmin(t, "already-used", { role: "admin", status: "active" });
    const invite = await t.action(anyApi.auth.createAdminInvite, {
      adminToken: owner.token,
      permissions: ["member_review"],
    });

    await expect(
      t.action(anyApi.auth.registerAdminWithInvite, {
        inviteCode: invite.code,
        username: "already-used",
        password: "safe-test-password",
      }),
    ).rejects.toThrow("Username sudah dipakai.");
    expect((await readInvites(t))[0].status).toBe("active");
  });

  it("allows exactly one winner when two registrations race for one invite", async () => {
    const t = createTest();
    const owner = await seedAdmin(t, "owner", { role: "superadmin", status: "active" });
    const invite = await t.action(anyApi.auth.createAdminInvite, {
      adminToken: owner.token,
      permissions: ["member_review"],
    });

    const results = await Promise.allSettled([
      t.action(anyApi.auth.registerAdminWithInvite, {
        inviteCode: invite.code,
        username: "race-one",
        password: "safe-test-password",
      }),
      t.action(anyApi.auth.registerAdminWithInvite, {
        inviteCode: invite.code,
        username: "race-two",
        password: "safe-test-password",
      }),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(
      await t.run(async (ctx) =>
        (await ctx.db.query("admins").collect()).filter((row) =>
          ["race-one", "race-two"].includes(row.username),
        ),
      ),
    ).toHaveLength(1);
  }, 30_000);
});
