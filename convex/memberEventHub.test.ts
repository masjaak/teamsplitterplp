import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import type { Id } from "./_generated/dataModel";
import { convexModules } from "./test.setup";

const api = anyApi;
const createTest = () => convexTest(schema, convexModules);
type T = ReturnType<typeof createTest>;
const as = (t: T, id: string) => t.withIdentity({ subject: id, issuer: "https://clerk.test" });

async function seedProfile(t: T, id: string, overrides: Record<string, unknown> = {}) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("profiles", {
      clerkUserId: id,
      displayName: `Display ${id}`,
      whatsappName: `08123${id}`,
      ingameNickname: `nick-${id}`,
      ingameNicknameDisplay: `Nick ${id}`,
      mobileLegendId: `ml-${id}`,
      mainRole: "Mid",
      secondaryRole: "Roam",
      currentRank: "Mythic",
      province: "DKI Jakarta",
      cityOrRegency: "Jakarta",
      reasonToJoin: "Community",
      cultureConsent: true,
      memberStatus: "verified_member",
      submittedAt: now,
      participationStatus: "active",
      allowNotifications: true,
      calendarConnected: false,
      registrationMode: "solo",
      createdAt: now,
      updatedAt: now,
      ...overrides,
    } as never);
  });
}

type Setup = {
  policy?: "squad_v1" | "solo_v2";
  participantMode?: "team" | "individual";
  tournamentStatus?: string;
  stageStatus?: string;
  rosterStatus?: "pending" | "review" | "locked";
};

async function seedEvent(t: T, options: Setup = {}) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const roomId = await ctx.db.insert("rooms", {
      roomCode: "hub",
      title: "Squad Clash",
      status: "Open",
      matchTime: "20:00",
      registrationDeadline: "19:00",
      maxPlayers: 40,
      closedMessage: "Tutup",
      createdAt: now,
      updatedAt: now,
    });
    const tournamentId = await ctx.db.insert("tournaments", {
      roomId,
      name: "Squad Clash",
      participantMode: options.participantMode ?? "team",
      teamSize: 5,
      formatPreset: "single_elimination",
      status: options.tournamentStatus ?? "ongoing",
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: "admin",
      updatedBy: "admin",
      registrationPolicy: options.policy ?? "squad_v1",
      ...(options.rosterStatus ? { rosterStatus: options.rosterStatus } : {}),
    });
    await ctx.db.insert("tournamentStages", {
      tournamentId,
      order: 1,
      type: "single_elimination",
      name: "Playoff",
      status: options.stageStatus ?? "published",
      config: "{}",
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });
    return { roomId, tournamentId };
  });
}

async function seedSquad(
  t: T,
  tournamentId: Id<"tournaments">,
  name: string,
  status: string,
  roster: { pic: Id<"profiles">; players: Id<"profiles">[]; subs: Id<"profiles">[] },
) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const logoStorageId = await ctx.storage.store(new Blob([new Uint8Array(8)]));
    const participantId =
      status === "approved"
        ? await ctx.db.insert("tournamentParticipants", {
            tournamentId,
            sourceType: "team",
            sourceTeamName: name,
            displayName: name,
            status: "selected",
            createdAt: now,
            updatedAt: now,
          })
        : undefined;
    await ctx.db.insert("tournamentSquads", {
      tournamentId,
      name,
      nameKey: name.toLowerCase(),
      logoStorageId,
      captainProfileId: roster.pic,
      playerProfileIds: roster.players,
      substituteProfileIds: roster.subs,
      status,
      ...(participantId ? { participantId } : {}),
      submittedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    return participantId ?? null;
  });
}

async function squadWorld(options: Setup = {}) {
  const t = createTest();
  const event = await seedEvent(t, options);
  const ids: Record<string, Id<"profiles">> = {};
  for (const key of ["pic", "p1", "p2", "sub", "other", "rej"])
    ids[key] = await seedProfile(t, key);
  const approved = await seedSquad(t, event.tournamentId, "Kopi Susu", "approved", {
    pic: ids.pic,
    players: [ids.pic, ids.p1, ids.p2],
    subs: [ids.sub],
  });
  await seedSquad(t, event.tournamentId, "Teh Basi", "rejected", {
    pic: ids.rej,
    players: [ids.rej],
    subs: [],
  });
  await seedSquad(t, event.tournamentId, "Draft FC", "pending", {
    pic: ids.other,
    players: [ids.other],
    subs: [],
  });
  return { t, ...event, ids, approved };
}

