import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin, createTestSuperadmin } from "./test_admin_helpers";
import { BRANDED_TEAMS } from "../src/lib/branded-teams";
import { loadActiveTeamCatalog } from "./teams";

function createTest() { return convexTest(schema, convexModules); }
type Test = ReturnType<typeof createTest>;
const team = BRANDED_TEAMS[0];
async function seedCatalog(t: Test) {
  return t.run(async ctx => {
    await ctx.db.insert("teamCatalogSettings", { disabledCodes: [], updatedAt: 1 });
    const { key, index, name, code, accent, logoFile, logoSrc } = team;
    return ctx.db.insert("teamCatalog", { key, sourceIndex: index, name, code, accent, logoFile, logoSrc, active: true, createdAt: 1, updatedAt: 1 });
  });
}
async function snapshot(t: Test) {
  return t.run(async ctx => ({ catalog: await ctx.db.query("teamCatalog").collect(), settings: await ctx.db.query("teamCatalogSettings").collect() }));
}

describe("Team Management toggle capability", () => {
  it("rejects an active admin without team_management before either source changes", async () => {
    const t = createTest(); await seedCatalog(t);
    const adminToken = await t.run(ctx => createTestAdmin(ctx, "team-management-denied", ["hermes_ops"]));
    const before = await snapshot(t);
    await expect(t.mutation(api.teams.setTeamDisabled, { adminToken, code: team.code, disabled: true })).rejects.toThrow("Tidak memiliki izin 'team_management'.");
    expect(await snapshot(t)).toEqual(before);
  });

  // Missing/expired/pending/disabled sessions deny; granted admin/superadmin
  // admit the same catalog transition without changing generated identity semantics.
  it.each(["missing", "expired", "pending", "disabled"] as const)("rejects %s sessions without writes", async state => {
    const t = createTest(); await seedCatalog(t);
    const adminToken = "team-management-invalid";
    if (state !== "missing") await t.run(async ctx => {
      await createTestAdmin(ctx, adminToken, ["team_management"]);
      const session = await ctx.db.query("adminSessions").withIndex("by_token", q => q.eq("token", adminToken)).unique();
      if (state === "expired") await ctx.db.patch(session!._id, { expiresAt: 0 });
      else {
        const access = await ctx.db.query("adminAccess").withIndex("by_adminId", q => q.eq("adminId", session!.adminId!)).unique();
        await ctx.db.patch(access!._id, { status: state });
      }
    });
    const before = await snapshot(t);
    await expect(t.mutation(api.teams.setTeamDisabled, { adminToken, code: team.code, disabled: true })).rejects.toMatchObject({ data: { code: state === "expired" ? "ADMIN_SESSION_EXPIRED" : "ADMIN_SESSION_INVALID" } });
    expect(await snapshot(t)).toEqual(before);
  });

  it.each(["admin", "superadmin"] as const)("preserves public catalog readback, normalization and identity for granted %s", async role => {
    const t = createTest(); const id = await seedCatalog(t);
    const adminToken = await t.run(ctx => role === "superadmin"
      ? createTestSuperadmin(ctx, `team-management-authorized-${role}`)
      : createTestAdmin(ctx, `team-management-authorized-${role}`, ["team_management"]));
    const identity = { key: team.key, name: team.name, code: team.code, accent: team.accent, logoFile: team.logoFile, logoSrc: team.logoSrc, sourceIndex: team.index, createdAt: 1 };
    await expect(t.mutation(api.teams.setTeamDisabled, { adminToken, code: ` ${team.code.toLowerCase()} `, disabled: true })).resolves.toEqual({ disabledCodes: [team.code] });
    await expect(t.query(api.teams.getTeamCatalogSettings, {})).resolves.toMatchObject({ disabledCodes: [team.code], catalog: [expect.objectContaining({ ...identity, active: false })] });
    expect(await t.run(ctx => loadActiveTeamCatalog(ctx))).toEqual([]);
    await t.mutation(api.teams.setTeamDisabled, { adminToken, code: team.code, disabled: false });
    await expect(t.query(api.teams.getTeamCatalogSettings, {})).resolves.toMatchObject({ disabledCodes: [], catalog: [expect.objectContaining({ ...identity, active: true })] });
    expect(await t.run(ctx => loadActiveTeamCatalog(ctx))).toEqual([team]);
    expect(await t.run(ctx => ctx.db.get(id))).toMatchObject(identity);
  });
});
