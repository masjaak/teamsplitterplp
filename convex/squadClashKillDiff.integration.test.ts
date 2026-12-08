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
 * | Group recap missing                     | previewAdvancement          | canAdvance=false, lists group|
 * | Group recap missing                     | confirmAdvancement (manual) | rejected                     |
 * | Score corrected after recap saved       | previewAdvancement          | group recap "stale"          |
 * | Both recaps current, ranks clear        | previewAdvancement          | canAdvance=true + token      |
 * | Recap corrected after preview           | confirmAdvancement(token)   | rejected (stale preview)     |
 * | Preview token current                   | confirmAdvancement          | Stage 2 qualifiers locked    |
 * | Qualifiers locked                       | saveKillRecap               | rejected                     |
 * | Stage 2 configured with qualifiers      | applyStage (twice)          | 3 matches, second idempotent |
 * | Semifinals finished                     | updateMatchResult           | Final receives both winners  |
 */

const ADMIN = "kill-diff-admin-token";
const api = anyApi;

const TEAMS = {
  A: ["MPLP", "Tim Kerja Bakti Turtle 2", "Anomali Squad", "Objective"],
  B: ["KERJA BAKTI TURTTLE 1", "Pecinta Kopi Indonesia", "PAPYRUS Esport", "BBM"],
} as const;

// [group, teamA, teamB, winner is A?] — the live official BO1 results.
const RESULTS: Array<[string, string, string, boolean]> = [
  ["A", "Anomali Squad", "Tim Kerja Bakti Turtle 2", true],
  ["A", "MPLP", "Objective", false],
  ["A", "Objective", "Anomali Squad", false],
  ["A", "MPLP", "Tim Kerja Bakti Turtle 2", true],
  ["A", "Anomali Squad", "MPLP", true],
  ["A", "Objective", "Tim Kerja Bakti Turtle 2", true],
  ["B", "BBM", "Pecinta Kopi Indonesia", true],
  ["B", "KERJA BAKTI TURTTLE 1", "PAPYRUS Esport", false],
  ["B", "PAPYRUS Esport", "BBM", false],
  ["B", "KERJA BAKTI TURTTLE 1", "Pecinta Kopi Indonesia", true],
  ["B", "BBM", "KERJA BAKTI TURTTLE 1", false],
  ["B", "PAPYRUS Esport", "Pecinta Kopi Indonesia", true],
];

// Member recap (owner acceptance data 2026-12-08): [kills for, kills against].
const RECAP: Record<string, Record<string, [number, number]>> = {
  A: {
    "Anomali Squad": [67, 19],
    Objective: [36, 35],
    MPLP: [46, 41],
    "Tim Kerja Bakti Turtle 2": [12, 66],
  },
  B: {
    BBM: [59, 33],
    "KERJA BAKTI TURTTLE 1": [39, 27],
    "PAPYRUS Esport": [57, 52],
    "Pecinta Kopi Indonesia": [31, 74],
  },
};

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

const recapRows = (fx: Fixture, group: string, edit: Record<string, [number, number]> = {}) =>
  Object.entries({ ...RECAP[group], ...edit }).map(([name, [killsFor, killsAgainst]]) => ({
    participantId: fx.participant[name],
    killsFor,
    killsAgainst,
  }));

const stage = (fx: Fixture) => fx.t.run((ctx) => ctx.db.get(fx.groupStageId));

async function saveRecap(fx: Fixture, group: string, rows = recapRows(fx, group)) {
  const saved = (await stage(fx))!.killRecap?.find((entry) => entry.group === group);
  return await fx.t.mutation(api.tournaments.saveKillRecap, {
    adminToken: ADMIN,
    stageId: fx.groupStageId,
    group,
    rows,
    expectedRevision: saved?.revision ?? 0,
  });
}

const previewAdvancement = async (fx: Fixture) =>
  await fx.t.query(api.tournaments.previewAdvancement, {
    adminToken: ADMIN,
    tournamentId: fx.tournamentId,
    stageId: fx.groupStageId,
    expectedRevision: (await fx.t.run((ctx) => ctx.db.get(fx.tournamentId)))!.revision,
  });

