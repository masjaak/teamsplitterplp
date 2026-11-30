import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestSuperadmin } from "./test_admin_helpers";
import { roomLifecycleNotice, notifyGroupsAssigned } from "./tournament_lifecycle_notifications";

const ADMIN = "lifecycle-notice-admin";
const room = (status: string, matchAt = "2026-12-01T20:00:00+07:00", matchTime = "20.00") => ({
  status,
  matchAt,
  matchTime,
});

describe("room lifecycle notice transitions", () => {
  it.each([
    // before, after, expected
    [room("Open"), room("Archived"), "cancelled"],
    [room("Closed"), room("Archived"), "cancelled"],
    [room("Open"), room("Archived", "2026-12-02T20:00:00+07:00"), "cancelled"],
    [room("Finished"), room("Archived"), null],
    [room("Archived"), room("Archived"), null],
    [room("Open"), room("Open", "2026-12-02T20:00:00+07:00"), "rescheduled"],
    [room("Closed"), room("Closed", undefined, "21.00"), "rescheduled"],
    [room("Open"), room("Open"), null],
    [room("Open"), room("Finished", "2026-12-02T20:00:00+07:00"), null],
    [room("Finished"), room("Finished", "2026-12-02T20:00:00+07:00"), null],
    [room("Archived"), room("Open", "2026-12-02T20:00:00+07:00"), null],
  ] as const)("%o -> %o = %s", (before, after, expected) => {
    expect(roomLifecycleNotice(before, after)).toBe(expected);
  });
});

async function profile(ctx: any, id: string) {
  const now = Date.now();
  return await ctx.db.insert("profiles", {
    clerkUserId: id,
    displayName: id,
    whatsappName: "08",
    ingameNickname: id,
    ingameNicknameDisplay: id,
    mobileLegendId: id,
    mainRole: "Mid",
    secondaryRole: "Roam",
    currentRank: "Epic",
    province: "DKI Jakarta",
    cityOrRegency: "Jakarta",
    reasonToJoin: "x",
    cultureConsent: true,
    memberStatus: "verified_member",
    submittedAt: now,
    participationStatus: "active",
    allowNotifications: true,
    calendarConnected: false,
    registrationMode: "solo",
    createdAt: now,
    updatedAt: now,
  });
}

// Room with one solo player (p1), one approved squad (p2,p3 + sub p4), one pending squad (p5)
// and one rejected squad (p6). Rejected registrations never hear about the event again.
async function seed(t: ReturnType<typeof convexTest>, status = "Open") {
  return await t.run(async (ctx) => {
    const now = Date.now();
    await createTestSuperadmin(ctx, ADMIN, { label: "QA" });
    const [p1, p2, p3, p4, p5, p6] = await Promise.all(
      ["p1", "p2", "p3", "p4", "p5", "p6"].map((id) => profile(ctx, id)),
    );
    const roomId = await ctx.db.insert("rooms", {
      roomCode: "clash1",
      title: "Clash",
      status,
      registrationState: "open",
      matchTime: "20.00",
      matchAt: "2026-12-01T20:00:00+07:00",
      registrationDeadline: "19.00",
      maxPlayers: 40,
      closedMessage: "x",
      createdAt: now,
      updatedAt: now,
    } as never);
    await ctx.db.insert("players", {
      roomId,
      roomCode: "clash1",
      profileId: p1,
      name: "p1",
      nickname: "p1",
      mainRole: "Mid",
      secondaryRole: "Roam",
      rank: "Epic",
      status: "Ready",
      isValid: true,
      createdAt: now,
      updatedAt: now,
    } as never);
    const tournamentId = await ctx.db.insert("tournaments", {
      roomId,
      name: "Clash",
      participantMode: "team",
      teamSize: 5,
      formatPreset: "group_to_single",
      status: "draft",
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: "qa",
      updatedBy: "qa",
    });
    const participantId = await ctx.db.insert("tournamentParticipants", {
      tournamentId,
      sourceType: "team",
      displayName: "Kopi",
      status: "selected",
      createdAt: now,
      updatedAt: now,
    });
    const logoStorageId = await ctx.storage.store(new Blob(["logo"]));
    const squad = (status: string, players: any[], subs: any[] = [], extra = {}) =>
      ctx.db.insert("tournamentSquads", {
        tournamentId,
        name: status,
        nameKey: status,
        captainProfileId: players[0],
        playerProfileIds: players,
        substituteProfileIds: subs,
        logoStorageId,
        status,
        submittedAt: now,
        createdAt: now,
        updatedAt: now,
        ...extra,
      } as never);
    await squad("approved", [p2, p3], [p4], { participantId });
    await squad("pending", [p5]);
    await squad("rejected", [p6]);
    return { roomId, tournamentId, participantId };
  });
}

const recipients = (t: ReturnType<typeof convexTest>, sourceType: string) =>
  t.run(async (ctx) =>
    (await ctx.db.query("userNotifications").collect())
      .filter((n: any) => n.sourceType === sourceType)
      .map((n: any) => n.recipientClerkUserId)
      .sort(),
  );

describe("event lifecycle notifications", () => {
  it("tells every active registrant once when an open event is cancelled (archived)", async () => {
    const t = convexTest(schema, convexModules);
    const { roomId } = await seed(t);
    await t.mutation(anyApi.rooms.archiveRoom, { adminToken: ADMIN, id: roomId });
    await t.mutation(anyApi.rooms.archiveRoom, { adminToken: ADMIN, id: roomId });
    expect(await recipients(t, "event_cancelled")).toEqual(["p1", "p2", "p3", "p4", "p5"]);
  });

  it("does not announce a cancellation when a finished event is archived", async () => {
    const t = convexTest(schema, convexModules);
    const { roomId } = await seed(t, "Finished");
    await t.mutation(anyApi.rooms.archiveRoom, { adminToken: ADMIN, id: roomId });
    expect(await recipients(t, "event_cancelled")).toEqual([]);
  });

  it("announces a schedule change once per new time", async () => {
    const t = convexTest(schema, convexModules);
    const { roomId } = await seed(t);
    const move = (matchAt: string) =>
      t.mutation(anyApi.rooms.updateRoom, { adminToken: ADMIN, id: roomId, patch: { matchAt } });
    await move("2026-12-02T20:00:00+07:00");
    await move("2026-12-02T20:00:00+07:00");
    expect(await recipients(t, "event_rescheduled")).toEqual(["p1", "p2", "p3", "p4", "p5"]);
    await t.mutation(anyApi.rooms.updateRoom, {
      adminToken: ADMIN,
      id: roomId,
      patch: { title: "Clash 2" },
    });
    expect((await recipients(t, "event_rescheduled")).length).toBe(5);
  });

  it("tells each squad member their group once", async () => {
    const t = convexTest(schema, convexModules);
    const { tournamentId, participantId } = await seed(t);
    await t.run(async (ctx) => {
      const tournament = (await ctx.db.get(tournamentId))!;
      await notifyGroupsAssigned(ctx, tournament, [{ name: "A", participantIds: [participantId] }]);
      await notifyGroupsAssigned(ctx, tournament, [{ name: "A", participantIds: [participantId] }]);
    });
    expect(await recipients(t, "tournament_group_assigned")).toEqual(["p2", "p3", "p4"]);
    const body = await t.run(
      async (ctx) => (await ctx.db.query("userNotifications").first())!.body,
    );
    expect(body).toContain("Grup A");
  });
});
