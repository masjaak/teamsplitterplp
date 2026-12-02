import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin } from "./test_admin_helpers";

const config = {
  startDate: "2099-01-12",
  timezone: "WIB" as const,
  dailyStart: "21:00",
  dailyEnd: "22:00",
  slotIntervalMinutes: 60,
  bo1Minutes: 60,
  bo3Minutes: 120,
  bo5Minutes: 180,
  parallelCapacity: 1,
  restBufferMinutes: 30,
  allowedWeekdays: [1, 2, 3, 4, 5],
  roundsOnSeparateDays: true,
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
      status: "registration_closed",
      registrationPolicy: "squad_v1",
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
      status: "published",
      appliedRevision: 1,
      schedulePlanningConfig: JSON.stringify(config),
      config: "{}",
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });
    const participants = [];
    for (let i = 0; i < 8; i++)
      participants.push(
        await ctx.db.insert("tournamentParticipants", {
          tournamentId,
          sourceType: "team",
          sourceTeamName: `QA Squad ${i + 1}`,
          displayName: `QA Squad ${i + 1}`,
          status: "selected",
          seed: i + 1,
          createdAt: now,
          updatedAt: now,
        }),
      );
    await ctx.db.patch(stageId, { participantIds: participants });
    const matchIds = [];
    let day = 0;
    const pairs = [
      [
        [0, 3],
        [1, 2],
      ],
      [
        [0, 2],
        [3, 1],
      ],
      [
        [0, 1],
        [2, 3],
      ],
    ];
    for (let round = 0; round < 3; round++)
      for (let group = 0; group < 2; group++)
        for (let pair = 0; pair < 2; pair++) {
          let scheduledAt = Date.parse("2099-01-12T14:00:00Z") + day * 86_400_000;
          while ([0, 6].includes(new Date(scheduledAt + 7 * 3_600_000).getUTCDay())) {
            day++;
            scheduledAt += 86_400_000;
          }
          day++;
          const [x, y] = pairs[round][pair];
          matchIds.push(
            await ctx.db.insert("tournamentMatches", {
              tournamentId,
              stageId,
              matchKey: `g${group === 0 ? "A" : "B"}-m${round * 2 + pair + 1}`,
              group: group === 0 ? "A" : "B",
              round: round + 1,
              matchNumber: group * 6 + round * 2 + pair + 1,
              participantAId: participants[group * 4 + x],
              participantBId: participants[group * 4 + y],
              status: "scheduled",
              bestOf: 1,
              revision: 1,
              scheduleRevision: 3,
              scheduleSource: "auto",
              scheduledAt,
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

describe("published squad_v1 group-stage manual schedule", () => {
  it.each(["2099-02-02T14:00:00Z", "2099-01-12T15:00:00Z"])(
    "saves available date/time %s with canonical public readback and audit",
    async (date) => {
      const f = await fixture();
      const scheduledAt = Date.parse(date);
      const before = await f.t.run((ctx) => ctx.db.query("tournamentMatches").collect());
      const args = {
        adminToken: "schedule-operator",
        tournamentId: f.tournamentId,
        matchId: f.matchIds[0],
        scheduledAt,
        expectedScheduleRevision: 3,
        reason: "QA reschedule",
      };
      const preview = await f.t.query(anyApi.tournaments.previewMatchSchedule, args);
      expect(preview.conflicts).toEqual([]);
      await f.t.mutation(anyApi.tournaments.setTournamentMatchSchedule, args);
      const after = await f.t.run((ctx) => ctx.db.get(f.matchIds[0]));
      expect(after).toMatchObject({ scheduledAt, scheduleSource: "manual", scheduleRevision: 4 });
      const rest = await f.t.run((ctx) => ctx.db.query("tournamentMatches").collect());
      expect(rest.filter((m) => m._id !== f.matchIds[0])).toEqual(
        before.filter((m) => m._id !== f.matchIds[0]),
      );
      const publicBracket = await f.t.query(anyApi.tournaments.getPublishedBracket, {
        tournamentId: f.tournamentId,
        stageId: f.stageId,
      });
      expect(publicBracket.matches.find((m) => m._id === f.matchIds[0]).scheduledAt).toBe(
        scheduledAt,
      );
      const roomBracket = await f.t.query(anyApi.tournaments.getPublishedBracketForRoom, {
        roomCode: "schedule-v2",
      });
      expect(roomBracket.matches.find((m) => m._id === f.matchIds[0]).scheduledAt).toBe(
        scheduledAt,
      );
      const detail = await f.t.query(anyApi.tournaments.getAdmin, {
        adminToken: "schedule-operator",
        tournamentId: f.tournamentId,
      });
      expect(detail.matches.find((m) => m._id === f.matchIds[0]).scheduledAt).toBe(scheduledAt);
      const audits = await f.t.run((ctx) => ctx.db.query("auditLogs").collect());
      expect(
        audits.some(
          (a) =>
            a.action === "tournament.match_schedule.update" &&
            JSON.parse(a.after!).scheduleRevision === 4,
        ),
      ).toBe(true);
      const plan = await f.t.query(anyApi.tournaments.previewSchedule, {
        ...f.args,
        expectedRevision: 2,
      });
      expect(plan.rows.find((m) => m.matchId === f.matchIds[0])).toMatchObject({
        source: "preserved",
        scheduledAt,
      });
    },
  );
  it("rejects excluded weekend at preview and mutation without writes", async () => {
    const f = await fixture();
    const before = await f.t.run((ctx) => ctx.db.get(f.matchIds[0]));
    const args = {
      adminToken: "schedule-operator",
      tournamentId: f.tournamentId,
      matchId: f.matchIds[0],
      scheduledAt: Date.parse("2099-02-07T14:00:00Z"),
      expectedScheduleRevision: 3,
    };
    expect(
      (await f.t.query(anyApi.tournaments.previewMatchSchedule, args)).conflicts.join(" "),
    ).toMatch(/hari/);
    await expect(f.t.mutation(anyApi.tournaments.setTournamentMatchSchedule, args)).rejects.toThrow(
      /hari/,
    );
    expect(await f.t.run((ctx) => ctx.db.get(f.matchIds[0]))).toEqual(before);
  });
  it("requires a revision on squad scheduling, including direct callers", async () => {
    const f = await fixture();
    await expect(
      f.t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
        adminToken: "schedule-operator",
        tournamentId: f.tournamentId,
        matchId: f.matchIds[0],
        scheduledAt: Date.parse("2099-02-02T14:00:00Z"),
      }),
    ).rejects.toThrow(/Revision/);
  });
});

it("edits another match independently and recovers a stale revision", async () => {
  const f = await fixture();
  const target = f.matchIds[1];
  const initial = await f.t.run((ctx) => ctx.db.get(f.matchIds[0]));
  const args = {
    adminToken: "schedule-operator",
    tournamentId: f.tournamentId,
    matchId: target,
    scheduledAt: Date.parse("2099-02-03T14:00:00Z"),
    expectedScheduleRevision: 3,
  };
  await f.t.mutation(anyApi.tournaments.setTournamentMatchSchedule, args);
  await expect(
    f.t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
      ...args,
      scheduledAt: args.scheduledAt + 86_400_000,
    }),
  ).rejects.toThrow("Jadwal berubah");
  const preview = await f.t.query(anyApi.tournaments.previewMatchSchedule, {
    ...args,
    scheduledAt: args.scheduledAt + 86_400_000,
    expectedScheduleRevision: 4,
  });
  expect(preview.conflicts).toEqual([]);
  await f.t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
    ...args,
    scheduledAt: preview.scheduledAt,
    expectedScheduleRevision: preview.scheduleRevision,
  });
  expect(await f.t.run((ctx) => ctx.db.get(target))).toMatchObject({
    scheduleRevision: 5,
    scheduleSource: "manual",
    scheduledAt: args.scheduledAt + 86_400_000,
  });
  expect(await f.t.run((ctx) => ctx.db.get(f.matchIds[0]))).toEqual(initial);
});
it("moves a legacy weekend slot to an allowed weekday and preserves explicit clearing", async () => {
  const f = await fixture();
  const id = f.matchIds[0];
  await f.t.run((ctx) => ctx.db.patch(id, { scheduledAt: Date.parse("2099-02-07T14:00:00Z") }));
  const args = {
    adminToken: "schedule-operator",
    tournamentId: f.tournamentId,
    matchId: id,
    scheduledAt: Date.parse("2099-02-09T14:00:00Z"),
    expectedScheduleRevision: 3,
  };
  expect((await f.t.query(anyApi.tournaments.previewMatchSchedule, args)).conflicts).toEqual([]);
  await f.t.mutation(anyApi.tournaments.setTournamentMatchSchedule, args);
  await f.t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
    ...args,
    scheduledAt: null,
    expectedScheduleRevision: 4,
  });
  const row = await f.t.run((ctx) => ctx.db.get(id));
  expect(row?.scheduledAt).toBeUndefined();
  expect(row?.scheduleSource).toBe("manual");
  const plan = await f.t.query(anyApi.tournaments.previewSchedule, {
    ...f.args,
    expectedRevision: 3,
  });
  expect(plan.rows.find((r) => r.matchId === id)?.source).toBe("preserved");
  expect(plan.rows.find((r) => r.matchId === id)?.scheduledAt).toBeUndefined();
});
it.each(["finished", "archived", "unauthorized"])(
  "protects %s schedule without writes",
  async (state) => {
    const f = await fixture();
    if (state === "finished")
      await f.t.run((ctx) =>
        ctx.db.patch(f.matchIds[0], { status: "finished", scoreA: 1, scoreB: 0 }),
      );
    if (state === "archived")
      await f.t.run((ctx) => ctx.db.patch(f.tournamentId, { status: "archived" }));
    const before = await f.t.run((ctx) => ctx.db.get(f.matchIds[0]));
    const args = {
      adminToken: state === "unauthorized" ? "schedule-denied-operator" : "schedule-operator",
      tournamentId: f.tournamentId,
      matchId: f.matchIds[0],
      scheduledAt: Date.parse("2099-02-02T14:00:00Z"),
      expectedScheduleRevision: 3,
    };
    await expect(f.t.query(anyApi.tournaments.previewMatchSchedule, args)).rejects.toThrow();
    await expect(
      f.t.mutation(anyApi.tournaments.setTournamentMatchSchedule, args),
    ).rejects.toThrow();
    expect(await f.t.run((ctx) => ctx.db.get(f.matchIds[0]))).toEqual(before);
  },
);
