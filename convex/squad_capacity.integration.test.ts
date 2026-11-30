import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestSuperadmin } from "./test_admin_helpers";

// Squad events count squads, not players: admin list and member room summary both expose
// squadCapacity / approvedSquads / pendingSquads (rejected and withdrawn squads do not count).
const ADMIN = "squad-capacity-admin";

describe("squad capacity unit", () => {
  it("reports approved and pending squads against the squad capacity", async () => {
    const t = convexTest(schema, convexModules);
    await t.run((ctx) => createTestSuperadmin(ctx, ADMIN));
    const now = Date.now();
    const created = await t.mutation(anyApi.tournaments.createEvent, {
      adminToken: ADMIN,
      idempotencyKey: "squad-capacity",
      name: "Squad Clash",
      competitionType: "5v5",
      capacity: 8,
      formatPreset: "group_to_single",
      bestOf: 1,
      finalBestOf: 5,
      openRegistration: true,
      registrationMode: "squad",
      squadMaxSubstitutes: 2,
      registrationStartsAt: new Date(now - 60_000).toISOString(),
      registrationDeadlineAt: new Date(now + 86_400_000).toISOString(),
      matchAt: new Date(now + 2 * 86_400_000).toISOString(),
      timezoneLabel: "WIB",
    });
    await t.run(async (ctx) => {
      const profileId = await ctx.db.insert("profiles", {
        clerkUserId: "captain",
        whatsappName: "Cap",
        ingameNickname: "Cap",
        mobileLegendId: "1",
        mainRole: "Tank",
        currentRank: "Mythic",
        participationStatus: "active",
        allowNotifications: false,
        calendarConnected: false,
        registrationMode: "solo",
        createdAt: now,
        updatedAt: now,
      } as never);
      const logoStorageId = await ctx.storage.store(new Blob(["x"]));
      for (const [i, status] of [
        "approved",
        "approved",
        "pending",
        "rejected",
        "withdrawn",
      ].entries()) {
        await ctx.db.insert("tournamentSquads", {
          tournamentId: created.tournamentId,
          name: `S${i}`,
          nameKey: `s${i}`,
          logoStorageId,
          captainProfileId: profileId,
          playerProfileIds: [],
          substituteProfileIds: [],
          status,
          consentConfirmedAt: now,
          submittedAt: now,
          createdAt: now,
          updatedAt: now,
        });
      }
    });

    const rows = await t.query(anyApi.tournaments.list, { adminToken: ADMIN });
    const summary = await t.query(anyApi.roomTournamentSummary.getForRoom, {
      roomId: created.roomId,
    });
    const expected = { squadCapacity: 8, approvedSquads: 2, pendingSquads: 1 };

    expect(rows[0]).toMatchObject(expected);
    expect(summary).toMatchObject(expected);
  });
});

describe("room list squad counts", () => {
  it("listRoomsWithCounts carries squad counts for squad rooms only", async () => {
    const t = convexTest(schema, convexModules);
    await t.run((ctx) => createTestSuperadmin(ctx, ADMIN));
    const now = Date.now();
    await t.mutation(anyApi.tournaments.createEvent, {
      adminToken: ADMIN,
      idempotencyKey: "squad-room-list",
      name: "Squad Room",
      competitionType: "5v5",
      capacity: 8,
      formatPreset: "group_to_single",
      openRegistration: true,
      registrationMode: "squad",
      registrationStartsAt: new Date(now - 60_000).toISOString(),
      registrationDeadlineAt: new Date(now + 86_400_000).toISOString(),
      matchAt: new Date(now + 2 * 86_400_000).toISOString(),
      timezoneLabel: "WIB",
    });
    const rows = await t.query(anyApi.rooms.listRoomsWithCounts, {});
    expect(rows[0]).toMatchObject({ squadCapacity: 8, approvedSquads: 0, pendingSquads: 0 });
  });
});
