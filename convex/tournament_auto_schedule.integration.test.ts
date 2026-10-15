import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin } from "./test_admin_helpers";

const config = {
  startDate: "2027-01-10",
  timezone: "WIB" as const,
  dailyStart: "20:00",
  dailyEnd: "22:00",
  slotIntervalMinutes: 60,
  bo1Minutes: 60,
  bo3Minutes: 120,
  bo5Minutes: 180,
  parallelCapacity: 1,
  restBufferMinutes: 30,
};
async function fixture() {
  const t = convexTest(schema, convexModules);
  const rows = await t.run(async (ctx) => {
    const now = Date.now();
    await createTestAdmin(ctx, "schedule-operator", ["bracket_match"]);
    await createTestAdmin(ctx, "schedule-denied-operator", ["hermes_ops"]);
    const roomId = await ctx.db.insert("rooms", {
      roomCode: "schedule-v2",
      title: "Cup",
      status: "Closed",
      matchTime: "20.00",
      registrationDeadline: "19.00",
      maxPlayers: 10,
      closedMessage: "Closed",
      timezoneLabel: "WIB",
      createdAt: now,
      updatedAt: now,
    });
    const tournamentId = await ctx.db.insert("tournaments", {
      roomId,
      name: "Cup",
      participantMode: "team",
      teamSize: 5,
      formatPreset: "round_robin",
      status: "ongoing",
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: "QA",
      updatedBy: "QA",
    });
    const stageId = await ctx.db.insert("tournamentStages", {
      tournamentId,
      order: 1,
      type: "round_robin",
      name: "RR",
      status: "active",
      config: "{}",
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });
    const matchIds = [];
    for (let index = 1; index <= 3; index++) {
      matchIds.push(
        await ctx.db.insert("tournamentMatches", {
          tournamentId,
          stageId,
          matchKey: `m${index}`,
          round: 1,
          matchNumber: index,
          status: "scheduled",
          bestOf: 1,
          revision: 1,
          createdAt: now,
          updatedAt: now,
        }),
      );
    }
    return { roomId, tournamentId, stageId, matchIds };
  });
  return {
    t,
    ...rows,
    args: {
      adminToken: "schedule-operator",
      tournamentId: rows.tournamentId,
      stageId: rows.stageId,
      expectedRevision: 1,
      config,
    },
  };
}

