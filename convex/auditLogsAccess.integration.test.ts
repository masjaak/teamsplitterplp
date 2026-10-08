import { api } from "./_generated/api";
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin } from "./test_admin_helpers";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedRoom(t: ReturnType<typeof createTest>) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("rooms", {
      roomCode: "audit-access-room",
      title: "Audit Access Room",
      status: "Closed",
      registrationState: "closed",
      matchTime: "21.00",
      registrationDeadline: "20.00",
      maxPlayers: 10,
      closedMessage: "Closed",
      createdAt: now,
      updatedAt: now,
    });
  });
}

const createArgs = (roomId: any) => ({
  roomId,
  action: "team.split",
  actorLabel: "Client label",
  targetType: "team",
  targetLabel: "Team A",
});

describe("audit log capability access", () => {
  it("denies unrelated admin reads and writes without changing audit rows", async () => {
    const t = createTest();
    const roomId = await seedRoom(t);
    const adminToken = "audit-unrelated-admin";
    await t.run((ctx) => createTestAdmin(ctx, adminToken, ["member_database"]));

    await expect(
      t.query(api.auditLogs.listAuditLogsByRoom, { adminToken, roomId }),
    ).rejects.toThrow("Tidak memiliki izin");
    await expect(
      t.mutation(api.auditLogs.createAuditLog, { adminToken, ...createArgs(roomId) }),
    ).rejects.toThrow("Tidak memiliki izin");
    await expect(t.run((ctx) => ctx.db.query("auditLogs").collect())).resolves.toEqual([]);
  });

  it("allows room history reads only for Tournament Management", async () => {
    const t = createTest();
    const roomId = await seedRoom(t);
    const bracketAdmin = "audit-bracket-admin";
    await t.run((ctx) => createTestAdmin(ctx, bracketAdmin, ["bracket_match"]));
    await expect(
      t.query(api.auditLogs.listAuditLogsByRoom, { adminToken: bracketAdmin, roomId }),
    ).rejects.toThrow("Tidak memiliki izin 'tournament_management'.");

    const adminToken = "audit-tournament-admin";
    await t.run((ctx) => createTestAdmin(ctx, adminToken, ["tournament_management"]));
    await t.mutation(api.auditLogs.createAuditLog, {
      adminToken,
      ...createArgs(roomId),
      before: "before",
      after: "after",
    });
    await expect(
      t.query(api.auditLogs.listAuditLogsByRoom, { adminToken, roomId }),
    ).resolves.toMatchObject([{ actorLabel: "Test Admin", action: "team.split", after: "after" }]);
  });

  it.each(["tournament_management", "bracket_match"] as const)(
    "allows audit writes for the shared %s workflow",
    async (capability) => {
      const t = createTest();
      const roomId = await seedRoom(t);
      const adminToken = `audit-${capability}-admin`;
      await t.run((ctx) => createTestAdmin(ctx, adminToken, [capability]));

      await t.mutation(api.auditLogs.createAuditLog, { adminToken, ...createArgs(roomId) });
      await expect(t.run((ctx) => ctx.db.query("auditLogs").collect())).resolves.toHaveLength(1);
    },
  );
});
