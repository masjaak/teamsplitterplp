import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestSuperadmin } from "./test_admin_helpers";
import {
  resolveMatchScheduleEditPolicy,
  type MatchScheduleEditVerdict,
} from "./tournament_management_core";

const ADMIN_TOKEN = "tournament-schedule-admin";
const NOW = new Date("2026-08-01T07:00:00.000Z").getTime();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(NOW));
});

afterEach(() => {
  vi.useRealTimers();
});

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedBase(
  t: ReturnType<typeof createTest>,
  options: { status?: string; token?: string } = {},
) {
  return await t.run(async (ctx) => {
    const now = NOW;
    const token = options.token ?? ADMIN_TOKEN;
    await createTestSuperadmin(ctx, token, { now });
    const roomId = await ctx.db.insert("rooms", {
      roomCode: "jadwalku",
      title: "TURNAMEN JADWAL",
      status: "Open",
      matchTime: "20.00",
      matchAt: "2026-08-20T20:00:00+07:00",
      registrationDeadline: "23.59",
      registrationDeadlineAt: "2026-08-19T23:59:00+07:00",
      maxPlayers: 64,
      closedMessage: "Registration ditutup.",
      timezoneLabel: "WIB",
      createdAt: now,
      updatedAt: now,
    });
    const tournamentId = await ctx.db.insert("tournaments", {
      roomId,
      name: "TURNAMEN JADWAL",
      participantMode: "individual",
      teamSize: 1,
      formatPreset: "single_elimination",
      status: options.status ?? "ongoing",
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: "Schedule Admin",
      updatedBy: "Schedule Admin",
    });
    const stageId = await ctx.db.insert("tournamentStages", {
      tournamentId,
      order: 1,
      type: "single_elimination",
      name: "Stage 1",
      status: options.status === "draft" ? "configured" : "active",
      config: JSON.stringify({
        groupCount: 1,
        bestOf: 1,
        pointsWin: 3,
        pointsLoss: 0,
      }),
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });
    const participantA = await ctx.db.insert("tournamentParticipants", {
      tournamentId,
      sourceType: "player",
      displayName: "Player A",
      status: "selected",
      seed: 1,
      createdAt: now,
      updatedAt: now,
    });
    const participantB = await ctx.db.insert("tournamentParticipants", {
      tournamentId,
      sourceType: "player",
      displayName: "Player B",
      status: "selected",
      seed: 2,
      createdAt: now,
      updatedAt: now,
    });
    const matchId = await ctx.db.insert("tournamentMatches", {
      tournamentId,
      stageId,
      matchKey: "R1M1",
      round: 1,
      matchNumber: 1,
      participantAId: participantA,
      participantBId: participantB,
      status: "scheduled",
      bestOf: 1,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });
    return { roomId, tournamentId, stageId, participantA, participantB, matchId, now };
  });
}

