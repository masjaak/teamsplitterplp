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

describe("saved weekday policy for manual edits", () => {
  const policy = {
    bo1Minutes: 60,
    bo3Minutes: 120,
    bo5Minutes: 180,
    parallelCapacity: 1,
    restBufferMinutes: 30,
    timezone: "WIB" as const,
    allowedWeekdays: [1, 2, 3, 4, 5],
  };
  it.each(["WIB", "WITA", "WIT"] as const)("uses %s local weekday rather than UTC", (timezone) => {
    const offset = { WIB: 7, WITA: 8, WIT: 9 }[timezone];
    const sunday = Date.UTC(2099, 0, 11, 23 - offset, 0);
    // 2099-01-11 is Sunday; local Monday starts one hour later.
    expect(
      manualScheduleConflicts([match("m")], "m", sunday, { ...policy, timezone }).conflicts.join(
        " ",
      ),
    ).toMatch(/hari|weekday/i);
    expect(
      manualScheduleConflicts([match("m")], "m", sunday + 3_600_000, { ...policy, timezone })
        .conflicts,
    ).toEqual([]);
  });
  it("names the match occupying parallel capacity and keeps clearing available", () => {
    const rows = [match("target"), match("occupied", { scheduledAt: at })];
    expect(manualScheduleConflicts(rows, "target", at).conflicts.join(" ")).toContain("occupied");
    expect(manualScheduleConflicts(rows, "target", null, policy).conflicts).toEqual([]);
  });
});

it("retains exact rest-buffer boundaries without false overlap", () => {
  const rows = [
    match("target", { participantAId: "same" }),
    match("other", { participantBId: "same", scheduledAt: at }),
  ];
  expect(manualScheduleConflicts(rows, "target", at - 3_600_000).conflicts.join(" ")).toMatch(
    /istirahat/,
  );
  expect(manualScheduleConflicts(rows, "target", at - 90 * 60_000).conflicts).toEqual([]);
});
it.each(["nextMatchKey", "loserNextMatchKey"] as const)("retains %s dependency order", (edge) => {
  const rows = [match("feeder", { [edge]: "target", scheduledAt: at }), match("target")];
  expect(manualScheduleConflicts(rows, "target", at + 3_600_000).conflicts.join(" ")).toContain(
    "feeder",
  );
  expect(manualScheduleConflicts(rows, "target", at + 90 * 60_000).conflicts).toEqual([]);
});
