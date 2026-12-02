import { describe, expect, it } from "vitest";
import { planTournamentSchedule, type SchedulePlanMatch } from "./tournament_schedule_planner";

const config = {
  startDate: "2026-10-17",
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
const match = (
  id: string,
  number: number,
  fields: Partial<SchedulePlanMatch> = {},
): SchedulePlanMatch => ({
  id,
  key: id,
  round: 1,
  matchNumber: number,
  status: "scheduled",
  bestOf: 1,
  participantAId: `${id}-a`,
  participantBId: `${id}-b`,
  ...fields,
});

describe("canonical schedule planning", () => {
  it("plans 20:00, 21:00 and rolls the next match to the next daily window", () => {
    const plan = planTournamentSchedule([match("m1", 1), match("m2", 2), match("m3", 3)], config);
    expect(plan.conflicts).toEqual([]);
    expect(plan.rows.map((row) => new Date(row.scheduledAt!).toISOString())).toEqual([
      "2026-10-17T13:00:00.000Z",
      "2026-10-17T14:00:00.000Z",
      "2026-10-18T13:00:00.000Z",
    ]);
  });

  it("preserves manual, unknown-source and deliberately cleared manual slots", () => {
    const fixed = Date.parse("2026-10-18T14:00:00Z");
    const plan = planTournamentSchedule(
      [
        match("manual", 1, { scheduledAt: fixed, scheduleSource: "manual" }),
        match("historical", 2, { scheduledAt: fixed + 3_600_000 }),
        match("cleared", 3, { scheduleSource: "manual" }),
      ],
      config,
    );
    expect(plan.rows.map((row) => row.source)).toEqual(["preserved", "preserved", "preserved"]);
    expect(plan.rows[0].scheduledAt).toBe(fixed);
    expect(plan.rows[1].scheduledAt).toBe(fixed + 3_600_000);
    expect(plan.rows[2].scheduledAt).toBeUndefined();
  });

  it("respects graph dependencies, BO duration and rest before the conditional reset", () => {
    const plan = planTournamentSchedule(
      [
        match("gf1", 1, { bestOf: 3, nextMatchKey: "reset", loserNextMatchKey: "reset" }),
        match("reset", 2, {
          bestOf: 3,
          status: "conditional",
          participantAId: undefined,
          participantBId: undefined,
        }),
      ],
      { ...config, dailyEnd: "00:00" },
    );
    expect(plan.conflicts).toEqual([]);
    expect(plan.rows[1].scheduledAt).toBe(Date.parse("2026-10-18T13:00:00Z"));
    expect(plan.warnings.some((warning) => warning.includes("conditional"))).toBe(true);
  });

  it("uses parallel capacity for independent matches and keeps known players rested", () => {
    const plan = planTournamentSchedule(
      [
        match("m1", 1, { participantAId: "shared" }),
        match("m2", 2),
        match("m3", 3, { participantAId: "shared" }),
      ],
      { ...config, dailyEnd: "00:00", parallelCapacity: 2 },
    );
    expect(plan.rows[0].scheduledAt).toBe(plan.rows[1].scheduledAt);
    expect(plan.rows[2].scheduledAt! - plan.rows[0].scheduledAt!).toBeGreaterThanOrEqual(
      90 * 60_000,
    );
  });

  it("blocks fixed dependency conflicts and cyclic graphs", () => {
    const at = Date.parse("2026-10-17T13:00:00Z");
    const plan = planTournamentSchedule(
      [
        match("a", 1, { scheduledAt: at, nextMatchKey: "b" }),
        match("b", 2, { scheduledAt: at + 60_000 }),
      ],
      config,
    );
    expect(plan.conflicts.some((conflict) => conflict.includes("dependency"))).toBe(true);
    expect(() =>
      planTournamentSchedule(
        [match("a", 1, { nextMatchKey: "b" }), match("b", 2, { nextMatchKey: "a" })],
        config,
      ),
    ).toThrow("cycle");
  });

  it("replaces an existing slot only when its ID is explicitly selected", () => {
    const matches = [
      match("m1", 1, { scheduledAt: Date.parse("2026-10-19T13:00:00Z"), scheduleSource: "manual" }),
    ];
    expect(planTournamentSchedule(matches, config).rows[0].source).toBe("preserved");
    const replacement = planTournamentSchedule(matches, { ...config, replaceMatchIds: ["m1"] });
    expect(replacement.rows[0].source).toBe("auto");
    expect(replacement.rows[0].scheduledAt).toBe(Date.parse("2026-10-17T13:00:00Z"));
    expect(replacement).toEqual(
      planTournamentSchedule(matches, { ...config, replaceMatchIds: ["m1"] }),
    );
  });
});

describe("SQUAD CLASH group-stage matchday format", () => {
  // Two groups of four, circle-method rounds; matchNumber is global, round is per group.
  const teams = { A: ["a1", "a2", "a3", "a4"], B: ["b1", "b2", "b3", "b4"] };
  const pairs = [
    [0, 1, 2, 3],
    [2, 0, 3, 1],
    [0, 3, 2, 1],
  ];
  const squad: SchedulePlanMatch[] = [];
  for (const group of ["A", "B"] as const) {
    pairs.forEach((p, roundIndex) => {
      for (const [x, y] of [
        [p[0], p[1]],
        [p[2], p[3]],
      ]) {
        const n = squad.length + 1;
        squad.push(
          match(`m${n}`, n, {
            round: roundIndex + 1,
            group,
            participantAId: teams[group][x],
            participantBId: teams[group][y],
          }),
        );
      }
    });
  }
  const squadConfig = {
    ...config,
    startDate: "2026-12-03",
    dailyStart: "21:00",
    dailyEnd: "23:00",
    parallelCapacity: 2,
    allowedWeekdays: [1, 2, 3, 4, 5],
    roundsOnSeparateDays: true,
  };
  it("plays 4 matches per matchday in 2 sessions, both groups sharing each round", () => {
    const plan = planTournamentSchedule(squad, squadConfig);
    expect(plan.conflicts).toEqual([]);
    const slot = (key: string) =>
      new Date(plan.rows.find((row) => row.matchKey === key)!.scheduledAt!)
        .toISOString()
        .slice(0, 13);
    const session1 = (...keys: string[]) => keys.map(slot);
    expect(session1("m1", "m3", "m5")).toEqual(["2026-12-03T14", "2026-12-04T14", "2026-12-07T14"]);
    expect(slot("m7")).toBe(slot("m1")); // round 1: A-first and B-first share session 1
    expect(slot("m8")).toBe(slot("m2")); // second fixtures share session 2
    expect(slot("m2")).toBe("2026-12-03T15");
    const perDay = new Map<string, number>();
    for (const row of plan.rows) {
      const day = new Date(row.scheduledAt!).toISOString().slice(0, 10);
      perDay.set(day, (perDay.get(day) ?? 0) + 1);
    }
    expect([...perDay]).toEqual([
      ["2026-12-03", 4],
      ["2026-12-04", 4],
      ["2026-12-07", 4],
    ]);
  });
  it("keeps one-match-per-day behaviour for the old capacity-1 policy", () => {
    const plan = planTournamentSchedule(squad, {
      ...squadConfig,
      dailyEnd: "22:00",
      parallelCapacity: 1,
    });
    expect(new Set(plan.rows.map((row) => row.scheduledAt)).size).toBe(12);
  });
});