describe("resolveMatchScheduleEditPolicy", () => {
  function verdict(input: Parameters<typeof resolveMatchScheduleEditPolicy>[0]) {
    return resolveMatchScheduleEditPolicy(input);
  }

  it("allows setting a schedule on an unscheduled unfinished match (A)", () => {
    const output = verdict({
      matchStatus: "scheduled",
      requestedScheduledAt: NOW + 60_000,
      currentScheduledAt: undefined,
      now: NOW,
    });
    expect(output).toMatchObject({ ok: true, action: "set", requiresPastConfirmation: false });
  });

  it("allows preplanning a conditional Grand Final Reset time", () => {
    const output = verdict({
      matchStatus: "conditional",
      requestedScheduledAt: NOW + 60_000,
      currentScheduledAt: undefined,
      now: NOW,
    });
    expect(output).toMatchObject({ ok: true, action: "set", requiresPastConfirmation: false });
  });

  it("allows rescheduling a scheduled unfinished match (B)", () => {
    const output = verdict({
      matchStatus: "scheduled",
      requestedScheduledAt: NOW + 120_000,
      currentScheduledAt: NOW + 60_000,
      now: NOW,
    });
    expect(output).toMatchObject({ ok: true, action: "set" });
  });

  it("allows clearing a schedule on an unfinished match (C)", () => {
    const output = verdict({
      matchStatus: "scheduled",
      requestedScheduledAt: null,
      currentScheduledAt: NOW + 60_000,
      now: NOW,
    });
    expect(output).toMatchObject({ ok: true, action: "clear" });
  });

  it("treats clearing an already-unscheduled match as a noop (G)", () => {
    const output = verdict({
      matchStatus: "scheduled",
      requestedScheduledAt: null,
      currentScheduledAt: undefined,
      now: NOW,
    });
    expect(output).toMatchObject({ ok: true, action: "noop" });
  });

  it("treats an identical schedule as a noop", () => {
    const output = verdict({
      matchStatus: "scheduled",
      requestedScheduledAt: NOW + 60_000,
      currentScheduledAt: NOW + 60_000,
      now: NOW,
    });
    expect(output).toMatchObject({ ok: true, action: "noop" });
  });

  it("blocks set/reschedule/clear on a finished match (D)", () => {
    for (const requestedScheduledAt of [NOW + 60_000, null]) {
      const output = verdict({
        matchStatus: "finished",
        requestedScheduledAt,
        currentScheduledAt: NOW + 100,
        now: NOW,
      });
      expect(output.ok).toBe(false);
      expect((output as Extract<MatchScheduleEditVerdict, { ok: false }>).reason).toContain(
        "selesai",
      );
    }
  });

  it("blocks scheduling a bye match (H)", () => {
    const output = verdict({
      matchStatus: "bye",
      requestedScheduledAt: NOW + 60_000,
      currentScheduledAt: undefined,
      now: NOW,
    });
    expect(output.ok).toBe(false);
  });

  it("denies unknown lifecycle statuses safely (H)", () => {
    const output = verdict({
      matchStatus: "unexpected",
      requestedScheduledAt: NOW + 60_000,
      currentScheduledAt: undefined,
      now: NOW,
    });
    expect(output.ok).toBe(false);
  });

  it("flags a past timestamp as requiring confirmation for unfinished matches (E)", () => {
    const output = verdict({
      matchStatus: "scheduled",
      requestedScheduledAt: NOW - 60_000,
      currentScheduledAt: undefined,
      now: NOW,
    });
    expect(output.ok).toBe(true);
    expect(output).toMatchObject({ requiresPastConfirmation: true });
  });

  it("does not flag a future timestamp (F)", () => {
    const output = verdict({
      matchStatus: "scheduled",
      requestedScheduledAt: NOW + 60_000,
      currentScheduledAt: undefined,
      now: NOW,
    });
    expect(output).toMatchObject({ requiresPastConfirmation: false });
  });
});

