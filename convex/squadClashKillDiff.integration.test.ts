import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import type { Id } from "./_generated/dataModel";
import { convexModules } from "./test.setup";
import { createTestSuperadmin } from "./test_admin_helpers";

/*
 * Squad Clash Stage 1 -> Stage 2 transition table (fixture mirrors the live event:
 * 12/12 BO1 results, Group B is a circular three-team tie on 6 points).
 *
 * | State                                   | Event                       | Result                      |
 * | Stage 1 completed, Kill Diff missing    | previewAdvancement          | canAdvance=false, lists gaps |
 * | Stage 1 completed, Kill Diff missing    | confirmAdvancement (manual) | rejected                     |
 * | Kill Diff complete, ranks #1/#2 clear   | previewAdvancement          | canAdvance=true + token      |
 * | Kill Diff changed after preview         | confirmAdvancement(token)   | rejected (stale preview)     |
 * | Preview token current                   | confirmAdvancement          | Stage 2 qualifiers locked    |
 * | Qualifiers locked                       | setMatchKillDiff            | rejected                     |
 * | Stage 2 configured with qualifiers      | applyStage (twice)          | 3 matches, second idempotent |
 * | Semifinals finished                     | updateMatchResult           | Final receives both winners  |
 */

const ADMIN = "kill-diff-admin-token";
const api = anyApi;

const TEAMS = {
  A: ["MPLP", "Tim Kerja Bakti Turtle 2", "Anomali Squad", "Objective"],
  B: ["KERJA BAKTI TURTTLE 1", "Pecinta Kopi Indonesia", "PAPYRUS Esport", "BBM"],
} as const;

// [group, teamA, teamB, winner is A?, Kill Diff for team A]
const RESULTS: Array<[string, string, string, boolean, number]> = [
  ["A", "Anomali Squad", "Tim Kerja Bakti Turtle 2", true, 8],
  ["A", "MPLP", "Objective", false, -3],
  ["A", "Objective", "Anomali Squad", false, -5],
  ["A", "MPLP", "Tim Kerja Bakti Turtle 2", true, 4],
  ["A", "Anomali Squad", "MPLP", true, 6],
  ["A", "Objective", "Tim Kerja Bakti Turtle 2", true, 0],
  ["B", "BBM", "Pecinta Kopi Indonesia", true, 6],
  ["B", "KERJA BAKTI TURTTLE 1", "PAPYRUS Esport", false, -1],
  ["B", "PAPYRUS Esport", "BBM", false, -2],
  ["B", "KERJA BAKTI TURTTLE 1", "Pecinta Kopi Indonesia", true, 8],
  ["B", "BBM", "KERJA BAKTI TURTTLE 1", false, 2],
  ["B", "PAPYRUS Esport", "Pecinta Kopi Indonesia", true, 4],
];

