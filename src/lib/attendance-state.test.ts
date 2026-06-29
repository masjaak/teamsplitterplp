import { describe, it, expect } from "vitest";
import {
  deriveAttendanceState,
  deriveCheckInStatus,
  LATE_CHECK_IN_GRACE_MS,
} from "./attendance-state";

const NOW = Date.UTC(2026, 5, 11, 19, 0, 0); // 19:00
const MATCH_AT = Date.UTC(2026, 5, 11, 20, 0, 0); // 20:00

describe("deriveAttendanceState", () => {
  describe("not_eligible", () => {
    it("returns not_eligible when no RSVP", () => {
      const s = deriveAttendanceState({
        rsvp: null,
        attendance: null,
        matchAtMs: MATCH_AT,
        nowMs: NOW,
      });
      expect(s.kind).toBe("not_eligible");
      expect(s.canSelfCheckIn).toBe(false);
    });

    it("returns not_eligible when RSVP=no", () => {
      const s = deriveAttendanceState({
        rsvp: "no",
        attendance: null,
        matchAtMs: MATCH_AT,
        nowMs: NOW,
      });
      expect(s.kind).toBe("not_eligible");
      expect(s.reason).toContain("RSVP engga");
    });
  });

  describe("expected (pre-match)", () => {
    it("RSVP=yes + before match → expected", () => {
      const s = deriveAttendanceState({
        rsvp: "yes",
        attendance: null,
        matchAtMs: MATCH_AT,
        nowMs: NOW,
      });
      expect(s.kind).toBe("expected");
      expect(s.canSelfCheckIn).toBe(true);
    });

    it("RSVP=maybe + before match → still expected", () => {
      const s = deriveAttendanceState({
        rsvp: "maybe",
        attendance: null,
        matchAtMs: MATCH_AT,
        nowMs: NOW,
      });
      expect(s.kind).toBe("expected");
      expect(s.canSelfCheckIn).toBe(true);
    });

    it("RSVP=yes + matchAt unknown → expected (defensive)", () => {
      const s = deriveAttendanceState({
        rsvp: "yes",
        attendance: null,
        matchAtMs: null,
        nowMs: NOW,
      });
      expect(s.kind).toBe("expected");
    });
  });

  describe("missing (post-match, no check-in)", () => {
    it("RSVP=yes + match started → missing within grace", () => {
      const s = deriveAttendanceState({
        rsvp: "yes",
        attendance: null,
        matchAtMs: MATCH_AT,
        nowMs: MATCH_AT + 5 * 60 * 1000, // 5 min after start
      });
      expect(s.kind).toBe("missing");
      expect(s.canSelfCheckIn).toBe(true);
      expect(s.reason).toContain("Tap Hadir");
    });

    it("post-grace still missing but reason changes", () => {
      const s = deriveAttendanceState({
        rsvp: "yes",
        attendance: null,
        matchAtMs: MATCH_AT,
        nowMs: MATCH_AT + LATE_CHECK_IN_GRACE_MS + 60_000,
      });
      expect(s.kind).toBe("missing");
      expect(s.reason).toContain("Konfirmasi ke admin");
    });
  });

  describe("present / late (recorded)", () => {
    it("recorded present → present (overrides RSVP/timing)", () => {
      const s = deriveAttendanceState({
        rsvp: "yes",
        attendance: {
          status: "present",
          checkInAt: MATCH_AT - 10 * 60 * 1000,
        },
        matchAtMs: MATCH_AT,
        nowMs: MATCH_AT + 60 * 60 * 1000,
      });
      expect(s.kind).toBe("present");
      expect(s.canSelfCheckIn).toBe(false);
      if (s.kind === "present") {
        expect(s.at).toBe(MATCH_AT - 10 * 60 * 1000);
      }
    });

    it("recorded late → late", () => {
      const s = deriveAttendanceState({
        rsvp: "yes",
        attendance: { status: "late", checkInAt: MATCH_AT + 15 * 60 * 1000 },
        matchAtMs: MATCH_AT,
        nowMs: MATCH_AT + 60 * 60 * 1000,
      });
      expect(s.kind).toBe("late");
    });
  });

  describe("admin-marked outcomes win", () => {
    it("admin absent overrides RSVP=yes pre-match", () => {
      const s = deriveAttendanceState({
        rsvp: "yes",
        attendance: { status: "absent" },
        matchAtMs: MATCH_AT,
        nowMs: NOW,
      });
      expect(s.kind).toBe("absent");
      expect(s.canSelfCheckIn).toBe(false);
    });

    it("admin no_show overrides missing", () => {
      const s = deriveAttendanceState({
        rsvp: "yes",
        attendance: { status: "no_show" },
        matchAtMs: MATCH_AT,
        nowMs: MATCH_AT + 2 * 60 * 60 * 1000,
      });
      expect(s.kind).toBe("no_show");
    });
  });
});

describe("deriveCheckInStatus", () => {
  it("returns present when check-in is on/before match start", () => {
    expect(deriveCheckInStatus(MATCH_AT, MATCH_AT - 1)).toBe("present");
    expect(deriveCheckInStatus(MATCH_AT, MATCH_AT)).toBe("present");
  });

  it("returns late when check-in is after match start", () => {
    expect(deriveCheckInStatus(MATCH_AT, MATCH_AT + 1)).toBe("late");
    expect(deriveCheckInStatus(MATCH_AT, MATCH_AT + 60 * 60 * 1000)).toBe(
      "late",
    );
  });

  it("returns present when matchAt unknown (defensive)", () => {
    expect(deriveCheckInStatus(null, NOW)).toBe("present");
  });
});
