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
