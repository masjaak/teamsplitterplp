import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { anyApi } from "convex/server";
import { convexTest } from "convex-test";
import schema from "./schema";
import { convexModules } from "./test.setup";

const TEST_SECRET = "test-owner-migration-secret";
const NOW = new Date("2026-08-21T07:00:00.000Z").getTime();

function createTest() {
  return convexTest(schema, convexModules);
}

let previousSecret: string | undefined;

beforeEach(() => {
  previousSecret = process.env.ADMIN_OWNER_MIGRATION_SECRET;
  process.env.ADMIN_OWNER_MIGRATION_SECRET = TEST_SECRET;
});

afterEach(() => {
  if (previousSecret === undefined) delete process.env.ADMIN_OWNER_MIGRATION_SECRET;
  else process.env.ADMIN_OWNER_MIGRATION_SECRET = previousSecret;
});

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
    return { adminId, accessId };
  });
}

describe("one-time owner Superadmin promotion", () => {
  it("promotes the exact canonical target and creates exactly one access row", async () => {
    const t = createTest();
    const owner = await seedAdmin(t, "masjak");
    const unrelated = await seedAdmin(t, "other", {
      role: "admin",
      status: "pending",
      permissions: ["member_review"],
    });

    await expect(
      t.mutation(anyApi.admin_owner_migration.promoteMasjakToSuperadmin, {
        adminId: owner.adminId,
        migrationSecret: TEST_SECRET,
      }),
    ).resolves.toMatchObject({ promoted: true });

    const state = await t.run(async (ctx) => ({
      ownerAccess: await ctx.db
        .query("adminAccess")
        .withIndex("by_adminId", (q) => q.eq("adminId", owner.adminId))
        .collect(),
      unrelated: await ctx.db
        .query("adminAccess")
        .withIndex("by_adminId", (q) => q.eq("adminId", unrelated.adminId))
        .unique(),
    }));
    expect(state.ownerAccess).toHaveLength(1);
    expect(state.ownerAccess[0]).toMatchObject({ role: "superadmin", status: "active" });
    expect(state.unrelated).toMatchObject({ role: "admin", status: "pending" });
  });

  it("is idempotent and never duplicates or changes unrelated access", async () => {
    const t = createTest();
    const owner = await seedAdmin(t, "masjak", {
      role: "superadmin",
      status: "active",
      permissions: ["member_review"],
    });
    const other = await seedAdmin(t, "other", { role: "admin", status: "active" });

    await t.mutation(anyApi.admin_owner_migration.promoteMasjakToSuperadmin, {
      adminId: owner.adminId,
      migrationSecret: TEST_SECRET,
    });
    await t.mutation(anyApi.admin_owner_migration.promoteMasjakToSuperadmin, {
      adminId: owner.adminId,
      migrationSecret: TEST_SECRET,
    });

    const state = await t.run(async (ctx) => ({
      ownerAccess: await ctx.db
        .query("adminAccess")
        .withIndex("by_adminId", (q) => q.eq("adminId", owner.adminId))
        .collect(),
      otherAccess: await ctx.db
        .query("adminAccess")
        .withIndex("by_adminId", (q) => q.eq("adminId", other.adminId))
        .unique(),
    }));
    expect(state.ownerAccess).toHaveLength(1);
    expect(state.ownerAccess[0].permissions).toEqual(["member_review"]);
    expect(state.otherAccess).toMatchObject({ role: "admin", status: "active" });
  });

  it.each([
    ["zero canonical targets", ["other"], "other"],
    ["duplicate canonical targets", ["masjak", "MASJAK"], "masjak"],
  ] as const)("rejects %s before mutation", async (_name, usernames) => {
    const t = createTest();
    const seeded = [];
    for (const username of usernames) seeded.push(await seedAdmin(t, username));
    const target = seeded[0];

    await expect(
      t.mutation(anyApi.admin_owner_migration.promoteMasjakToSuperadmin, {
        adminId: target.adminId,
        migrationSecret: TEST_SECRET,
      }),
    ).rejects.toThrow();
    await expect(t.run(async (ctx) => ctx.db.query("adminAccess").collect())).resolves.toHaveLength(
      0,
    );
  });
});