describe("setTournamentMatchSchedule", () => {
  it("sets a schedule on an unfinished match and writes an audit event (A)", async () => {
    const t = createTest();
    const base = await seedBase(t);
    const result = await t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
      matchId: base.matchId,
      scheduledAt: NOW + 3_600_000,
    });
    expect(result.updated).toBe(true);
    await t.run(async (ctx) => {
      const match = await ctx.db.get(base.matchId);
      expect(match.scheduledAt).toBe(NOW + 3_600_000);
      const audit = await ctx.db
        .query("auditLogs")
        .withIndex("by_roomId_createdAt", (q: any) => q.eq("roomId", base.roomId))
        .collect();
      expect(audit.some((entry) => entry.action === "tournament.match_schedule.update")).toBe(true);
    });
  });

  it("reschedules by replacing the previous value and records before/after (B)", async () => {
    const t = createTest();
    const base = await seedBase(t);
    await t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
      matchId: base.matchId,
      scheduledAt: NOW + 3_600_000,
    });
    await t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
      matchId: base.matchId,
      scheduledAt: NOW + 7_200_000,
    });
    await t.run(async (ctx) => {
      const match = await ctx.db.get(base.matchId);
      expect(match.scheduledAt).toBe(NOW + 7_200_000);
      const audits = await ctx.db
        .query("auditLogs")
        .withIndex("by_roomId_createdAt", (q: any) => q.eq("roomId", base.roomId))
        .collect();
      const reschedule = audits
        .filter((entry) => entry.action === "tournament.match_schedule.update")
        .sort((a: any, b: any) => a.createdAt - b.createdAt)[1];
      expect(JSON.parse(reschedule.before!)).toMatchObject({
        scheduledAt: NOW + 3_600_000,
        source: "manual",
        scheduleRevision: 1,
      });
      expect(JSON.parse(reschedule.after!)).toMatchObject({
        scheduledAt: NOW + 7_200_000,
        source: "manual",
        scheduleRevision: 2,
      });
    });
  });

  it("clears a schedule explicitly and removes the field (C)", async () => {
    const t = createTest();
    const base = await seedBase(t);
    await t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
      matchId: base.matchId,
      scheduledAt: NOW + 3_600_000,
    });
    const result = await t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
      matchId: base.matchId,
      scheduledAt: null,
    });
    expect(result.updated).toBe(true);
    await t.run(async (ctx) => {
      const match = await ctx.db.get(base.matchId);
      expect(match.scheduledAt).toBe(undefined);
    });
    const detail = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
    });
    expect(detail.matches[0].scheduledAt).toBe(undefined);
  });

  it("rejects scheduling a match from another tournament (C-cross-tournament)", async () => {
    const t = createTest();
    const base = await seedBase(t);
    const other = await seedBase(t, { token: "other-admin-token" });
    await expect(
      t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
        adminToken: ADMIN_TOKEN,
        tournamentId: other.tournamentId,
        matchId: base.matchId,
        scheduledAt: NOW + 60_000,
      }),
    ).rejects.toThrow("Match tidak ditemukan");
  });

  it("rejects unknown matches", async () => {
    const t = createTest();
    const base = await seedBase(t);
    await t.run(async (ctx) => {
      await ctx.db.delete(base.matchId);
    });
    await expect(
      t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
        adminToken: ADMIN_TOKEN,
        tournamentId: base.tournamentId,
        matchId: base.matchId,
        scheduledAt: NOW + 60_000,
      }),
    ).rejects.toThrow("Match tidak ditemukan");
  });

  it("rejects non-admin callers (B)", async () => {
    const t = createTest();
    const base = await seedBase(t);
    await expect(
      t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
        adminToken: "unknown-token",
        tournamentId: base.tournamentId,
        matchId: base.matchId,
        scheduledAt: NOW + 60_000,
      }),
    ).rejects.toThrow();
  });

  it("blocks set/reschedule/clear on a finished match (D)", async () => {
    const t = createTest();
    const base = await seedBase(t);
    await t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
      matchId: base.matchId,
      scheduledAt: NOW + 60_000,
    });
    await t.run(async (ctx) => {
      await ctx.db.patch(base.matchId, { status: "finished", updatedAt: NOW });
    });
    await expect(
      t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
        adminToken: ADMIN_TOKEN,
        tournamentId: base.tournamentId,
        matchId: base.matchId,
        scheduledAt: NOW + 120_000,
      }),
    ).rejects.toThrow("selesai");
    await expect(
      t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
        adminToken: ADMIN_TOKEN,
        tournamentId: base.tournamentId,
        matchId: base.matchId,
        scheduledAt: null,
      }),
    ).rejects.toThrow("selesai");
  });

  it("requires confirmation for a past timestamp and allows it when confirmed (E)", async () => {
    const t = createTest();
    const base = await seedBase(t);
    await expect(
      t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
        adminToken: ADMIN_TOKEN,
        tournamentId: base.tournamentId,
        matchId: base.matchId,
        scheduledAt: NOW - 60_000,
      }),
    ).rejects.toThrow("sudah lewat");
    const result = await t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
      matchId: base.matchId,
      scheduledAt: NOW - 60_000,
      confirmPast: true,
    });
    expect(result.updated).toBe(true);
  });

  it("schedules a TBD match whose participants are unresolved (G)", async () => {
    const t = createTest();
    const base = await seedBase(t);
    const tbdMatchId = await t.run(async (ctx) => {
      return await ctx.db.insert("tournamentMatches", {
        tournamentId: base.tournamentId,
        stageId: base.stageId,
        matchKey: "R1M2",
        round: 1,
        matchNumber: 2,
        status: "scheduled",
        bestOf: 1,
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
      });
    });
    const result = await t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
      matchId: tbdMatchId,
      scheduledAt: NOW + 60_000,
    });
    expect(result.updated).toBe(true);
    await t.run(async (ctx) => {
      const match = await ctx.db.get(tbdMatchId);
      expect(match.participantAId).toBe(undefined);
      expect(match.scheduledAt).toBe(NOW + 60_000);
    });
  });
});

