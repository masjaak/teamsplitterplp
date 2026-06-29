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
import { CheckCircle2, Clock, ShieldAlert, UserCheck, UserX } from "lucide-react";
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

  if (state.kind === "expected" || state.kind === "missing") {
    const isMissing = state.kind === "missing";
    return (
      <section
        className={
          "soft-card p-4 " +
          (isMissing
            ? "border-amber-500/40 bg-gradient-to-br from-amber-50 to-orange-50"
            : "border-emerald-500/40 bg-gradient-to-br from-emerald-50 to-teal-50")
        }
      >
        <div className="flex items-start gap-3">
          <div
            className={
              "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl " +
              (isMissing
                ? "bg-amber-500/20 text-amber-700"
                : "bg-emerald-500/20 text-emerald-700")
            }
          >
            {isMissing ? (
              <Clock className="h-5 w-5" aria-hidden />
            ) : (
              <UserCheck className="h-5 w-5" aria-hidden />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-[var(--ink)]">
              {isMissing ? "Match udah mulai" : "Lu di-roster expected"}
            </p>
            <p className="mt-1 text-xs text-[var(--ink-secondary)]">
              {state.reason}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleCheckIn}
          disabled={busy}
          className="soft-button-primary mt-3 inline-flex w-full items-center justify-center gap-2 disabled:opacity-50"
        >
          <CheckCircle2 className="h-4 w-4" />
          {busy ? "Lagi proses…" : "Hadir di TKP"}
        </button>
      </section>
    );
  }

  if (state.kind === "present" || state.kind === "late") {
    const dt = new Date(state.at);
    return (
      <section className="soft-card border-emerald-500/30 bg-emerald-50/50 p-4">
        <div className="flex items-center gap-3">
          <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-700">
            <CheckCircle2 className="h-5 w-5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-emerald-700">
              {state.kind === "late" ? "Hadir (terlambat)" : "Hadir"}
            </p>
            <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
              Check-in{" "}
              {dt.toLocaleString("id-ID", {
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
          </div>
        </div>
      </section>
    );
  }

  if (state.kind === "absent") {
    return (
      <section className="soft-card border-[var(--line)] bg-[var(--surface-frame)] p-4">
        <div className="flex items-center gap-3">
          <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--ink)]/8 text-[var(--ink-muted)]">
            <ShieldAlert className="h-5 w-5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-[var(--ink)]">
              Absent (excused)
            </p>
            <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
              {state.reason}
            </p>
          </div>
        </div>
      </section>
    );
  }

  // no_show
  return (
    <section className="soft-card border-red-500/30 bg-red-50/50 p-4">
      <div className="flex items-center gap-3">
        <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-500/15 text-red-700">
          <UserX className="h-5 w-5" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-red-700">Tidak hadir</p>
          <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
            {state.reason}
          </p>
        </div>
      </div>
    </section>
  );
}