describe("memberEventHub.getForRoom", () => {
  it("returns null for an unknown room or a plain room without a tournament", async () => {
    const t = createTest();
    const roomId = await t.run(async (ctx) =>
      ctx.db.insert("rooms", {
        roomCode: "plain",
        title: "Mabar",
        status: "Open",
        matchTime: "20:00",
        registrationDeadline: "19:00",
        maxPlayers: 10,
        closedMessage: "",
        createdAt: 1,
        updatedAt: 1,
      }),
    );
    expect(await t.query(api.memberEventHub.getForRoom, { roomId })).toBeNull();
  });

  it("publishes only approved squad rosters with public display names", async () => {
    const { t, roomId, approved } = await squadWorld();
    const hub = await t.query(api.memberEventHub.getForRoom, { roomId });
    expect(hub.published).toBe(true);
    expect(hub.myParticipantId).toBeNull();
    expect(hub.squadRosters).toHaveLength(1);
    const [roster] = hub.squadRosters;
    expect(roster).toEqual({
      participantId: approved,
      name: "Kopi Susu",
      logoUrl: expect.any(String),
      picName: "Nick pic",
      players: ["Nick pic", "Nick p1", "Nick p2"],
      substitutes: ["Nick sub"],
    });
    // No private profile field leaks anywhere in the payload.
    const wire = JSON.stringify(hub);
    for (const secret of ["08123", "ml-", "Jakarta", "Display "])
      expect(wire).not.toContain(secret);
  });

  it("hides rosters, champion and the member's participant before publication", async () => {
    const { t, roomId } = await squadWorld({
      stageStatus: "configured",
      tournamentStatus: "completed",
    });
    const hub = await as(t, "sub").query(api.memberEventHub.getForRoom, { roomId });
    expect(hub).toMatchObject({
      published: false,
      myParticipantId: null,
      championParticipantId: null,
      squadRosters: [],
    });
  });

  it("resolves the member's own squad participant (PIC, player and substitute)", async () => {
    const { t, roomId, approved } = await squadWorld();
    for (const member of ["pic", "p1", "sub"]) {
      const hub = await as(t, member).query(api.memberEventHub.getForRoom, { roomId });
      expect(hub.myParticipantId, member).toBe(approved);
    }
    const outsider = await as(t, "rej").query(api.memberEventHub.getForRoom, { roomId });
    expect(outsider.myParticipantId).toBeNull();
  });

  it("excludes held squads and their personal participant even if a stale selected record exists", async () => {
    const { t, roomId, tournamentId } = await squadWorld();
    await t.run(async (ctx) => {
      const squads = await ctx.db
        .query("tournamentSquads")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournamentId))
        .collect();
      const approved = squads.find((row) => row.status === "approved")!;
      await ctx.db.patch(approved._id, { status: "held" });
    });
    const hub = await as(t, "p1").query(api.memberEventHub.getForRoom, { roomId });
    expect(hub.myParticipantId).toBeNull();
    expect(hub.squadRosters).toEqual([]);
  });

  it("exposes the champion only once the tournament is completed", async () => {
    const ongoing = await squadWorld();
    await ongoing.t.run((ctx) =>
      ctx.db.patch(ongoing.tournamentId, { championParticipantId: ongoing.approved! }),
    );
    const live = await ongoing.t.query(api.memberEventHub.getForRoom, { roomId: ongoing.roomId });
    expect(live.championParticipantId).toBeNull();

    const done = await squadWorld({ tournamentStatus: "completed" });
    await done.t.run((ctx) =>
      ctx.db.patch(done.tournamentId, { championParticipantId: done.approved! }),
    );
    const final = await done.t.query(api.memberEventHub.getForRoom, { roomId: done.roomId });
    expect(final.championParticipantId).toBe(done.approved);
  });

  it("returns null to an authenticated caller who is not a verified member", async () => {
    const { t, roomId } = await squadWorld();
    await seedProfile(t, "pending-member", { memberStatus: "pending_review" });
    expect(
      await as(t, "pending-member").query(api.memberEventHub.getForRoom, { roomId }),
    ).toBeNull();
  });

  it("ignores archived tournaments", async () => {
    const { t, roomId, tournamentId } = await squadWorld();
    await t.run((ctx) => ctx.db.patch(tournamentId, { status: "archived" }));
    expect(await t.query(api.memberEventHub.getForRoom, { roomId })).toBeNull();
  });

  describe("solo registrations", () => {
    async function soloWorld(options: Setup) {
      const t = createTest();
      const event = await seedEvent(t, { policy: "solo_v2", ...options });
      const profileId = await seedProfile(t, "solo");
      const playerId = await t.run((ctx) =>
        ctx.db.insert("players", {
          name: "Solo",
          nickname: "Solo",
          mainRole: "Mid",
          secondaryRole: "Roam",
          rank: "Mythic",
          status: "Ready",
          isValid: true,
          createdAt: 1,
          updatedAt: 1,
          roomId: event.roomId,
          clerkUserId: "solo",
          profileId,
        } as never),
      );
      const participantId = await t.run((ctx) =>
        ctx.db.insert("tournamentParticipants", {
          tournamentId: event.tournamentId,
          ...(options.participantMode === "individual"
            ? { sourceType: "player", sourcePlayerId: playerId }
            : { sourceType: "team", rosterPlayerIds: [playerId] }),
          displayName: "Tim Kopi",
          status: "selected",
          createdAt: 1,
          updatedAt: 1,
        }),
      );
      return { t, ...event, participantId };
    }

    it("finds the member's team in a locked solo roster", async () => {
      const { t, roomId, participantId } = await soloWorld({ rosterStatus: "locked" });
      const hub = await as(t, "solo").query(api.memberEventHub.getForRoom, { roomId });
      expect(hub.myParticipantId).toBe(participantId);
      expect(hub.squadRosters).toEqual([]);
    });

    it("finds an individual participant by source player", async () => {
      const { t, roomId, participantId } = await soloWorld({
        rosterStatus: "locked",
        participantMode: "individual",
      });
      const hub = await as(t, "solo").query(api.memberEventHub.getForRoom, { roomId });
      expect(hub.myParticipantId).toBe(participantId);
    });

    it("keeps an unlocked solo roster private", async () => {
      const { t, roomId } = await soloWorld({ rosterStatus: "review" });
      const hub = await as(t, "solo").query(api.memberEventHub.getForRoom, { roomId });
      expect(hub.myParticipantId).toBeNull();
    });
  });
});