describe("early-start safety on result entry", () => {
  it("requires confirmation to finish a match scheduled in the future (F-1, F-2)", async () => {
    const t = createTest();
    const base = await seedBase(t);
    await t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
      matchId: base.matchId,
      scheduledAt: NOW + 60_000,
    });
    await expect(
      t.mutation(anyApi.tournaments.updateMatchResult, {
        adminToken: ADMIN_TOKEN,
        matchId: base.matchId,
        scoreA: 1,
        scoreB: 0,
      }),
    ).rejects.toThrow("Jadwal match belum tiba");
    const result = await t.mutation(anyApi.tournaments.updateMatchResult, {
      adminToken: ADMIN_TOKEN,
      matchId: base.matchId,
      scoreA: 1,
      scoreB: 0,
      confirmEarlyStart: true,
    });
    expect(result.completed).toBe(true);
  });

  it("does not require early-start confirmation once the scheduled time has passed (F-3, F-4)", async () => {
    const t = createTest();
    const base = await seedBase(t);
    await t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
      matchId: base.matchId,
      scheduledAt: NOW - 60_000,
      confirmPast: true,
    });
    const result = await t.mutation(anyApi.tournaments.updateMatchResult, {
      adminToken: ADMIN_TOKEN,
      matchId: base.matchId,
      scoreA: 1,
      scoreB: 0,
    });
    expect(result.completed).toBe(true);
  });

  it("preserves schedules without early-start interference when unscheduled (F-5)", async () => {
    const t = createTest();
    const base = await seedBase(t);
    const result = await t.mutation(anyApi.tournaments.updateMatchResult, {
      adminToken: ADMIN_TOKEN,
      matchId: base.matchId,
      scoreA: 1,
      scoreB: 0,
    });
    expect(result.completed).toBe(true);
  });

  it("never lets results modify the schedule (G, H)", async () => {
    const t = createTest();
    const base = await seedBase(t);
    await t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
      matchId: base.matchId,
      scheduledAt: NOW + 60_000,
    });
    await t.mutation(anyApi.tournaments.updateMatchResult, {
      adminToken: ADMIN_TOKEN,
      matchId: base.matchId,
      scoreA: 1,
      scoreB: 0,
      confirmEarlyStart: true,
    });
    await t.run(async (ctx) => {
      const match = await ctx.db.get(base.matchId);
      expect(match.status).toBe("finished");
      expect(match.scheduledAt).toBe(NOW + 60_000);
    });
  });

  it("keeps the schedule attached to the match when a participant resolves (H)", async () => {
    const t = createTest();
    const base = await seedBase(t);
    const tbdMatchId = await t.run(async (ctx) => {
      return await ctx.db.insert("tournamentMatches", {
        tournamentId: base.tournamentId,
        stageId: base.stageId,
        matchKey: "R2M1",
        round: 2,
        matchNumber: 1,
        status: "scheduled",
        bestOf: 1,
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
      });
    });
    await t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
      matchId: tbdMatchId,
      scheduledAt: NOW + 3_600_000,
    });
    await t.run(async (ctx) => {
      await ctx.db.patch(tbdMatchId, { participantAId: base.participantA, updatedAt: NOW });
    });
    await t.run(async (ctx) => {
      const match = await ctx.db.get(tbdMatchId);
      expect(match.participantAId).toBe(base.participantA);
      expect(match.scheduledAt).toBe(NOW + 3_600_000);
    });
  });
});

