import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import { BRANDED_TEAMS } from "../src/lib/branded-teams";
import schema from "./schema";
import { loadActiveTeamCatalog, planTeamCatalogSync } from "./teams";
import { convexModules } from "./test.setup";

const ADMIN_TOKEN = "team-catalog-admin-token";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedAdmin(t: ReturnType<typeof createTest>) {
  await t.run(async (ctx) => {
    await ctx.db.insert("adminSessions", {
      token: ADMIN_TOKEN,
      label: "Catalog Admin",
      expiresAt: Date.now() + 60_000,
      createdAt: Date.now(),
    });
  });
}

async function catalogRows(t: ReturnType<typeof createTest>) {
  return await t.run(async (ctx) => await (ctx.db as any).query("teamCatalog").collect());
}

describe("global team catalog sync", () => {
  it("dry-runs and applies the 40-entry manifest idempotently", async () => {
    const t = createTest();
    await seedAdmin(t);

    const dryRun = await t.mutation(anyApi.teams.syncTeamCatalog, {
      adminToken: ADMIN_TOKEN,
      dryRun: true,
    });
    expect(dryRun).toMatchObject({
      existing: 0,
      insert: 40,
      update: 0,
      unchanged: 0,
      conflict: 0,
      invalid: 0,
      delete: 0,
      resultingTotal: 40,
    });
    expect(await catalogRows(t)).toHaveLength(0);

    const applied = await t.mutation(anyApi.teams.syncTeamCatalog, {
      adminToken: ADMIN_TOKEN,
      dryRun: false,
    });
    expect(applied).toMatchObject({ insert: 40, resultingTotal: 40 });
    const firstRows = await catalogRows(t);
    expect(firstRows).toHaveLength(40);
    expect(firstRows.every((row: any) => row.active === true)).toBe(true);
    expect(new Set(firstRows.map((row: any) => row.key)).size).toBe(40);

    const idsByKey = new Map(firstRows.map((row: any) => [row.key, String(row._id)]));
    const rerun = await t.mutation(anyApi.teams.syncTeamCatalog, {
      adminToken: ADMIN_TOKEN,
      dryRun: false,
    });
    expect(rerun).toMatchObject({
      insert: 0,
      update: 0,
      unchanged: 40,
      delete: 0,
      resultingTotal: 40,
    });
    for (const row of await catalogRows(t)) {
      expect(String(row._id)).toBe(idsByKey.get(row.key));
    }
  });

  it("preserves operational active state and reports identity conflicts", async () => {
    const t = createTest();
    await seedAdmin(t);
    await t.mutation(anyApi.teams.syncTeamCatalog, {
      adminToken: ADMIN_TOKEN,
      dryRun: false,
    });
    await t.mutation(anyApi.teams.setTeamDisabled, {
      adminToken: ADMIN_TOKEN,
      code: "RM",
      disabled: true,
    });

    const ronda = (await catalogRows(t)).find((row: any) => row.key === "ronda-midlane");
    await t.run(async (ctx) => {
      await ctx.db.patch(ronda._id, { name: "Manual Ronda" });
    });
    const plan = await t.mutation(anyApi.teams.syncTeamCatalog, {
      adminToken: ADMIN_TOKEN,
      dryRun: true,
    });

    expect(plan.conflicts).toEqual([
      expect.objectContaining({
        key: "ronda-midlane",
        persistentName: "Manual Ronda",
        sourceName: "Ronda Midlane",
      }),
    ]);
    expect(plan.conflict).toBe(1);
    const preserved = (await catalogRows(t)).find(
      (row: any) => row.key === "ronda-midlane",
    );
    expect(preserved.active).toBe(false);
    expect(String(preserved._id)).toBe(String(ronda._id));
    const active = await t.run(async (ctx) => await loadActiveTeamCatalog(ctx));
    expect(active).toHaveLength(39);
    expect(active.some((team) => team.key === "ronda-midlane")).toBe(false);
    expect((await catalogRows(t)).some((row: any) => row.key === "ronda-midlane")).toBe(true);
  });

  it("rejects invalid source identities before planning inserts", () => {
    const missingLogo = { ...BRANDED_TEAMS[0], logoFile: "", logoSrc: "" };
    const plan = planTeamCatalogSync([], [missingLogo]);
    expect(plan).toMatchObject({ insert: 0, invalid: 1, resultingTotal: 0 });
    expect(plan.invalidEntries).toEqual(["ronda-midlane"]);
  });

  it("carries legacy disabled state into newly persisted rows", async () => {
    const t = createTest();
    await seedAdmin(t);
    await t.run(async (ctx) => {
      await ctx.db.insert("teamCatalogSettings", {
        disabledCodes: ["RM"],
        updatedAt: Date.now(),
      });
    });
    await t.mutation(anyApi.teams.syncTeamCatalog, {
      adminToken: ADMIN_TOKEN,
      dryRun: false,
    });
    const rows = await catalogRows(t);
    expect(rows.find((row: any) => row.code === "RM")?.active).toBe(false);
    expect(rows.filter((row: any) => row.active).length).toBe(39);
  });
});
