// Phase 8 — Attendance check-in card.
//
// Mounted on /room/$roomCode for signed-in members. Shows current
// attendance state derived from RSVP + recorded check-in + match
// timing. Renders a "Hadir" button when self-check-in is allowed.
//
// State machine maps to UI:
//   - not_eligible → hidden (don't push attendance UI on members who
//                            haven't RSVP'd yet)
//   - expected     → green prompt "Tap saat udah sampe TKP"
//   - missing      → red prompt "Match udah mulai, tap Hadir!"
//   - present/late → confirmation chip with timestamp
//   - absent       → admin-marked badge (member can't change)
//   - no_show      → admin-marked badge (member can't change)

import { useEffect, useState } from "react";
import { useUser } from "@clerk/tanstack-react-start";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { CheckCircle, Clock, ShieldWarning, UserCheck, UserMinus } from "@phosphor-icons/react/ssr";
import { toast } from "sonner";
import {
  deriveAttendanceState,
  type AttendanceRecord,
  type Rsvp,
} from "@/lib/attendance-state";
import { extractErrorMessage } from "@/lib/errors";

type Props = {
  roomId: string;
  /** ms-epoch of match start, or null if room has no scheduled time. */
  matchAtMs: number | null;
};

type RsvpResult = { response: Rsvp } | null;

export function AttendanceCheckInCard({ roomId, matchAtMs }: Props) {
  const { user, isLoaded } = useUser();

  const myRsvp = useQuery(
    anyApi.tournamentResponses.getMyResponse,
    isLoaded && user
      ? { clerkUserId: user.id, roomId: roomId as never }
      : "skip",
  ) as RsvpResult | undefined;

  const myAttendance = useQuery(
    anyApi.attendance.getMyAttendance,
    isLoaded && user
      ? { clerkUserId: user.id, roomId: roomId as never }
      : "skip",
  ) as AttendanceRecord | undefined;

  const selfCheckIn = useMutation(anyApi.attendance.selfCheckIn);

  // Tick every 30s so "expected" → "missing" transitions reflect
  // automatically without a refresh.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const [busy, setBusy] = useState(false);

  if (!isLoaded || !user) return null;
  // Loading — wait for both queries to resolve before rendering.
  if (myRsvp === undefined || myAttendance === undefined) return null;

  const state = deriveAttendanceState({
    rsvp: myRsvp?.response ?? null,
    attendance: myAttendance,
    matchAtMs,
    nowMs: now,
  });

  // Hidden when not eligible — don't clutter UI for members who
  // haven't engaged with this tournament yet.
  if (state.kind === "not_eligible") return null;

  const handleCheckIn = async () => {
    setBusy(true);
    try {
      const result = await selfCheckIn({
        clerkUserId: user.id,
        roomId: roomId as never,
      });
      toast.success(
        result.status === "late"
          ? "Hadir tercatat (terlambat)."
          : "Hadir tercatat. Mantap pak.",
      );
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal check-in."));
    } finally {
      setBusy(false);
    }
  };

  // -------------------------------------------------------------------------
  // Render variants
  // -------------------------------------------------------------------------

  // Pen feedback tones (kdmxX/YXS7Y/a6cRM) instead of the old tinted gradients.
  if (state.kind === "expected" || state.kind === "missing") {
    const isMissing = state.kind === "missing";
    return (
      <AttendanceFeedback
        tone={isMissing ? "warning" : "success"}
        Icon={isMissing ? Clock : UserCheck}
        title={isMissing ? "Match udah mulai" : "Lu di-roster expected"}
        body={state.reason}
      >
        <button type="button" onClick={handleCheckIn} disabled={busy} className="plp-m-btn">
          <CheckCircle size={20} aria-hidden />
          {busy ? "Lagi proses…" : "Hadir di TKP"}
        </button>
      </AttendanceFeedback>
    );
  }

  if (state.kind === "present" || state.kind === "late") {
    const dt = new Date(state.at);
    return (
      <AttendanceFeedback
        tone="success"
        Icon={CheckCircle}
        title={state.kind === "late" ? "Hadir (terlambat)" : "Hadir"}
        body={`Check-in ${dt.toLocaleString("id-ID", {
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        })}`}
      />
    );
  }

  if (state.kind === "absent") {
    return (
      <AttendanceFeedback tone="neutral" Icon={ShieldWarning} title="Absent (excused)" body={state.reason} />
    );
  }

  // no_show
  return <AttendanceFeedback tone="error" Icon={UserMinus} title="Tidak hadir" body={state.reason} />;
}

function AttendanceFeedback({
  tone,
  Icon,
  title,
  body,
  children,
}: {
  tone: "success" | "warning" | "neutral" | "error";
  Icon: typeof CheckCircle;
  title: string;
  body: string;
  children?: React.ReactNode;
}) {
  return (
    <section className={`plp-m-feedback plp-m-feedback--${tone} plp-m-attendance`}>
      <div className="plp-m-reg-head">
        <Icon size={24} aria-hidden />
        <div>
          <p className="plp-m-feedback-title">{title}</p>
          <p className="plp-m-body-secondary">{body}</p>
        </div>
      </div>
      {children}
    </section>
  );
}
