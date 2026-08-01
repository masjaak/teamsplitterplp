import { describe, expect, it } from "vitest";
import {
  effectiveTeamJoinEnabled,
  joinModeStatusLabel,
  parseTodayTime,
  computeRoomState,
  type Room,
} from "./rooms";

// ---------------------------------------------------------------------------
// State machine documentation (test fixtures fulfill agent_rule.txt's
// "Required state transitions are documented in code or test fixtures")
//
// Room manual status (DB):       "Open" | "Closed" | "Archived"
// Effective state (computed):    "Open" | "Closed"
//
// Auto-close priority (most specific first):
//   1. status === "Archived"        -> Closed, reason "archived"
//   2. now >= matchTime              -> Closed, reason "match_started"
//   3. now >= registrationDeadline   -> Closed, reason "deadline_passed"
//   4. validPlayerCount >= maxPlayers -> Closed, reason "quota_full"
//   5. status === "Closed"           -> Closed, reason "manual_closed"
//   6. else                          -> Open,   reason "open"
// ---------------------------------------------------------------------------

function makeRoom(over: Partial<Room> = {}): Room {
  return {
    id: "r",
    roomCode: "abcdef",
    title: "Test",
    status: "Open",
    matchTime: "21.00",
    registrationDeadline: "20.50",
    maxPlayers: 50,
    closedMessage: "default closed",
    createdAt: 0,
    updatedAt: 0,
    ...over,
  };
}

const NOW = new Date("2026-05-22T13:30:00+07:00"); // 13:30 WIB — well before any timestamps

describe("parseTodayTime", () => {
  it("parses dotted format like '20.50'", () => {
    const d = parseTodayTime("20.50", NOW);
    expect(d?.getHours()).toBe(20);
    expect(d?.getMinutes()).toBe(50);
  });

  it("parses colon format like '21:00'", () => {
    const d = parseTodayTime("21:00", NOW);
    expect(d?.getHours()).toBe(21);
    expect(d?.getMinutes()).toBe(0);
  });

  it("ignores trailing label like 'WIB'", () => {
    expect(parseTodayTime("21.00 WIB", NOW)?.getHours()).toBe(21);
  });

  it("returns null for nonsense input (does not throw / lock users out)", () => {
    expect(parseTodayTime("", NOW)).toBeNull();
    expect(parseTodayTime("not a time", NOW)).toBeNull();
    expect(parseTodayTime("25.00", NOW)).toBeNull();
    expect(parseTodayTime("12.99", NOW)).toBeNull();
    expect(parseTodayTime(null, NOW)).toBeNull();
    expect(parseTodayTime(undefined, NOW)).toBeNull();
  });
});

describe("computeRoomState — happy path", () => {
  it("Open status with capacity, before deadline → effectiveStatus Open", () => {
    const r = makeRoom();
    const s = computeRoomState(r, 0, NOW);
    expect(s.effectiveStatus).toBe("Open");
    expect(s.reason).toBe("open");
    expect(s.message).toBe("");
  });
});

describe("computeRoomState — invalid-path / auto-close transitions", () => {
  it("rejects when status is Archived (rule #1)", () => {
    const r = makeRoom({ status: "Archived" });
    const s = computeRoomState(r, 0, NOW);
    expect(s.effectiveStatus).toBe("Closed");
    expect(s.reason).toBe("archived");
  });

  it("Archived takes precedence over manual_closed even with no other condition", () => {
    // If both Archived and Closed could apply, Archived wins (it's the
    // most-final terminal state).
    const r = makeRoom({ status: "Archived" });
    const s = computeRoomState(r, 0, NOW);
    expect(s.reason).toBe("archived");
  });

  it("match_started fires when now >= matchTime (rule #2)", () => {
    const past = new Date("2026-05-22T21:30:00+07:00"); // past matchTime 21.00
    const r = makeRoom();
    const s = computeRoomState(r, 0, past);
    expect(s.reason).toBe("match_started");
    expect(s.message).toMatch(/sudah dimulai/);
  });

  it("deadline_passed fires after deadline but before matchTime (rule #3)", () => {
    const between = new Date("2026-05-22T20:55:00+07:00"); // after 20.50, before 21.00
    const r = makeRoom();
    const s = computeRoomState(r, 0, between);
    expect(s.reason).toBe("deadline_passed");
  });

  it("quota_full fires when validCount >= maxPlayers (rule #4)", () => {
    const r = makeRoom({ maxPlayers: 10 });
    const s = computeRoomState(r, 10, NOW);
    expect(s.reason).toBe("quota_full");
  });

  it("manual_closed fires when nothing more specific applies (rule #5)", () => {
    const r = makeRoom({ status: "Closed", closedMessage: "Custom closed copy." });
    const s = computeRoomState(r, 0, NOW);
    expect(s.reason).toBe("manual_closed");
    expect(s.message).toBe("Custom closed copy.");
  });

  it("manual_closed falls back to default copy when closedMessage is blank", () => {
    const r = makeRoom({ status: "Closed", closedMessage: "" });
    const s = computeRoomState(r, 0, NOW);
    expect(s.reason).toBe("manual_closed");
    expect(s.message).toMatch(/Form mabar sudah ditutup/);
  });
});

