// Shared test helpers for admin session + access setup.
//
// Every integration test that calls admin mutations now needs an
// adminAccess row because requireAdminCapability checks it. This helper
// ensures tests create both adminSessions and adminAccess in one call.

import type { GenericMutationCtx } from "convex/server";
import type { DataModel, Id } from "./_generated/dataModel";

/**
 * Create a superadmin session + access row for tests.
 * Returns the adminToken to pass to admin mutations.
 */
export async function createTestSuperadmin(
  ctx: GenericMutationCtx<DataModel>,
  token: string,
  opts?: { label?: string; now?: number },
): Promise<string> {
  const now = opts?.now ?? Date.now();
  const adminId = await ctx.db.insert("admins", {
    username: token.replace(/[^a-zA-Z0-9]/g, "_").slice(0, 30),
    passwordHash: "test-hash",
    salt: "test-salt",
    iterations: 1,
    label: opts?.label ?? "Test Admin",
    createdAt: now,
  });
  await ctx.db.insert("adminSessions", {
    token,
    label: opts?.label ?? "Test Admin",
    expiresAt: now + 365 * 24 * 60 * 60 * 1000,
    adminId,
    createdAt: now,
  });
  await ctx.db.insert("adminAccess", {
    clerkUserId: "",
    adminId,
    role: "superadmin",
    status: "active",
    permissions: [],
    createdAt: now,
    updatedAt: now,
  });
  return token;
}

/**
 * Create a regular active admin session + access row for tests.
 */
export async function createTestAdmin(
  ctx: GenericMutationCtx<DataModel>,
  token: string,
  capabilities: string[],
  opts?: { label?: string; now?: number },
): Promise<string> {
  const now = opts?.now ?? Date.now();
  const adminId = await ctx.db.insert("admins", {
    username: token.replace(/[^a-zA-Z0-9]/g, "_").slice(0, 30),
    passwordHash: "test-hash",
    salt: "test-salt",
    iterations: 1,
    label: opts?.label ?? "Test Admin",
    createdAt: now,
  });
  await ctx.db.insert("adminSessions", {
    token,
    label: opts?.label ?? "Test Admin",
    expiresAt: now + 365 * 24 * 60 * 60 * 1000,
    adminId,
    createdAt: now,
  });
  await ctx.db.insert("adminAccess", {
    clerkUserId: "",
    adminId,
    role: "admin",
    status: "active",
    permissions: capabilities,
    createdAt: now,
    updatedAt: now,
  });
  return token;
}

/**
 * Saves a balanced all-zero Kill Diff recap for every group of a round-robin
 * stage, so Squad Clash fixtures can advance once results are in.
 */
export async function saveZeroKillRecaps(
  t: {
    run: <T>(fn: (ctx: GenericMutationCtx<DataModel>) => Promise<T>) => Promise<T>;
    mutation: (ref: any, args: any) => Promise<any>;
  },
  adminToken: string,
  stageId: Id<"tournamentStages">,
) {
  const { stage, participants } = await t.run(async (ctx) => {
    const stage = (await ctx.db.get(stageId))!;
    const participants = stage.participantIds?.length
      ? await Promise.all(stage.participantIds.map((id: any) => ctx.db.get(id)))
      : (
          await ctx.db
            .query("tournamentParticipants")
            .withIndex("by_tournamentId", (q) => q.eq("tournamentId", stage.tournamentId))
            .collect()
        ).filter((row) => row.status === "selected");
    return { stage, participants: participants as any[] };
  });
  const { api } = await import("./_generated/api");
  for (const group of new Set(participants.map((row) => row.group ?? "A"))) {
    await t.mutation(api.tournaments.saveKillRecap, {
      adminToken,
      stageId,
      group,
      rows: participants
        .filter((row) => (row.group ?? "A") === group)
        .map((row) => ({ participantId: row._id, killsFor: 0, killsAgainst: 0 })),
      expectedRevision: stage.killRecap?.find((entry) => entry.group === group)?.revision ?? 0,
    });
  }
}