describe("Squad Clash group Kill Diff recap", () => {
  it("stores one group atomically with an audit row and reads it back", async () => {
    const fx = await setupLiveEvent();
    await saveRecap(fx, "A");
    const recap = (await stage(fx))!.killRecap!;
    expect(recap.map((entry) => entry.group)).toEqual(["A"]);
    expect(recap[0].rows).toContainEqual({
      participantId: fx.participant["Anomali Squad"],
      killsFor: 67,
      killsAgainst: 19,
    });
    const audits = await fx.t.run((ctx) => ctx.db.query("auditLogs").collect());
    expect(audits.filter((row) => row.action === "tournament.kill_recap.save")).toHaveLength(1);
  });

  it.each([
    ["a missing team", (rows: any[]) => rows.slice(1), /semua tim/],
    ["a negative value", (rows: any[]) => [{ ...rows[0], killsFor: -1 }, ...rows.slice(1)], /bilangan bulat/],
    ["a fraction", (rows: any[]) => [{ ...rows[0], killsFor: 1.5 }, ...rows.slice(1)], /bilangan bulat/],
    ["unbalanced totals", (rows: any[]) => [{ ...rows[0], killsFor: 68 }, ...rows.slice(1)], /Total Kill Untuk/],
    ["a team from the other group", (rows: any[]) => [{ ...rows[0], participantId: "x" }, ...rows.slice(1)], /semua tim/],
  ])("rejects %s without writing", async (_label, mutate, message) => {
    const fx = await setupLiveEvent();
    const rows = mutate(recapRows(fx, "A"));
    if (rows[0].participantId === "x") rows[0].participantId = fx.participant.BBM;
    await expect(saveRecap(fx, "A", rows)).rejects.toThrow(message);
    expect((await stage(fx))!.killRecap).toBeUndefined();
  });

  it("rejects a save based on an outdated recap", async () => {
    const fx = await setupLiveEvent();
    await saveRecap(fx, "A");
    await expect(
      fx.t.mutation(api.tournaments.saveKillRecap, {
        adminToken: ADMIN,
        stageId: fx.groupStageId,
        group: "A",
        rows: recapRows(fx, "A"),
        expectedRevision: 0,
      }),
    ).rejects.toThrow(/berubah/);
  });

  it("rejects anonymous callers", async () => {
    const fx = await setupLiveEvent();
    await expect(
      fx.t.mutation(api.tournaments.saveKillRecap, {
        adminToken: "nope",
        stageId: fx.groupStageId,
        group: "A",
        rows: recapRows(fx, "A"),
        expectedRevision: 0,
      }),
    ).rejects.toThrow();
  });
});

describe("Squad Clash Stage 2 advancement", () => {
  it("holds Stage 2 until both group recaps exist and match the official scores", async () => {
    const fx = await setupLiveEvent();
    await saveRecap(fx, "A");
    let preview = await previewAdvancement(fx);
    expect(preview.canAdvance).toBe(false);
    expect(preview.killRecapIssues).toEqual([{ group: "B", reason: "missing" }]);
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
    ).rejects.toThrow(/Rekap Kill Diff.*Group B/);

    await saveRecap(fx, "B");
    // An official score correction asks for the group recap to be verified again.
    await fx.t.mutation(api.tournaments.correctMatchResult, {
      adminToken: ADMIN,
      matchId: fx.matchIds[0],
      scoreA: 0,
      scoreB: 1,
      reason: "Scorecard",
      expectedResultRevision: 1,
    });
    preview = await previewAdvancement(fx);
    expect(preview.killRecapIssues).toEqual([{ group: "A", reason: "stale" }]);
  });

  it("ranks by the member recap, pairs SF1/SF2 and fills the Final", async () => {
    const fx = await setupLiveEvent();
    await saveRecap(fx, "A");
    await saveRecap(fx, "B");
    const preview = await previewAdvancement(fx);
    const order = (group: string) =>
      preview.standings
        .filter((row: { group?: string }) => row.group === group)
        .map((row: { displayName: string; killsFor?: number; killsAgainst?: number; killDiff: number }) => [
          row.displayName,
          row.killsFor,
          row.killsAgainst,
          row.killDiff,
        ]);
    expect(order("A")).toEqual([
      ["Anomali Squad", 67, 19, 48],
      ["Objective", 36, 35, 1],
      ["MPLP", 46, 41, 5],
      ["Tim Kerja Bakti Turtle 2", 12, 66, -54],
    ]);
    expect(order("B")).toEqual([
      ["BBM", 59, 33, 26],
      ["KERJA BAKTI TURTTLE 1", 39, 27, 12],
      ["PAPYRUS Esport", 57, 52, 5],
      ["Pecinta Kopi Indonesia", 31, 74, -43],
    ]);
    expect(preview.canAdvance).toBe(true);

    // Admin standings (getAdmin) read the same ranking.
    const detail = await fx.t.query(api.tournaments.getAdmin, {
      adminToken: ADMIN,
      tournamentId: fx.tournamentId,
    });
    expect(
      detail.standings
        .filter((row: { group?: string }) => row.group === "B")
        .map((row: { displayName: string }) => row.displayName),
    ).toEqual(["BBM", "KERJA BAKTI TURTTLE 1", "PAPYRUS Esport", "Pecinta Kopi Indonesia"]);

    // A recap correction after the preview makes that preview unusable.
    await saveRecap(fx, "B", recapRows(fx, "B", { BBM: [40, 33], "PAPYRUS Esport": [76, 52] }));
    await expect(
      fx.t.mutation(api.tournaments.confirmAdvancement, {
        adminToken: ADMIN,
        tournamentId: fx.tournamentId,
        stageId: fx.groupStageId,
        expectedRevision: 6,
        previewToken: preview.previewToken,
      }),
    ).rejects.toThrow(/Preview qualifier/);
    await saveRecap(fx, "B");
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
    expect(confirmed.qualifierIds).toEqual([p["Anomali Squad"], p.BBM, p.Objective, p["KERJA BAKTI TURTTLE 1"]]);
    await expect(saveRecap(fx, "A")).rejects.toThrow(/stage berikutnya/);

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
    expect([sf1.participantAId, sf1.participantBId]).toEqual([p["Anomali Squad"], p["KERJA BAKTI TURTTLE 1"]]);
    expect([sf2.participantAId, sf2.participantBId]).toEqual([p.BBM, p.Objective]);
    expect(final.participantAId).toBeUndefined();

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
    expect([filled.participantAId, filled.participantBId]).toEqual([p["Anomali Squad"], p.Objective]);
  });
});