describe("computeRoomState — priority ordering between conditions", () => {
  // When multiple close conditions apply at once, the more specific one
  // wins. This documents the contract from agent_rule.txt's state-machine
  // requirement: "Cover both happy-path and invalid-path transitions in
  // tests."
  it("match_started beats deadline_passed", () => {
    const r = makeRoom();
    const s = computeRoomState(r, 0, new Date("2026-05-22T21:30:00+07:00"));
    expect(s.reason).toBe("match_started");
  });

  it("deadline_passed beats quota_full when both true", () => {
    const r = makeRoom({ maxPlayers: 1 });
    const s = computeRoomState(r, 5, new Date("2026-05-22T20:55:00+07:00"));
    expect(s.reason).toBe("deadline_passed");
  });

  it("quota_full beats manual_closed when both true", () => {
    const r = makeRoom({ maxPlayers: 1, status: "Closed" });
    const s = computeRoomState(r, 5, NOW);
    expect(s.reason).toBe("quota_full");
  });

  it("manual_closed is the lowest-priority Closed reason", () => {
    const r = makeRoom({ status: "Closed", maxPlayers: 50 });
    const s = computeRoomState(r, 0, NOW);
    expect(s.reason).toBe("manual_closed");
  });
});

// ---------------------------------------------------------------------------
// Per-room team-join policy (mirror of convex/roomJoinPolicy.ts).
//
// State: each room owns a `teamJoinEnabled` boolean. Missing (legacy)
// rooms default to ON. The UI prefers the server-resolved effective
// value (`teamJoinEnabledEffective`) so the legacy default lives in ONE
// place server-side; these helpers are the defensive fallback.
// ---------------------------------------------------------------------------

describe("effectiveTeamJoinEnabled", () => {
  it("prefers the server-resolved effective value when present", () => {
    expect(effectiveTeamJoinEnabled({ teamJoinEnabledEffective: false })).toBe(false);
    expect(effectiveTeamJoinEnabled({ teamJoinEnabledEffective: true })).toBe(true);
  });

  it("falls back to the stored value when no effective value is present", () => {
    expect(effectiveTeamJoinEnabled({ teamJoinEnabled: false })).toBe(false);
    expect(effectiveTeamJoinEnabled({ teamJoinEnabled: true })).toBe(true);
  });

  it("defaults legacy rooms (no field at all) to ON", () => {
    expect(effectiveTeamJoinEnabled({})).toBe(true);
  });
});

describe("joinModeStatusLabel", () => {
  it("labels team-enabled rooms Solo + Team", () => {
    expect(joinModeStatusLabel({ teamJoinEnabledEffective: true })).toBe("Solo + Team");
    expect(joinModeStatusLabel({})).toBe("Solo + Team");
  });

  it("labels team-disabled rooms Solo Only", () => {
    expect(joinModeStatusLabel({ teamJoinEnabledEffective: false })).toBe("Solo Only");
    expect(joinModeStatusLabel({ teamJoinEnabled: false })).toBe("Solo Only");
  });
});
