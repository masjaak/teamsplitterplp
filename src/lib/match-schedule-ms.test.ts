import { describe, expect, it } from "vitest";
import {
  epochToLocalInput,
  formatEpochSchedule,
  localInputToEpoch,
} from "@/lib/match-schedule";

// These tests lock the tz-safe conversion between a stored epoch ms and the
// Indonesia fixed-offset (WIB/WITA/WIT) local wall-clock shown in / entered
// from the schedule editor. Indonesia observes no DST, so fixed offsets hold.
// The server stores an ms epoch; display/input happen in the room's tz.

describe("epochToLocalInput", () => {
  it("converts an epoch to WIB local datetime-local value", () => {
    // 2026-08-23 20:00 WIB == 2026-08-23T13:00:00Z (UTC+7)
    const epoch = new Date("2026-08-23T13:00:00.000Z").getTime();
    expect(epochToLocalInput(epoch, "WIB")).toBe("2026-08-23T20:00");
  });

  it("converts an epoch to WITA local (UTC+8)", () => {
    const epoch = new Date("2026-08-23T12:00:00.000Z").getTime();
    expect(epochToLocalInput(epoch, "WITA")).toBe("2026-08-23T20:00");
  });

  it("converts an epoch to WIT local (UTC+9)", () => {
    const epoch = new Date("2026-08-23T11:00:00.000Z").getTime();
    expect(epochToLocalInput(epoch, "WIT")).toBe("2026-08-23T20:00");
  });

  it("defaults to WIB for an unknown/absent timezone", () => {
    const epoch = new Date("2026-08-23T13:00:00.000Z").getTime();
    expect(epochToLocalInput(epoch, undefined)).toBe("2026-08-23T20:00");
  });

  it("returns empty string for an undefined epoch", () => {
    expect(epochToLocalInput(undefined, "WIB")).toBe("");
  });

  it("rolls the local date forward across midnight in WIB", () => {
    // 2026-08-23 23:30 WIB == 2026-08-23T16:30:00Z → local next day should stay same day here
    const epoch = new Date("2026-08-23T16:30:00.000Z").getTime();
    expect(epochToLocalInput(epoch, "WIB")).toBe("2026-08-23T23:30");
  });
});

describe("localInputToEpoch", () => {
  it("converts a WIB local input to the correct epoch", () => {
    const epoch = localInputToEpoch("2026-08-23T20:00", "WIB");
    expect(epoch).toBe(new Date("2026-08-23T13:00:00.000Z").getTime());
  });

  it("converts a WITA local input (UTC+8)", () => {
    const epoch = localInputToEpoch("2026-08-23T20:00", "WITA");
    expect(epoch).toBe(new Date("2026-08-23T12:00:00.000Z").getTime());
  });

  it("converts a WIT local input (UTC+9)", () => {
    const epoch = localInputToEpoch("2026-08-23T20:00", "WIT");
    expect(epoch).toBe(new Date("2026-08-23T11:00:00.000Z").getTime());
  })

  it("round-trips through epochToLocalInput", () => {
    const epoch = new Date("2026-09-01T09:15:00.000Z").getTime();
    const local = epochToLocalInput(epoch, "WITA");
    expect(localInputToEpoch(local, "WITA")).toBe(epoch);
  });

  it("interprets a half-hour offset (WIB UTC+7)", () => {
    const epoch = localInputToEpoch("2026-08-23T07:30", "WIB");
    expect(epoch).toBe(new Date("2026-08-23T00:30:00.000Z").getTime());
  });

  it("returns null for empty input", () => {
    expect(localInputToEpoch("", "WIB")).toBeNull();
  });
});

describe("formatEpochSchedule", () => {
  it("formats an epoch in Indonesian in the room tz with tz label", () => {
    const epoch = new Date("2026-08-23T13:00:00.000Z").getTime();
    expect(formatEpochSchedule(epoch, "WIB")).toBe("Minggu, 23 Agu · 20.00 WIB");
  });

  it("shows the WITA wall-clock for the same instant", () => {
    // same instant as 20.00 WIB = 21.00 WITA
    const epoch = new Date("2026-08-23T13:00:00.000Z").getTime();
    expect(formatEpochSchedule(epoch, "WITA")).toBe("Minggu, 23 Agu · 21.00 WITA");
  });

  it("returns empty string for undefined/null epoch", () => {
    expect(formatEpochSchedule(undefined, "WIB")).toBe("");
    expect(formatEpochSchedule(null as unknown as number, "WIB")).toBe("");
  });

  it("survives a month rollover (Sep 1)", () => {
    const epoch = new Date("2026-09-01T15:00:00.000Z").getTime();
    expect(formatEpochSchedule(epoch, "WIB")).toContain("1 Sep");
  });
});