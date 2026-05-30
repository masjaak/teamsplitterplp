import { describe, expect, it } from "vitest";
import {
  TZ_OFFSET,
  TZ_OFFSET_MINUTES,
  tzOffsetForLabel,
  nextDefaultSchedule,
  formatRoomSchedule,
  getRoomEffectiveStatus,
  type RoomLike,
  type TzLabel,
} from "./roomTime";

// ---------------------------------------------------------------------------
// State machine fixture (per agent_rule.txt). Priority order:
//
//   1. archived         (room.status === "Archived")
//   2. finished         (room.status === "Finished")
//   3. manual_closed    (room.status === "Closed")
//   4. quota_full       (validPlayerCount >= maxPlayers)
//   5. match_started    (now >= matchAt)
//   6. deadline_passed  (now >= registrationDeadlineAt)
//   7. open             (else)
//
// Falls back to old text fields (matchTime / registrationDeadline) only
// when the matchAt / registrationDeadlineAt fields are missing.
// ---------------------------------------------------------------------------

describe("tzOffsetForLabel", () => {
  it("maps each Indonesia tz label to its offset", () => {
    expect(tzOffsetForLabel("WIB")).toBe("+07:00");
    expect(tzOffsetForLabel("WITA")).toBe("+08:00");
    expect(tzOffsetForLabel("WIT")).toBe("+09:00");
  });

  it("falls back to WIB on unknown label", () => {
    expect(tzOffsetForLabel("UTC" as TzLabel)).toBe("+07:00");
    expect(tzOffsetForLabel(undefined)).toBe("+07:00");
  });

  it("exposes a numeric-minutes lookup matching the offsets", () => {
    expect(TZ_OFFSET_MINUTES.WIB).toBe(7 * 60);
    expect(TZ_OFFSET_MINUTES.WITA).toBe(8 * 60);
    expect(TZ_OFFSET_MINUTES.WIT).toBe(9 * 60);
    expect(TZ_OFFSET).toEqual({
      WIB: "+07:00",
      WITA: "+08:00",
      WIT: "+09:00",
    });
  });
});

describe("nextDefaultSchedule — smart defaults that never fire instantly", () => {
  it("at 19:00 WIB returns today's 20:50/21:00", () => {
    const now = new Date("2026-05-22T19:00:00+07:00");
    const out = nextDefaultSchedule(now, "WIB");
    expect(out.registrationDeadlineAt).toBe("2026-05-22T20:50:00+07:00");
    expect(out.matchAt).toBe("2026-05-22T21:00:00+07:00");
  });

  it("at 20:50 WIB exactly (deadline boundary) → tomorrow", () => {
    // The brief: "if current time is already after today 20:50". Treating
    // == as "already past" is the safer choice (avoids submitting a room
    // that closes the same instant it's created).
    const now = new Date("2026-05-22T20:50:00+07:00");
    const out = nextDefaultSchedule(now, "WIB");
    expect(out.registrationDeadlineAt).toBe("2026-05-23T20:50:00+07:00");
    expect(out.matchAt).toBe("2026-05-23T21:00:00+07:00");
  });

  it("at 23:51 WIB returns TOMORROW's 20:50/21:00 (the bug case)", () => {
    const now = new Date("2026-05-22T23:51:00+07:00");
    const out = nextDefaultSchedule(now, "WIB");
    expect(out.registrationDeadlineAt).toBe("2026-05-23T20:50:00+07:00");
    expect(out.matchAt).toBe("2026-05-23T21:00:00+07:00");
  });

  it("respects the room's selected timezone (WITA)", () => {
    // 19:00 WITA = 18:00 WIB = 11:00 UTC. We want the schedule expressed
    // with the WITA offset.
    const now = new Date("2026-05-22T19:00:00+08:00");
    const out = nextDefaultSchedule(now, "WITA");
    expect(out.registrationDeadlineAt).toBe("2026-05-22T20:50:00+08:00");
    expect(out.matchAt).toBe("2026-05-22T21:00:00+08:00");
  });

  it("rolls over correctly at month/year boundaries", () => {
    // 23:51 on Dec 31 → next default is Jan 1 of next year.
    const now = new Date("2026-12-31T23:51:00+07:00");
    const out = nextDefaultSchedule(now, "WIB");
    expect(out.registrationDeadlineAt).toBe("2027-01-01T20:50:00+07:00");
    expect(out.matchAt).toBe("2027-01-01T21:00:00+07:00");
  });
});

describe("formatRoomSchedule — Indonesian display string", () => {
  it("formats a WIB datetime correctly", () => {
    const out = formatRoomSchedule("2026-05-23T00:30:00+07:00", "WIB");
    expect(out).toBe("23 Mei 2026, 00.30 WIB");
  });

  it("formats a WITA datetime", () => {
    const out = formatRoomSchedule("2026-12-31T21:00:00+08:00", "WITA");
    expect(out).toBe("31 Desember 2026, 21.00 WITA");
  });

  it("formats midnight correctly", () => {
    const out = formatRoomSchedule("2026-05-23T00:00:00+07:00", "WIB");
    expect(out).toBe("23 Mei 2026, 00.00 WIB");
  });

  it("returns empty string on bad input rather than throwing", () => {
    expect(formatRoomSchedule("", "WIB")).toBe("");
    expect(formatRoomSchedule("not a date", "WIB")).toBe("");
  });
});