describe("canonical schedule preview/apply", () => {
  it("previews without writes, requires confirmation and applies an idempotent plan", async () => {
    const f = await fixture();
    const preview = await f.t.query(anyApi.tournaments.previewSchedule, f.args);
    expect(preview.conflicts).toEqual([]);
    await f.t.run(async (ctx) => {
      expect((await ctx.db.get(f.matchIds[0]))?.scheduledAt).toBeUndefined();
      expect(await ctx.db.query("auditLogs").collect()).toEqual([]);
    });
    await expect(
      f.t.mutation(anyApi.tournaments.applySchedule, {
        ...f.args,
        fingerprint: preview.fingerprint,
        confirm: false,
      }),
    ).rejects.toThrow("Konfirmasi");
    const applied = await f.t.mutation(anyApi.tournaments.applySchedule, {
      ...f.args,
      fingerprint: preview.fingerprint,
      confirm: true,
    });
    expect(applied).toMatchObject({ updatedCount: 3, idempotent: false });
    await f.t.run(async (ctx) => {
      const matches = await Promise.all(f.matchIds.map((id) => ctx.db.get(id)));
      // Schedule revisions must not invalidate the applied bracket graph.
      expect(matches.every((match) => match?.revision === 1)).toBe(true);
      expect(matches.map((match) => match?.scheduledAt)).toEqual([
        Date.parse("2027-01-10T13:00:00Z"),
        Date.parse("2027-01-10T14:00:00Z"),
        Date.parse("2027-01-11T13:00:00Z"),
      ]);
      expect(
        matches.every((match) => match?.scheduleSource === "auto" && match.scheduleRevision === 1),
      ).toBe(true);
      expect(
        matches.every((match) => match?.status === "scheduled" && match.scoreA === undefined),
      ).toBe(true);
    });
    await expect(
      f.t.mutation(anyApi.tournaments.applySchedule, {
        ...f.args,
        fingerprint: preview.fingerprint,
        confirm: true,
      }),
    ).resolves.toMatchObject({ updatedCount: 0, idempotent: true });
  });

  it("rejects stale previews after a manual edit and preserves that edit in later planning", async () => {
    const f = await fixture();
    const stale = await f.t.query(anyApi.tournaments.previewSchedule, f.args);
    const manualAt = Date.parse("2027-01-12T13:00:00Z");
    await f.t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
      adminToken: "schedule-operator",
      tournamentId: f.tournamentId,
      matchId: f.matchIds[0],
      scheduledAt: manualAt,
      expectedScheduleRevision: 0,
      reason: "Stream khusus",
    });
    await expect(
      f.t.mutation(anyApi.tournaments.applySchedule, {
        ...f.args,
        fingerprint: stale.fingerprint,
        confirm: true,
      }),
    ).rejects.toThrow("Tournament berubah");
    const nextArgs = { ...f.args, expectedRevision: 2 };
    const preview = await f.t.query(anyApi.tournaments.previewSchedule, nextArgs);
    expect(preview.rows.find((row) => row.matchId === f.matchIds[0])).toMatchObject({
      scheduledAt: manualAt,
      source: "preserved",
    });
    await f.t.mutation(anyApi.tournaments.applySchedule, {
      ...nextArgs,
      fingerprint: preview.fingerprint,
      confirm: true,
    });
    await expect(f.t.run((ctx) => ctx.db.get(f.matchIds[0]))).resolves.toMatchObject({
      scheduledAt: manualAt,
      scheduleSource: "manual",
      scheduleRevision: 1,
    });
    await expect(
      f.t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
        adminToken: "schedule-operator",
        tournamentId: f.tournamentId,
        matchId: f.matchIds[0],
        scheduledAt: manualAt + 60_000,
        expectedScheduleRevision: 0,
      }),
    ).rejects.toThrow("Jadwal berubah");
  });

  it("denies unrelated capabilities before returning a preview or writing schedules", async () => {
    const f = await fixture();
    await expect(
      f.t.query(anyApi.tournaments.previewSchedule, {
        ...f.args,
        adminToken: "schedule-denied-operator",
      }),
    ).rejects.toThrow("Tidak memiliki izin");
    await expect(
      f.t.mutation(anyApi.tournaments.applySchedule, {
        ...f.args,
        adminToken: "schedule-denied-operator",
        fingerprint: "fake",
        confirm: true,
      }),
    ).rejects.toThrow("Tidak memiliki izin");
    expect((await f.t.run((ctx) => ctx.db.get(f.matchIds[0])))?.scheduledAt).toBeUndefined();
  });

  it("previews a manual capacity conflict and rejects persistence without changing other matches", async () => {
    const f = await fixture();
    const at = Date.parse("2027-01-10T13:00:00Z");
    await f.t.run((ctx) =>
      ctx.db.patch(f.matchIds[1], {
        scheduledAt: at,
        scheduleSource: "manual",
        scheduleRevision: 1,
      }),
    );
    const request = {
      adminToken: "schedule-operator",
      tournamentId: f.tournamentId,
      matchId: f.matchIds[0],
      scheduledAt: at,
      expectedScheduleRevision: 0,
    };
    const preview = await f.t.query(anyApi.tournaments.previewMatchSchedule, request);
    expect(preview.conflicts.some((conflict: string) => conflict.includes("paralel"))).toBe(true);
    await expect(
      f.t.mutation(anyApi.tournaments.setTournamentMatchSchedule, request),
    ).rejects.toThrow("Konflik jadwal");
    expect((await f.t.run((ctx) => ctx.db.get(f.matchIds[0])))?.scheduledAt).toBeUndefined();
    expect((await f.t.run((ctx) => ctx.db.get(f.matchIds[1])))?.scheduledAt).toBe(at);
  });
});