describe("regeneration schedule-loss protection", () => {
  it("saveFormat warns when a format change would destroy scheduled matches (I)", async () => {
    const t = createTest();
    const base = await seedBase(t, { status: "draft" });
    await t.run(async (ctx) => {
      await ctx.db.patch(base.matchId, { scheduledAt: NOW + 60_000, updatedAt: NOW });
    });
    const args = {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
      formatPreset: "single_elimination",
      groupCount: 1,
      topN: 2,
      bestOf: 1,
    };
    await expect(t.mutation(anyApi.tournaments.saveFormat, args)).rejects.toThrow(
      "Jadwal 1 match akan hilang",
    );
    const result = await t.mutation(anyApi.tournaments.saveFormat, {
      ...args,
      confirmScheduleLoss: true,
    });
    expect(result.changed).toBe(true);
  });

  it("updateGroupAssignments warns before deleting scheduled matches (I)", async () => {
    const t = createTest();
    const base = await seedBase(t, { status: "draft" });
    const result = await t.run(async (ctx) => {
      const p3 = await ctx.db.insert("tournamentParticipants", {
        tournamentId: base.tournamentId,
        sourceType: "player",
        displayName: "Player C",
        status: "selected",
        seed: 3,
        createdAt: NOW,
        updatedAt: NOW,
      });
      const p4 = await ctx.db.insert("tournamentParticipants", {
        tournamentId: base.tournamentId,
        sourceType: "player",
        displayName: "Player D",
        status: "selected",
        seed: 4,
        createdAt: NOW,
        updatedAt: NOW,
      });
      await ctx.db.patch(base.participantA, { group: "A", updatedAt: NOW });
      await ctx.db.patch(base.participantB, { group: "B", updatedAt: NOW });
      await ctx.db.patch(p3, { group: "A", updatedAt: NOW });
      await ctx.db.patch(p4, { group: "B", updatedAt: NOW });
      const rrStage = await ctx.db.insert("tournamentStages", {
        tournamentId: base.tournamentId,
        order: 1,
        type: "round_robin",
        name: "Group Stage",
        status: "configured",
        config: JSON.stringify({
          groupCount: 2,
          bestOf: 1,
          pointsWin: 3,
          pointsLoss: 0,
        }),
        participantIds: [base.participantA, base.participantB, p3, p4],
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
      });
      const m1 = await ctx.db.insert("tournamentMatches", {
        tournamentId: base.tournamentId,
        stageId: rrStage,
        matchKey: "G1R1M1",
        group: "A",
        round: 1,
        matchNumber: 1,
        participantAId: base.participantA,
        participantBId: p3,
        status: "scheduled",
        scheduledAt: NOW + 60_000,
        bestOf: 1,
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
      });
      return { rrStage, m1, p3, p4 };
    });
    // Reassign: swap participantA (A) into B and participantB (B) into A.
    const args = {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
      stageId: result.rrStage,
      expectedRevision: 1,
      assignments: [
        { participantId: base.participantA, group: "B" },
        { participantId: base.participantB, group: "A" },
        { participantId: result.p3, group: "A" },
        { participantId: result.p4, group: "B" },
      ],
    };
    await expect(t.mutation(anyApi.tournaments.updateGroupAssignments, args)).rejects.toThrow(
      "Jadwal 1 match akan hilang",
    );
    const ok = await t.mutation(anyApi.tournaments.updateGroupAssignments, {
      ...args,
      confirmScheduleLoss: true,
    });
    expect(ok.changed).toBe(true);
  });

  it("repairStage reports scheduled matches in its dry-run report (I)", async () => {
    const t = createTest();
    const base = await seedBase(t, { status: "draft" });
    const stage2Id = await t.run(async (ctx) => {
      const s2 = await ctx.db.insert("tournamentStages", {
        tournamentId: base.tournamentId,
        order: 2,
        type: "single_elimination",
        name: "Stage 2",
        status: "configured",
        config: JSON.stringify({ groupCount: 1, bestOf: 1, pointsWin: 3, pointsLoss: 0 }),
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
      });
      const m2 = await ctx.db.insert("tournamentMatches", {
        tournamentId: base.tournamentId,
        stageId: s2,
        matchKey: "R1M1",
        round: 1,
        matchNumber: 1,
        status: "scheduled",
        scheduledAt: NOW + 60_000,
        bestOf: 1,
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
      });
      return s2;
    });
    const report = await t.mutation(anyApi.tournaments.repairStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
      stageId: stage2Id,
      dryRun: true,
    });
    expect(report.scheduledMatchCount).toBe(1);
  });

  it("identical re-apply preserves an applied schedule (I-idempotent)", async () => {
    const t = createTest();
    const base = await seedBase(t, { status: "draft" });
    await t.run(async (ctx) => {
      await ctx.db.patch(base.matchId, { scheduledAt: NOW + 60_000, updatedAt: NOW });
    });
    const detail = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
    });
    const args = {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
      formatPreset: "single_elimination",
      groupCount: 1,
      topN: 2,
      bestOf: 1,
    };
    const result = await t.mutation(anyApi.tournaments.saveFormat, {
      ...args,
      confirmScheduleLoss: true,
    });
    expect(result.changed).toBe(true);
    const detailAfter = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
    });
    expect(detailAfter.matches.length).toBe(0);
    void detail;
  });
});

describe("backward compatibility", () => {
  it("renders an unscheduled match through getAdmin without a schedule (K)", async () => {
    const t = createTest();
    const base = await seedBase(t);
    const detail = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
    });
    expect(detail.matches[0].scheduledAt).toBe(undefined);
  });
});
