import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin, requireAdminCapability } from "./admin_auth";
import { BRANDED_TEAMS, type BrandedTeam } from "../src/lib/branded-teams";

type CatalogRow = {
  _id?: unknown;
  key: string;
  sourceIndex: number;
  name: string;
  code: string;
  accent: string;
  logoFile: string;
  logoSrc: string;
  active: boolean;
};

export async function loadActiveTeamCatalog(ctx: { db: any }): Promise<BrandedTeam[]> {
  const rows = (await ctx.db.query("teamCatalog").collect()) as Array<
    CatalogRow & { sourceIndex: number }
  >;
  if (rows.length > 0) {
    return rows
      .filter((row) => row.active)
      .sort((a, b) => a.sourceIndex - b.sourceIndex)
      .map((row) => ({
        key: row.key,
        index: row.sourceIndex,
        name: row.name,
        code: row.code,
        slug: row.key,
        accent: row.accent,
        logoFile: row.logoFile,
        logoSrc: row.logoSrc,
      }));
  }

  // Backward-compatible only during backend-first deployment before bootstrap.
  const settings = await ctx.db.query("teamCatalogSettings").first();
  const disabled = new Set(
    (settings?.disabledCodes ?? []).map((code: string) => code.toUpperCase()),
  );
  return BRANDED_TEAMS.filter((team) => !disabled.has(team.code.toUpperCase()));
}

const sourceFields = (team: BrandedTeam) => ({
  key: team.key,
  sourceIndex: team.index,
  name: team.name,
  code: team.code,
  accent: team.accent,
  logoFile: team.logoFile,
  logoSrc: team.logoSrc,
});

export function planTeamCatalogSync(
  rows: readonly CatalogRow[],
  source: readonly BrandedTeam[] = BRANDED_TEAMS,
) {
  const sourceKeys = source.map((team) => team.key.trim().toLowerCase());
  const invalidEntries = source
    .filter(
      (team) =>
        !team.key.trim() ||
        !team.name.trim() ||
        !team.code.trim() ||
        !team.logoFile.trim() ||
        !team.logoSrc.trim(),
    )
    .map((team) => team.key || team.name);
  const duplicateKeys = sourceKeys.filter((key, index) => sourceKeys.indexOf(key) !== index);
  invalidEntries.push(...new Set(duplicateKeys));

  const rowsByKey = new Map(rows.map((row) => [row.key.trim().toLowerCase(), row]));
  const inserts: BrandedTeam[] = [];
  const conflicts: Array<{
    key: string;
    persistentName: string;
    persistentLogo: string;
    sourceName: string;
    sourceLogo: string;
  }> = [];
  let unchanged = 0;

  if (invalidEntries.length === 0) {
    for (const team of source) {
      const row = rowsByKey.get(team.key.toLowerCase());
      if (!row) {
        inserts.push(team);
        continue;
      }
      const intended = sourceFields(team);
      const matches = Object.entries(intended).every(
        ([field, value]) => row[field as keyof CatalogRow] === value,
      );
      if (matches) unchanged += 1;
      else {
        conflicts.push({
          key: team.key,
          persistentName: row.name,
          persistentLogo: row.logoSrc,
          sourceName: team.name,
          sourceLogo: team.logoSrc,
        });
      }
    }
  }

  return {
    existing: rows.length,
    insert: inserts.length,
    update: 0,
    unchanged,
    conflict: conflicts.length,
    invalid: invalidEntries.length,
    delete: 0,
    resultingTotal: rows.length + inserts.length,
    inserts,
    conflicts,
    invalidEntries,
  };
}

// Backward-compatible settings payload plus the persistent runtime catalog.
export const getTeamCatalogSettings = query({
  args: {},
  handler: async (ctx) => {
    const doc = await ctx.db.query("teamCatalogSettings").first();
    const catalog = await ctx.db.query("teamCatalog").collect();
    return {
      disabledCodes: doc?.disabledCodes ?? [],
      catalog: catalog.sort((a, b) => a.sourceIndex - b.sourceIndex),
    };
  },
});

export const syncTeamCatalog = mutation({
  args: { adminToken: v.string(), dryRun: v.boolean() },
  handler: async (ctx, { adminToken, dryRun }) => {
    await requireAdmin(ctx, adminToken);
    const rows = await ctx.db.query("teamCatalog").collect();
    const plan = planTeamCatalogSync(rows);
    if (dryRun) return plan;
    if (plan.invalid || plan.conflict) {
      throw new ConvexError("Sinkronisasi katalog diblokir oleh identity invalid atau conflict.");
    }

    const settings = await ctx.db.query("teamCatalogSettings").first();
    const disabled = new Set((settings?.disabledCodes ?? []).map((code) => code.toUpperCase()));
    const now = Date.now();
    for (const team of plan.inserts) {
      await ctx.db.insert("teamCatalog", {
        ...sourceFields(team),
        active: !disabled.has(team.code.toUpperCase()),
        createdAt: now,
        updatedAt: now,
      });
    }
    return { ...plan, inserts: plan.inserts.map((team) => team.key) };
  },
});

export const setTeamDisabled = mutation({
  args: { adminToken: v.string(), code: v.string(), disabled: v.boolean() },
  handler: async (ctx, { adminToken, code, disabled }) => {
    await requireAdminCapability(ctx, adminToken, "team_management");
    const c = code.trim().toUpperCase();
    if (!c) return { disabledCodes: [] };
    const doc = await ctx.db.query("teamCatalogSettings").first();
    const set = new Set(doc?.disabledCodes ?? []);
    if (disabled) set.add(c);
    else set.delete(c);
    const disabledCodes = [...set];
    const now = Date.now();
    if (doc) await ctx.db.patch(doc._id, { disabledCodes, updatedAt: now });
    else await ctx.db.insert("teamCatalogSettings", { disabledCodes, updatedAt: now });
    const catalogRow = await ctx.db
      .query("teamCatalog")
      .withIndex("by_code", (q) => q.eq("code", c))
      .unique();
    if (catalogRow) await ctx.db.patch(catalogRow._id, { active: !disabled, updatedAt: now });
    return { disabledCodes };
  },
});
