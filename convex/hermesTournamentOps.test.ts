import { describe, expect, it } from "vitest";
import { anyApi } from "convex/server";
import { convexTest } from "convex-test";
import schema from "./schema";
import { convexModules } from "./test.setup";

const SECRET = "tournament-test-secret";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedRoom(t: ReturnType<typeof createTest>, roomCode: string) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("rooms", {
      roomCode,
      title: "PLP Tournament",
      status: "Closed",
      matchTime: "20:00",
      registrationDeadline: "2026-08-18",
      maxPlayers: 32,
      closedMessage: "Closed",
      createdAt: now,
      updatedAt: now,
      matchAt: "2026-08-19T14:00:00.000Z",
      timezoneLabel: "WIB",
    });
  });
}

describe("Hermes tournament read model", () => {
  it("keeps the cacheable inner query free of clock values; the action stamps observedAt", async () => {
    const t = createTest();
    const inner = await t.query(anyApi.hermesTournamentOps._getState, {});
    expect(inner).not.toHaveProperty("observedAt");
    const previous = process.env.HERMES_HEARTBEAT_SECRET;
    process.env.HERMES_HEARTBEAT_SECRET = SECRET;
    try {
      const before = Date.now();
      const state = await t.action(anyApi.hermesTournamentOps.getState, { secret: SECRET });
      expect(state.observedAt).toBeGreaterThanOrEqual(before);
    } finally {
      if (previous === undefined) delete process.env.HERMES_HEARTBEAT_SECRET;
      else process.env.HERMES_HEARTBEAT_SECRET = previous;
    }
  });

  it("reads published canonical stages and preserves unresolved bracket slots", async () => {
    const t = createTest();
    const roomId = await seedRoom(t, "tn6uxn");
    await t.run(async (ctx) => {
      const now = Date.now();
      const tournamentId = await ctx.db.insert("tournaments", {
        roomId,
        name: "Season 3",
        participantMode: "team",
        teamSize: 5,
        formatPreset: "single_elimination",
        status: "active",
        revision: 2,
        createdAt: now,
        updatedAt: now,
        createdBy: "test",
        updatedBy: "test",
      });
      const stageId = await ctx.db.insert("tournamentStages", {
        tournamentId,
        order: 1,
        type: "single_elimination",
        name: "Playoff",
        status: "published",
        config: "{}",
        revision: 2,
        createdAt: now,
        updatedAt: now,
      });
      const participantId = await ctx.db.insert("tournamentParticipants", {
        tournamentId,
        sourceType: "team",
        displayName: "Kredit Immortal",
        status: "selected",
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert("tournamentMatches", {
        tournamentId,
        stageId,
        matchKey: "M2",
        round: 2,
        matchNumber: 2,
        participantBId: participantId,
        status: "scheduled",
        nextMatchKey: "M3",
        nextSlot: "A",
        bestOf: 3,
        revision: 2,
        createdAt: now,
        updatedAt: now,
      });
    });

    const previous = process.env.HERMES_HEARTBEAT_SECRET;
    process.env.HERMES_HEARTBEAT_SECRET = SECRET;
    try {
      const state = await t.action(anyApi.hermesTournamentOps.getState, { secret: SECRET });
      expect(state.featureEnabled).toBe(false);
      expect(state.tournaments).toHaveLength(1);
      expect(state.tournaments[0]).toMatchObject({
        tournamentName: "Season 3",
        stageCount: 1,
        publishedStageCount: 1,
      });
      expect(state.tournaments[0].matches[0]).toMatchObject({
        teamA: "Menunggu pemenang",
        teamAResolved: false,
        teamB: "Kredit Immortal",
        published: true,
      });
      expect(state.tournaments[0].matches[0].scheduledAt).toBeUndefined();
    } finally {
      if (previous === undefined) delete process.env.HERMES_HEARTBEAT_SECRET;
      else process.env.HERMES_HEARTBEAT_SECRET = previous;
    }
  });

  it("reads legacy per-match times only when no canonical tournament exists for the room", async () => {
    const t = createTest();
    const roomId = await seedRoom(t, "legacy-room");
    await t.run(async (ctx) => {
      const now = Date.now();
      const bracketId = await ctx.db.insert("brackets", {
        roomCode: "legacy-room",
        title: "Legacy Season",
        mode: "Single Elimination",
        status: "Active",
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert("bracketMatches", {
        bracketId,
        roomCode: "legacy-room",
        round: 1,
        matchNumber: 1,
        teamAName: "A",
        teamBName: "B",
        status: "Upcoming",
        matchTime: "20:00",
        createdAt: now,
        updatedAt: now,
      });
      expect(roomId).toBeDefined();
    });

    const previous = process.env.HERMES_HEARTBEAT_SECRET;
    process.env.HERMES_HEARTBEAT_SECRET = SECRET;
    try {
      const state = await t.action(anyApi.hermesTournamentOps.getState, { secret: SECRET });
      expect(state.tournaments).toHaveLength(1);
      expect(state.tournaments[0].tournamentName).toBe("Legacy Season");
      expect(state.tournaments[0].matches[0].scheduledAt).toBe("2026-08-19T13:00:00.000Z");
    } finally {
      if (previous === undefined) delete process.env.HERMES_HEARTBEAT_SECRET;
      else process.env.HERMES_HEARTBEAT_SECRET = previous;
    }
  });

  it("suppresses stale schedule revisions and keeps tournament writes out of the contract", async () => {
    const t = createTest();
    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("hermesFeatureFlags", {
        agentId: "plp-hermes",
        featureKey: "tournament_reminder",
        enabled: true,
        updatedAt: now,
      });
      await ctx.db.insert("hermesOutboundEvents", {
        agentId: "plp-hermes",
        eventType: "tournament_h2",
        category: "tournament",
        dedupeKey: "old-schedule",
        target: "admin_group",
        status: "pending",
        payload: {
          displayName: "Tournament Ops",
          deepLink: "/admin/tournaments/t-1",
          message: "old",
          matchIds: ["m-1"],
          scheduleFingerprints: ["old-fingerprint"],
        },
        payloadVersion: 2,
        createdAt: now,
        availableAt: now,
        leasedAt: 0,
        leaseExpiresAt: 0,
        leaseToken: "",
        attemptCount: 0,
      });
    });

    const previous = process.env.HERMES_HEARTBEAT_SECRET;
    process.env.HERMES_HEARTBEAT_SECRET = SECRET;
    try {
      await t.action(anyApi.hermesOps.enqueueTournamentEvent, {
        secret: SECRET,
        dedupeKey: "new-schedule",
        eventType: "tournament_h2",
        message: "new",
        deepLink: "/admin/tournaments/t-1",
        matchIds: ["m-1"],
        scheduleFingerprints: ["new-fingerprint"],
      });
      const rows = await t.run(async (ctx) => await ctx.db.query("hermesOutboundEvents").collect());
      expect(rows.find((row) => row.dedupeKey === "old-schedule")?.status).toBe("suppressed");
      expect(rows.find((row) => row.dedupeKey === "new-schedule")?.status).toBe("pending");
    } finally {
      if (previous === undefined) delete process.env.HERMES_HEARTBEAT_SECRET;
      else process.env.HERMES_HEARTBEAT_SECRET = previous;
    }
  });

  it("reads scheduledAt as ISO from canonical match rows", async () => {
    const t = createTest();
    const roomId = await seedRoom(t, "scheduled-canonical");
    const scheduledEpoch = new Date("2026-08-20T19:00:00.000Z").getTime();
    await t.run(async (ctx) => {
      const now = Date.now();
      const tournamentId = await ctx.db.insert("tournaments", {
        roomId,
        name: "Scheduled Tournament",
        participantMode: "individual",
        teamSize: 1,
        formatPreset: "single_elimination",
        status: "ongoing",
        revision: 1,
        createdAt: now,
        updatedAt: now,
        createdBy: "test",
        updatedBy: "test",
      });
      const stageId = await ctx.db.insert("tournamentStages", {
        tournamentId,
        order: 1,
        type: "single_elimination",
        name: "Round 1",
        status: "published",
        config: "{}",
        revision: 1,
        createdAt: now,
        updatedAt: now,
      });
      const participantId = await ctx.db.insert("tournamentParticipants", {
        tournamentId,
        sourceType: "player",
        displayName: "Scheduled Player",
        status: "selected",
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert("tournamentMatches", {
        tournamentId,
        stageId,
        matchKey: "R1M1",
        round: 1,
        matchNumber: 1,
        participantAId: participantId,
        status: "scheduled",
        scheduledAt: scheduledEpoch,
        bestOf: 1,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      });
    });

    const previous = process.env.HERMES_HEARTBEAT_SECRET;
    process.env.HERMES_HEARTBEAT_SECRET = SECRET;
    try {
      const state = await t.action(anyApi.hermesTournamentOps.getState, { secret: SECRET });
      expect(state.tournaments).toHaveLength(1);
      expect(state.tournaments[0].matches[0]).toMatchObject({
        scheduledAt: new Date(scheduledEpoch).toISOString(),
      });
    } finally {
      if (previous === undefined) delete process.env.HERMES_HEARTBEAT_SECRET;
      else process.env.HERMES_HEARTBEAT_SECRET = previous;
    }
  });
});