async function setupLiveEvent() {
  const t = convexTest(schema, convexModules);
  await t.run((ctx) => createTestSuperadmin(ctx, ADMIN));
  const ids = await t.run(async (ctx) => {
    const roomId = await ctx.db.insert("rooms", {
      roomCode: "squad-clash",
      title: "SQUAD CLASH",
      status: "Open",
      registrationState: "closed",
      matchTime: "",
      matchAt: "2026-12-03T14:00:00Z",
      registrationDeadline: "",
      maxPlayers: 40,
      closedMessage: "",
      timezoneLabel: "WIB",
      createdAt: 1,
      updatedAt: 1,
    });
    const tournamentId = await ctx.db.insert("tournaments", {
      roomId,
      name: "SQUAD CLASH",
      participantMode: "team",
      teamSize: 5,
      formatPreset: "group_to_single",
      registrationPolicy: "squad_v1",
      status: "ongoing",
      revision: 6,
      createdAt: 1,
      updatedAt: 1,
      createdBy: "Fixture",
      updatedBy: "Fixture",
    });
    const participant: Record<string, Id<"tournamentParticipants">> = {};
    for (const [group, names] of Object.entries(TEAMS)) {
      for (const displayName of names) {
        participant[displayName] = await ctx.db.insert("tournamentParticipants", {
          tournamentId,
          sourceType: "team",
          sourceTeamName: displayName,
          displayName,
          status: "selected",
          group,
          createdAt: 1,
          updatedAt: 1,
        });
      }
    }
    const groupStageId = await ctx.db.insert("tournamentStages", {
      tournamentId,
      order: 1,
      type: "round_robin",
      name: "Group Stage",
      status: "completed",
      config: JSON.stringify({
        groupCount: 2,
        bestOf: 1,
        pointsWin: 3,
        pointsLoss: 0,
        advancement: { mode: "per_group", topN: 2 },
      }),
      participantIds: Object.values(participant),
      revision: 1,
      createdAt: 1,
      updatedAt: 1,
    });
    const playoffStageId = await ctx.db.insert("tournamentStages", {
      tournamentId,
      order: 2,
      type: "single_elimination",
      name: "Single Elimination",
      status: "configured",
      config: JSON.stringify({
        groupCount: 1,
        bestOf: 3,
        pointsWin: 3,
        pointsLoss: 0,
        seedingMethod: "standings",
        finalBestOf: 5,
      }),
      sourceStageId: groupStageId,
      revision: 1,
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.patch(tournamentId, { activeStageId: groupStageId });
    const matchIds: Id<"tournamentMatches">[] = [];
    const counters: Record<string, number> = { A: 0, B: 0 };
    for (const [index, [group, a, b, aWins]] of RESULTS.entries()) {
      counters[group]++;
      matchIds.push(
        await ctx.db.insert("tournamentMatches", {
          tournamentId,
          stageId: groupStageId,
          matchKey: `g${group}-m${counters[group]}`,
          group,
          bracketSection: "round_robin",
          round: Math.ceil(counters[group] / 2),
          matchNumber: index + 1,
          participantAId: participant[a],
          participantBId: participant[b],
          scoreA: aWins ? 1 : 0,
          scoreB: aWins ? 0 : 1,
          winnerParticipantId: aWins ? participant[a] : participant[b],
          loserParticipantId: aWins ? participant[b] : participant[a],
          status: "finished",
          scheduledAt: Date.UTC(2026, 11, 3, 14) + index * 3_600_000,
          scheduleSource: "auto",
          scheduleRevision: 3,
          resultRevision: 1,
          bestOf: 1,
          revision: 1,
          createdAt: 1,
          updatedAt: 1,
        }),
      );
    }
    return { tournamentId, groupStageId, playoffStageId, participant, matchIds };
  });
  return { t, ...ids };
}

type Fixture = Awaited<ReturnType<typeof setupLiveEvent>>;

const setKillDiff = (
  fx: Fixture,
  index: number,
  killDiffA: number | null,
  killDiffB: number | null,
  extra: Record<string, unknown> = {},
) =>
  fx.t
    .run(async (ctx) => (await ctx.db.get(fx.matchIds[index]))!.resultRevision ?? 0)
    .then((expectedResultRevision) =>
      fx.t.mutation(api.tournaments.setMatchKillDiff, {
        adminToken: ADMIN,
        matchId: fx.matchIds[index],
        killDiffA,
        killDiffB,
        expectedResultRevision,
        ...extra,
      }),
    );

async function fillAllKillDiffs(fx: Fixture) {
  for (const [index, [, , , , killDiffA]] of RESULTS.entries()) {
    await setKillDiff(fx, index, killDiffA, -killDiffA);
  }
}

const previewAdvancement = async (fx: Fixture) =>
  await fx.t.query(api.tournaments.previewAdvancement, {
    adminToken: ADMIN,
    tournamentId: fx.tournamentId,
    stageId: fx.groupStageId,
    expectedRevision: (await fx.t.run((ctx) => ctx.db.get(fx.tournamentId)))!.revision,
  });

describe("Squad Clash Kill Diff input", () => {
  it("stores +8/−8 and 0/0 without touching score, winner, schedule or broadcast", async () => {
    const fx = await setupLiveEvent();
    const before = await fx.t.run((ctx) => ctx.db.get(fx.matchIds[0]));

    await setKillDiff(fx, 0, 8, -8);
    await setKillDiff(fx, 5, 0, 0);

    const after = await fx.t.run((ctx) => ctx.db.get(fx.matchIds[0]));
    expect(after).toMatchObject({ killDiffA: 8, killDiffB: -8, resultRevision: 2 });
    for (const field of [
      "scoreA",
      "scoreB",
      "winnerParticipantId",
      "loserParticipantId",
      "status",
      "scheduledAt",
      "scheduleRevision",
      "isBroadcast",
      "participantAId",
      "participantBId",
    ] as const) {
      expect(after![field]).toEqual(before![field]);
    }
    expect(await fx.t.run((ctx) => ctx.db.get(fx.matchIds[5]))).toMatchObject({
      killDiffA: 0,
      killDiffB: 0,
    });
    const audits = await fx.t.run((ctx) => ctx.db.query("auditLogs").collect());
    expect(audits.filter((row) => row.action === "tournament.match.kill_diff")).toHaveLength(2);
  });

  it.each([
    [8, -7, /berlawanan/],
    [8, null, /kedua tim/],
    [null, -8, /kedua tim/],
    [1.5, -1.5, /bilangan bulat/],
  ])("rejects the pair %s / %s", async (a, b, message) => {
    const fx = await setupLiveEvent();
    await expect(setKillDiff(fx, 0, a, b)).rejects.toThrow(message);
    expect(await fx.t.run((ctx) => ctx.db.get(fx.matchIds[0]))).not.toHaveProperty("killDiffA");
  });

  it("rejects a stale revision and requires a reason to change a stored value", async () => {
    const fx = await setupLiveEvent();
    await setKillDiff(fx, 0, 8, -8);
    await expect(
      fx.t.mutation(api.tournaments.setMatchKillDiff, {
        adminToken: ADMIN,
        matchId: fx.matchIds[0],
        killDiffA: 9,
        killDiffB: -9,
        expectedResultRevision: 1,
        reason: "scorecard",
      }),
    ).rejects.toThrow(/berubah/);
    await expect(setKillDiff(fx, 0, 9, -9)).rejects.toThrow(/Alasan/);
    await setKillDiff(fx, 0, 9, -9, { reason: "Scorecard diverifikasi" });
    expect(await fx.t.run((ctx) => ctx.db.get(fx.matchIds[0]))).toMatchObject({
      killDiffA: 9,
      killDiffB: -9,
      resultRevision: 3,
    });
  });

  it("rejects anonymous callers", async () => {
    const fx = await setupLiveEvent();
    await expect(
      fx.t.mutation(api.tournaments.setMatchKillDiff, {
        adminToken: "nope",
        matchId: fx.matchIds[0],
        killDiffA: 1,
        killDiffB: -1,
        expectedResultRevision: 1,
      }),
    ).rejects.toThrow();
  });
});

describe("Squad Clash Stage 2 advancement", () => {
  it("holds Stage 2 while one match lacks Kill Diff, even with manual qualifiers", async () => {
    const fx = await setupLiveEvent();
    await fillAllKillDiffs(fx);
    await setKillDiff(fx, 11, null, null, { reason: "Belum diverifikasi" });

    const preview = await previewAdvancement(fx);
    expect(preview.canAdvance).toBe(false);
    expect(preview.missingKillDiffMatches.map((row: { matchKey: string }) => row.matchKey)).toEqual(
      ["gB-m6"],
    );
    await expect(
      fx.t.mutation(api.tournaments.confirmAdvancement, {
        adminToken: ADMIN,
        tournamentId: fx.tournamentId,
        stageId: fx.groupStageId,
        expectedRevision: 6,
        manualQualifierIds: [
          fx.participant["Anomali Squad"],
          fx.participant.Objective,
          fx.participant.BBM,
          fx.participant["KERJA BAKTI TURTTLE 1"],
        ],
      }),
    ).rejects.toThrow(/Kill Diff belum lengkap.*gB-m6/);
  });

  it("ranks Group B by Kill Diff, pairs A1-B2 / B1-A2 and fills the Final", async () => {
    const fx = await setupLiveEvent();
    await fillAllKillDiffs(fx);
    const preview = await previewAdvancement(fx);
    const groupB = preview.standings.filter((row: { group?: string }) => row.group === "B");

    expect(
      groupB.map((row: { displayName: string; killDiff: number }) => [
        row.displayName,
        row.killDiff,
      ]),
    ).toEqual([
      ["BBM", 10],
      ["KERJA BAKTI TURTTLE 1", 5],
      ["PAPYRUS Esport", 3],
      ["Pecinta Kopi Indonesia", -18],
    ]);
    expect(preview.canAdvance).toBe(true);
    expect(preview.missingKillDiffMatches).toEqual([]);

    // A correction after the preview makes that preview unusable.
    await setKillDiff(fx, 10, -20, 20, { reason: "Recount" });
    await expect(
      fx.t.mutation(api.tournaments.confirmAdvancement, {
        adminToken: ADMIN,
        tournamentId: fx.tournamentId,
        stageId: fx.groupStageId,
        expectedRevision: 6,
        previewToken: preview.previewToken,
      }),
    ).rejects.toThrow(/Preview qualifier/);
    await setKillDiff(fx, 10, 2, -2, { reason: "Recount dibatalkan" });
    const fresh = await previewAdvancement(fx);
    expect(fresh.previewToken).toBe(preview.previewToken);

    const confirmed = await fx.t.mutation(api.tournaments.confirmAdvancement, {
      adminToken: ADMIN,
      tournamentId: fx.tournamentId,
      stageId: fx.groupStageId,
      expectedRevision: 6,
      previewToken: fresh.previewToken,
    });
    const p = fx.participant;
    expect(confirmed.qualifierIds).toEqual([
      p["Anomali Squad"],
      p.BBM,
      p.Objective,
      p["KERJA BAKTI TURTTLE 1"],
    ]);

    // Qualifiers are locked: Stage 1 data can no longer move the seeding.
    await expect(setKillDiff(fx, 0, 1, -1, { reason: "late" })).rejects.toThrow(/stage berikutnya/);

    const stagePreview = await fx.t.query(api.tournaments.previewStage, {
      adminToken: ADMIN,
      tournamentId: fx.tournamentId,
      stageId: fx.playoffStageId,
      expectedRevision: confirmed.revision,
    });
    const apply = () =>
      fx.t.mutation(api.tournaments.applyStage, {
        adminToken: ADMIN,
        tournamentId: fx.tournamentId,
        stageId: fx.playoffStageId,
        expectedRevision: confirmed.revision,
        previewToken: stagePreview.previewToken,
      });
    await apply();
    expect(await apply()).toMatchObject({ idempotent: true, matchCount: 3 });

    const playoff = async () =>
      (
        await fx.t.run((ctx) =>
          ctx.db
            .query("tournamentMatches")
            .withIndex("by_stageId", (q) => q.eq("stageId", fx.playoffStageId))
            .collect(),
        )
      ).sort((a, b) => a.matchNumber - b.matchNumber);
    const [sf1, sf2, final] = await playoff();
    expect([sf1.participantAId, sf1.participantBId]).toEqual([
      p["Anomali Squad"],
      p["KERJA BAKTI TURTTLE 1"],
    ]);
    expect([sf2.participantAId, sf2.participantBId]).toEqual([p.BBM, p.Objective]);
    expect(final).toMatchObject({ status: "scheduled", bestOf: 5 });
    expect(final.participantAId).toBeUndefined();
    expect(final.participantBId).toBeUndefined();

    const tournament = await fx.t.run((ctx) => ctx.db.get(fx.tournamentId));
    await fx.t.mutation(api.tournaments.publishStage, {
      adminToken: ADMIN,
      tournamentId: fx.tournamentId,
      stageId: fx.playoffStageId,
      expectedRevision: tournament!.revision,
    });
    await fx.t.mutation(api.tournaments.startStage, {
      adminToken: ADMIN,
      tournamentId: fx.tournamentId,
      stageId: fx.playoffStageId,
    });
    for (const [match, scoreA, scoreB] of [
      [sf1, 2, 1],
      [sf2, 0, 2],
    ] as const) {
      await fx.t.mutation(api.tournaments.updateMatchResult, {
        adminToken: ADMIN,
        matchId: match._id,
        scoreA,
        scoreB,
        expectedResultRevision: 0,
      });
    }
    const filled = (await playoff())[2];
    expect([filled.participantAId, filled.participantBId]).toEqual([
      p["Anomali Squad"],
      p.Objective,
    ]);
    expect(await playoff()).toHaveLength(3);
  });
});
