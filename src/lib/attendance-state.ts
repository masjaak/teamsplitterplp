// Phase 8 — Attendance state derivation.
//
// Pure helper that computes the effective attendance state for a
// member given their RSVP, recorded attendance row, current time,
// and the room's match start time.
//
// State machine (output):
//   - "not_eligible"  — no RSVP yet OR RSVP=no (member never said yes)
//   - "expected"      — RSVP=yes/maybe + match upcoming + no check-in yet
//   - "missing"       — RSVP=yes + match started + no check-in yet
//   - "present"       — checked-in before match start
//   - "late"          — checked-in after match start
//   - "absent"        — admin marked absent (excused)
//   - "no_show"       — admin marked no_show after match
//
// "missing" is the soft-fail state — match started but member hasn't
// tapped Hadir yet. UI shows "Tap to check-in" in red. After admin
// confirms they didn't show, it transitions to "no_show".

export type Rsvp = "yes" | "no" | "maybe" | null;

export type AttendanceRecord = {
  status: "present" | "late" | "no_show" | "absent";
  checkInAt?: number | null;
} | null;

export type AttendanceStateInput = {
  rsvp: Rsvp;
  attendance: AttendanceRecord;
  matchAtMs: number | null;
  nowMs: number;
};

export type AttendanceState =
  | { kind: "not_eligible"; canSelfCheckIn: false; reason: string }
  | { kind: "expected"; canSelfCheckIn: true; reason: string }
  | { kind: "missing"; canSelfCheckIn: true; reason: string }
  | { kind: "present"; canSelfCheckIn: false; reason: string; at: number }
  | { kind: "late"; canSelfCheckIn: false; reason: string; at: number }
  | { kind: "absent"; canSelfCheckIn: false; reason: string }
  | { kind: "no_show"; canSelfCheckIn: false; reason: string };

/**
 * Late grace window — member can still self-check-in up to 30 minutes
 * after match start before "missing" hardens to "no_show". Admin can
 * still mark them anytime.
 */
export const LATE_CHECK_IN_GRACE_MS = 30 * 60 * 1000;

/**
 * Pure derivation. No side effects, no Date.now read — caller passes
 * `nowMs` so tests are deterministic.
 *
 * Precedence (high → low): admin marking > recorded check-in >
 * RSVP-driven expected/missing > not_eligible.
 */
export function deriveAttendanceState(
  input: AttendanceStateInput,
): AttendanceState {
  const { rsvp, attendance, matchAtMs, nowMs } = input;

  // Admin-marked outcomes win — admin override always sticks.
  if (attendance) {
    if (attendance.status === "absent") {
      return {
        kind: "absent",
        canSelfCheckIn: false,
        reason: "Admin tandai absent (excused).",
      };
    }
    if (attendance.status === "no_show") {
      return {
        kind: "no_show",
        canSelfCheckIn: false,
        reason: "Tidak hadir tanpa konfirmasi.",
      };
    }
    if (attendance.status === "present") {
      return {
        kind: "present",
        canSelfCheckIn: false,
        reason: "Hadir.",
        at: attendance.checkInAt ?? 0,
      };
    }
    if (attendance.status === "late") {
      return {
        kind: "late",
        canSelfCheckIn: false,
        reason: "Hadir terlambat.",
        at: attendance.checkInAt ?? 0,
      };
    }
  }

  // No attendance row yet — derive from RSVP.
  if (rsvp === null || rsvp === "no") {
    return {
      kind: "not_eligible",
      canSelfCheckIn: false,
      reason:
        rsvp === "no"
          ? "Lu RSVP engga, jadi gak ada slot."
          : "Belum RSVP, gak masuk roster expected.",
    };
  }

  // RSVP=yes or maybe + no attendance row.
  // If match hasn't started yet → expected.
  if (matchAtMs === null || nowMs < matchAtMs) {
    return {
      kind: "expected",
      canSelfCheckIn: true,
      reason: "Sampe TKP nanti, tap 'Hadir' sebelum match mulai.",
    };
  }

  // Match has started but no check-in yet.
  // Within grace window → still allow self check-in (will be marked late).
  // Past grace → still allow but UI signals strongly.
  return {
    kind: "missing",
    canSelfCheckIn: true,
    reason:
      nowMs - matchAtMs <= LATE_CHECK_IN_GRACE_MS
        ? "Match udah mulai. Tap Hadir biar gak ke-mark no-show."
        : "Match udah jalan lama. Konfirmasi ke admin biar di-mark.",
  };
}

/**
 * When member self-check-ins, derive the resulting attendance status
 * given the timestamp + match start time. Pure — caller persists the
 * returned status to Convex.
 */
export function deriveCheckInStatus(
  matchAtMs: number | null,
  checkInAtMs: number,
): "present" | "late" {
  if (matchAtMs === null) return "present";
  return checkInAtMs <= matchAtMs ? "present" : "late";
}