// ---------------------------------------------------------------------------
// getRoomEffectiveStatus — full priority matrix
// ---------------------------------------------------------------------------

const NOW = new Date("2026-05-22T15:00:00+07:00");

function makeRoom(over: Partial<RoomLike> = {}): RoomLike {
  return {
    status: "Open",
    maxPlayers: 50,
    closedMessage: "default closed",
    matchAt: "2026-05-22T21:00:00+07:00",
    registrationDeadlineAt: "2026-05-22T20:50:00+07:00",
    timezoneLabel: "WIB",
    ...over,
  };
}

describe("getRoomEffectiveStatus — happy path", () => {
  it("returns Open when nothing fires", () => {
    const s = getRoomEffectiveStatus(makeRoom(), 0, NOW);
    expect(s.effectiveStatus).toBe("Open");
    expect(s.reason).toBe("open");
  });
});

describe("getRoomEffectiveStatus — invalid / auto-close transitions", () => {
  it("rule #1: Archived wins over everything", () => {
    const r = makeRoom({
      status: "Archived",
      // even if everything else also fires:
      maxPlayers: 1,
      matchAt: "2020-01-01T00:00:00+07:00",
      registrationDeadlineAt: "2020-01-01T00:00:00+07:00",
    });
    const s = getRoomEffectiveStatus(r, 99, NOW);
    expect(s.reason).toBe("archived");
  });

  it("rule #2: finished beats everything except archived", () => {
    const r = makeRoom({
      status: "Finished",
      maxPlayers: 1,
      matchAt: "2020-01-01T00:00:00+07:00",
      registrationDeadlineAt: "2020-01-01T00:00:00+07:00",
    });
    const s = getRoomEffectiveStatus(r, 99, NOW);
    expect(s.reason).toBe("finished");
  });

  it("rule #2b: archived still beats finished", () => {
    const r = makeRoom({
      status: "Archived",
      matchAt: "2020-01-01T00:00:00+07:00",
      registrationDeadlineAt: "2020-01-01T00:00:00+07:00",
    });
    const s = getRoomEffectiveStatus(r, 99, NOW);
    expect(s.reason).toBe("archived");
  });

  it("rule #3: manual_closed beats quota / match / deadline", () => {
    const r = makeRoom({
      status: "Closed",
      maxPlayers: 1,
      matchAt: "2020-01-01T00:00:00+07:00",
      registrationDeadlineAt: "2020-01-01T00:00:00+07:00",
    });
    const s = getRoomEffectiveStatus(r, 99, NOW);
    expect(s.reason).toBe("manual_closed");
  });

  it("rule #4: quota_full beats match_started + deadline_passed", () => {
    const r = makeRoom({
      maxPlayers: 1,
      matchAt: "2020-01-01T00:00:00+07:00",
      registrationDeadlineAt: "2020-01-01T00:00:00+07:00",
    });
    const s = getRoomEffectiveStatus(r, 5, NOW);
    expect(s.reason).toBe("quota_full");
  });

  it("rule #5: match_started fires when matchAt has passed", () => {
    const r = makeRoom({
      matchAt: "2026-05-22T14:00:00+07:00", // 1h ago
      registrationDeadlineAt: "2026-05-22T20:50:00+07:00",
    });
    const s = getRoomEffectiveStatus(r, 0, NOW);
    expect(s.reason).toBe("match_started");
  });

  it("rule #6: deadline_passed when only deadline has passed", () => {
    const r = makeRoom({
      matchAt: "2026-05-22T22:00:00+07:00",
      registrationDeadlineAt: "2026-05-22T14:00:00+07:00", // 1h ago
    });
    const s = getRoomEffectiveStatus(r, 0, NOW);
    expect(s.reason).toBe("deadline_passed");
  });

  it("regression: 23:51 today, deadline 00:20 tomorrow → still Open", () => {
    const now = new Date("2026-05-22T23:51:00+07:00");
    const r = makeRoom({
      registrationDeadlineAt: "2026-05-23T00:20:00+07:00",
      matchAt: "2026-05-23T00:30:00+07:00",
    });
    expect(getRoomEffectiveStatus(r, 0, now).effectiveStatus).toBe("Open");
  });
});

describe("getRoomEffectiveStatus — fallback to old time-only fields", () => {
  it("uses matchTime / registrationDeadline when matchAt is missing", () => {
    // No matchAt provided. Falls back to "21.00" / "20.50" parsed as
    // today's local time. At NOW = 15:00, deadline 20:50 has not passed.
    const r = makeRoom({
      matchAt: undefined,
      registrationDeadlineAt: undefined,
      matchTime: "21.00",
      registrationDeadline: "20.50",
    });
    const s = getRoomEffectiveStatus(r, 0, NOW);
    expect(s.effectiveStatus).toBe("Open");
  });
});
