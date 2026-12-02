import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin } from "./test_admin_helpers";

const oldConfig = {
  startDate: "2099-01-12", // Monday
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
const DAY = 86_400_000;
const rounds = [
  [
    [0, 1],
    [2, 3],
  ],
  [
    [2, 0],
    [3, 1],
  ],
  [
    [0, 3],
    [2, 1],
  ],
];

// Published 8-team / 2-group fixture scheduled one match per weekday (the production defect).
async function fixture() {
  const t = convexTest(schema, convexModules);
  const rows = await t.run(async (ctx) => {
    const now = Date.now();
    await createTestAdmin(ctx, "broadcast-operator-token", ["bracket_match"]);
    const roomId = await ctx.db.insert("rooms", {
      roomCode: "squad-clash",
      title: "Squad Clash",
      status: "Closed",
      matchTime: "21.00",
      registrationDeadline: "19.00",
      maxPlayers: 10,
      closedMessage: "Closed",
      timezoneLabel: "WIB",
      createdAt: now,
      updatedAt: now,
    });
    const tournamentId = await ctx.db.insert("tournaments", {
      roomId,
      name: "SQUAD CLASH",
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
      name: "Group Stage",
      status: "published",
      appliedRevision: 1,
      schedulePlanningConfig: JSON.stringify(oldConfig),
      config: "{}",
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });
    const teams = [];
    for (let i = 0; i < 8; i++)
      teams.push(
        await ctx.db.insert("tournamentParticipants", {
          tournamentId,
          sourceType: "team",
          sourceTeamName: `Squad ${i + 1}`,
          displayName: `Squad ${i + 1}`,
          status: "selected",
          seed: i + 1,
          createdAt: now,
          updatedAt: now,
        }),
      );
    const matchIds = [];
    let n = 0;
    for (const group of [0, 1])
      rounds.forEach((pairs, round) =>
        pairs.forEach(([x, y]) => {
          n++;
          matchIds.push(n);
        }),
      );
    matchIds.length = 0;
    n = 0;
    for (const group of [0, 1])
      for (let round = 0; round < 3; round++)
        for (const [x, y] of rounds[round]) {
          n++;
          matchIds.push(
            await ctx.db.insert("tournamentMatches", {
              tournamentId,
              stageId,
              matchKey: `g${group}-m${n}`,
              group: group === 0 ? "A" : "B",
              round: round + 1,
              matchNumber: n,
              participantAId: teams[group * 4 + x],
              participantBId: teams[group * 4 + y],
              status: "scheduled",
              bestOf: 1,
              revision: 1,
              scheduleRevision: 1,
              scheduleSource: "auto",
              // 12 distinct weekdays at 21:00 WIB, as in production
              scheduledAt: Date.parse("2099-01-12T14:00:00Z") + (n - 1) * DAY,
              createdAt: now,
              updatedAt: now,
            }),
          );
        }
    return { tournamentId, stageId, matchIds };
  });
  return { t, ...rows };
}

const squadConfig = {
  ...oldConfig,
  startDate: "2099-01-15", // Thursday
  dailyEnd: "23:00",
  parallelCapacity: 2,
};

async function repair(f: Awaited<ReturnType<typeof fixture>>) {
  const config = { ...squadConfig, replaceMatchIds: f.matchIds.map(String) };
  const args = {
    adminToken: "broadcast-operator-token",
    tournamentId: f.tournamentId,
    stageId: f.stageId,
    expectedRevision: 1,
    config,
  };
  const preview = await f.t.query(anyApi.tournaments.previewSchedule, args);
  expect(preview.conflicts).toEqual([]);
  await f.t.mutation(anyApi.tournaments.applySchedule, {
    ...args,
    fingerprint: preview.fingerprint,
    confirm: true,
  });
}

describe("published SQUAD CLASH matchday repair", () => {
  it("moves 12 one-per-day matches to 3 matchdays x 2 sessions x 2 matches without touching pairings", async () => {
    const f = await fixture();
    const before = await f.t.run((ctx) => ctx.db.query("tournamentMatches").collect());
    await repair(f);
    const after = await f.t.run((ctx) => ctx.db.query("tournamentMatches").collect());
    const sessions = new Map<number, number[]>();
    for (const m of after)
      sessions.set(m.scheduledAt!, [...(sessions.get(m.scheduledAt!) ?? []), m.matchNumber]);
    expect(
      [...sessions]
        .sort(([a], [b]) => a - b)
        .map(([at, nums]) => [new Date(at).toISOString(), nums.sort((a, b) => a - b)]),
    ).toEqual([
      ["2099-01-15T14:00:00.000Z", [1, 7]],
      ["2099-01-15T15:00:00.000Z", [2, 8]],
      ["2099-01-16T14:00:00.000Z", [3, 9]],
      ["2099-01-16T15:00:00.000Z", [4, 10]],
      ["2099-01-19T14:00:00.000Z", [5, 11]],
      ["2099-01-19T15:00:00.000Z", [6, 12]],
    ]);
    const strip = ({
      scheduledAt,
      scheduleRevision,
      scheduleSource,
      updatedAt,
      ...rest
    }: Record<string, unknown>) => rest;
    expect(after.map(strip)).toEqual(before.map(strip));
    expect(after.every((m) => m.scheduleSource === "auto" && m.scheduleRevision === 2)).toBe(true);
  });
});

describe("broadcast assignment per session", () => {
  const set = (f: Awaited<ReturnType<typeof fixture>>, matchId: unknown, isBroadcast: boolean) =>
    f.t.mutation(anyApi.tournaments.setTournamentMatchBroadcast, {
      adminToken: "broadcast-operator-token",
      tournamentId: f.tournamentId,
      matchId,
      isBroadcast,
    });
  const read = (f: Awaited<ReturnType<typeof fixture>>) =>
    f.t.run(async (ctx) =>
      (await ctx.db.query("tournamentMatches").collect())
        .filter((m) => m.isBroadcast)
        .map((m) => m.matchNumber)
        .sort((a, b) => a - b),
    );

  it("starts unset, keeps one broadcast per session, and never touches schedule or result fields", async () => {
    const f = await fixture();
    await repair(f);
    expect(await read(f)).toEqual([]);
    const [m1, , , , , , m7] = f.matchIds;
    const before = await f.t.run((ctx) => ctx.db.get(m1));
    await set(f, m1, true);
    expect(await read(f)).toEqual([1]);
    await set(f, m7, true); // same session: selection moves, never two
    expect(await read(f)).toEqual([7]);
    const after = await f.t.run((ctx) => ctx.db.get(m1));
    expect({ ...after, isBroadcast: undefined, updatedAt: 0 }).toEqual({
      ...before,
      isBroadcast: undefined,
      updatedAt: 0,
    });
    await set(f, m7, false);
    expect(await read(f)).toEqual([]);
  });

  it("rejects unscheduled and finished matches", async () => {
    const f = await fixture();
    await f.t.run(async (ctx) => {
      await ctx.db.patch(f.matchIds[0], { status: "finished" });
      await ctx.db.patch(f.matchIds[1], { scheduledAt: undefined });
    });
    await expect(set(f, f.matchIds[0], true)).rejects.toThrow();
    await expect(set(f, f.matchIds[1], true)).rejects.toThrow();
  });

  it("clears the flag when a manual edit moves the match to another session", async () => {
    const f = await fixture();
    await repair(f);
    await set(f, f.matchIds[0], true);
    const m = await f.t.run((ctx) => ctx.db.get(f.matchIds[0]));
    await f.t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
      adminToken: "broadcast-operator-token",
      tournamentId: f.tournamentId,
      matchId: f.matchIds[0],
      scheduledAt: Date.parse("2099-01-22T14:00:00Z"),
      expectedScheduleRevision: m!.scheduleRevision,
    });
    expect(await read(f)).toEqual([]);
  });

  it("exposes the flag on the published bracket", async () => {
    const f = await fixture();
    await set(f, f.matchIds[0], true);
    const bracket = await f.t.query(anyApi.tournaments.getPublishedBracket, {
      tournamentId: f.tournamentId,
      stageId: f.stageId,
    });
    const state = (res: typeof bracket, id: unknown) =>
      res.matches.find((m: { _id: unknown }) => m._id === id).broadcast;
    expect(state(bracket, f.matchIds[0])).toBe("live");
    expect(state(bracket, f.matchIds[1])).toBe("unassigned");
    const sameSession = Date.parse("2099-01-12T14:00:00Z");
    await f.t.run(async (ctx) => {
      await ctx.db.patch(f.matchIds[0], { scheduledAt: sameSession });
      await ctx.db.patch(f.matchIds[1], { scheduledAt: sameSession });
    });
    const again = await f.t.query(anyApi.tournaments.getPublishedBracket, {
      tournamentId: f.tournamentId,
      stageId: f.stageId,
    });
    expect(state(again, f.matchIds[1])).toBe("off_stream");
  });
});
