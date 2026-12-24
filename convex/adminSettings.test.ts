import { webcrypto } from "node:crypto";
import { anyApi } from "convex/server";
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";

const NOW = Date.parse("2026-08-21T07:00:00.000Z");

async function hashPassword(
  password: string,
  saltHex: string,
  iterations: number,
): Promise<string> {
  const key = await webcrypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveBits"],
  );
  const bits = await webcrypto.subtle.deriveBits(
    { name: "PBKDF2", salt: Buffer.from(saltHex, "hex"), iterations, hash: "SHA-256" },
    key,
    256,
  );
  return Buffer.from(bits).toString("hex");
}

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedAdmin(
  t: ReturnType<typeof createTest>,
  username: string,
  password: string,
  role: "superadmin" | "admin" = "superadmin",
) {
  const salt = "00112233445566778899aabbccddeeff";
  const iterations = 1;
  const passwordHash = await hashPassword(password, salt, iterations);
  return t.run(async (ctx) => {
    const adminId = await ctx.db.insert("admins", {
      username,
      passwordHash,
      salt,
      iterations,
      label: username,
      createdAt: NOW,
    });
    const token = `settings-${username}-token-123456`;
    await ctx.db.insert("adminSessions", {
      token,
      adminId,
      expiresAt: Date.now() + 60_000,
      createdAt: NOW,
      label: username,
    });
    const accessId = await ctx.db.insert("adminAccess", {
      clerkUserId: "",
      adminId,
      role,
      status: "active",
      permissions: [],
      createdAt: NOW,
      updatedAt: NOW,
    });
    return { adminId, accessId, token, passwordHash };
  });
}

describe("Admin self-service settings", () => {
  it("updates display name and safely normalizes a username without replacing the session identity", async () => {
    const t = createTest();
    const owner = await seedAdmin(t, "owner", "old-password");

    await expect(
      t.mutation(anyApi.auth.updateMyAdminProfile, {
        adminToken: owner.token,
        username: "  NewOwner ",
        displayName: "Reza Pahlevi",
      }),
    ).resolves.toEqual({ updated: true, username: "newowner", displayName: "Reza Pahlevi" });

    await expect(t.run(async (ctx) => ctx.db.get(owner.adminId))).resolves.toMatchObject({
      username: "newowner",
      label: "Reza Pahlevi",
    });
    await expect(
      t.query(anyApi.auth.getCurrentAdmin, { adminToken: owner.token }),
    ).resolves.toMatchObject({ _id: owner.adminId, username: "newowner", label: "Reza Pahlevi" });
    await expect(
      t.query(anyApi.auth.getCurrentAdminAccess, { adminToken: owner.token }),
    ).resolves.toMatchObject({ role: "superadmin", status: "active", permissions: [] });
  });

  it("verifies the current password, rotates the hash, preserves the current session, and invalidates other sessions", async () => {
    const t = createTest();
    const owner = await seedAdmin(t, "owner", "old-password");
    const otherToken = "settings-owner-other-session-123456";
    await t.run(async (ctx) => {
      await ctx.db.insert("adminSessions", {
        token: otherToken,
        adminId: owner.adminId,
        expiresAt: Date.now() + 60_000,
        createdAt: NOW,
      });
    });

    await expect(
      t.action(anyApi.auth.changeMyAdminPassword, {
        adminToken: owner.token,
        currentPassword: "wrong-password",
        newPassword: "new-password",
      }),
    ).rejects.toThrow("Password saat ini salah.");

    await expect(
      t.action(anyApi.auth.changeMyAdminPassword, {
        adminToken: owner.token,
        currentPassword: "old-password",
        newPassword: "new-password",
      }),
    ).resolves.toEqual({ changed: true, invalidatedOtherSessions: true });

    const state = await t.run(async (ctx) => ({
      admin: await ctx.db.get(owner.adminId),
      sessions: await ctx.db.query("adminSessions").collect(),
      audits: await ctx.db.query("adminAuditLogs").collect(),
    }));
    expect(state.admin?.passwordHash).not.toBe(owner.passwordHash);
    expect(JSON.stringify(state)).not.toContain("old-password");
    expect(JSON.stringify(state)).not.toContain("new-password");
    expect(state.sessions.map((session) => session.token)).toContain(owner.token);
    expect(state.sessions.map((session) => session.token)).not.toContain(otherToken);
    expect(state.audits).toContainEqual(
      expect.objectContaining({ action: "admin_password_changed", actorAdminId: owner.adminId }),
    );

    await expect(
      t.action(anyApi.auth.loginAdmin, { username: "owner", password: "new-password" }),
    ).resolves.toMatchObject({ label: "owner" });
    await expect(
      t.action(anyApi.auth.loginAdmin, { username: "owner", password: "old-password" }),
    ).rejects.toThrow("Username atau password salah.");
  }, 20_000);

  it("keeps an account locked however many other usernames fail afterwards", async () => {
    const t = createTest();
    await seedAdmin(t, "owner", "owner-password");
    await t.run(async (ctx) => {
      const attemptedAt = Date.now() - 1_000;
      for (let i = 0; i < 10; i += 1)
        await ctx.db.insert("pinAttempts", { success: false, attemptedAt, key: "owner" });
      for (let i = 0; i < 250; i += 1)
        await ctx.db.insert("pinAttempts", {
          success: false,
          attemptedAt: attemptedAt + 1,
          key: `noise-${i}`,
        });
    });
    await expect(
      t.action(anyApi.auth.loginAdmin, { username: "owner", password: "owner-password" }),
    ).rejects.toThrow("Terlalu banyak percobaan login.");
  });

  it("counts each attempt before checking the password, so parallel guesses share one limit", async () => {
    const t = createTest();
    const reserve = () => t.mutation(anyApi.auth._reserveLoginAttempt, { key: "owner" });
    const results = await Promise.all(Array.from({ length: 25 }, reserve));
    expect(results.filter((result) => result.allowed)).toHaveLength(10);
  });

  it("does not count successful logins toward the limit", async () => {
    const t = createTest();
    await seedAdmin(t, "owner", "owner-password");
    for (let i = 0; i < 11; i += 1)
      await expect(
        t.action(anyApi.auth.loginAdmin, { username: "owner", password: "owner-password" }),
      ).resolves.toMatchObject({ label: "owner" });
  }, 20_000);
});
