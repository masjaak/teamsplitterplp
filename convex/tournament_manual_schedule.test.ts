import { describe, expect, it } from "vitest";
import { manualScheduleConflicts } from "./tournament_manual_schedule";
import type { SchedulePlanMatch } from "./tournament_schedule_planner";

const at = Date.parse("2027-01-10T13:00:00Z");
const match = (id: string, fields: Partial<SchedulePlanMatch> = {}): SchedulePlanMatch => ({
  id,
  key: id,
  round: 1,
  matchNumber: 1,
  status: "scheduled",
  bestOf: 1,
  ...fields,
});
describe("manual schedule conflict preview", () => {
  it("identifies participant rest and downstream time impact without cascading edits", () => {
    const matches = [
      match("first", { participantAId: "same", scheduledAt: at, nextMatchKey: "final" }),
      match("final", { participantAId: "same", scheduledAt: at + 2 * 3_600_000 }),
    ];
    const result = manualScheduleConflicts(matches, "first", at + 3_600_000);
    expect(result.conflicts.some((conflict) => conflict.includes("final"))).toBe(true);
    expect(matches[1].scheduledAt).toBe(at + 2 * 3_600_000);
  });
  it("accepts an independent later-day edit and preserves explicit clearing", () => {
    const matches = [match("first", { scheduledAt: at }), match("other", { scheduledAt: at })];
    expect(manualScheduleConflicts(matches, "first", at + 86_400_000).conflicts).toEqual([]);
    expect(manualScheduleConflicts(matches, "first", null).conflicts).toEqual([]);
    expect(
      manualScheduleConflicts(matches, "first", at).conflicts.some((conflict) =>
        conflict.includes("paralel"),
      ),
    ).toBe(true);
  });
});
