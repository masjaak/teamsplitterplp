// Phase 8 — Admin attendance roster.
//
// Renders on /admin/bracket/$roomCode. Lists all attendance rows with
// member nickname/role/rank + status + check-in time + admin actions
// (Mark Present, Mark Late, Mark Absent, Mark No-show, Clear).

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ShieldAlert,
  UserCheck,
  UserX,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { extractErrorMessage } from "@/lib/errors";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import { getAdminToken } from "@/lib/admin-auth";

type Status = "present" | "late" | "absent" | "no_show";

type Row = {
  _id: string;
  clerkUserId: string;
  status: Status;
  checkInAt: number | null;
  checkInMethod: "self" | "admin" | "auto" | null;
  notes: string | null;
  updatedAt: number;
  ingameNickname: string;
  mainRole: string | null;
  currentRank: string | null;
};

type Summary = {
  present: number;
  late: number;
  absent: number;
  no_show: number;
  total: number;
};

const STATUS_META: Record<
  Status,
  { label: string; bg: string; text: string; Icon: typeof CheckCircle2 }
> = {
  present: {
    label: "Hadir",
    bg: "bg-emerald-500/15",
    text: "text-emerald-700",
    Icon: CheckCircle2,
  },
  late: {
    label: "Telat",
    bg: "bg-amber-500/15",
    text: "text-amber-700",
    Icon: Clock,
  },
  absent: {
    label: "Absen",
    bg: "bg-[var(--ink)]/8",
    text: "text-[var(--ink-muted)]",
    Icon: ShieldAlert,
  },
  no_show: {
    label: "No-show",
    bg: "bg-red-500/15",
    text: "text-red-700",
    Icon: UserX,
  },
};

export function AttendanceRosterAdmin({ roomId }: { roomId: string }) {
  const summary = useQuery(anyApi.attendance.summarizeAttendance, {
    roomId: roomId as never,
  }) as Summary | undefined;
  const list = useQuery(anyApi.attendance.getRoomAttendance, {
    roomId: roomId as never,
  }) as Row[] | undefined;

  const adminToken = getAdminToken();
  const markAttendance = useAdminMutation(
    anyApi.attendance.adminMarkAttendance,
  );
  const clearAttendance = useAdminMutation(anyApi.attendance.clearAttendance);

  const [expanded, setExpanded] = useState(false);

  if (!summary) return null;

  if (summary.total === 0) {
    return (
      <div className="soft-card p-4 text-sm text-[var(--ink-muted)]">
        <p className="font-semibold text-[var(--ink)]">Attendance</p>
        <p className="mt-1 text-xs">
          Belum ada check-in. Member yang udah RSVP yes bisa tap Hadir
          di /room/{roomId.slice(0, 6)}…
        </p>
      </div>
    );
  }

  const handleMark = async (
    clerkUserId: string,
    nickname: string,
    status: Status,
  ) => {
    try {
      await markAttendance({
        clerkUserId,
        roomId: roomId as never,
        status,
      });
      toast.success(`${nickname} di-mark ${STATUS_META[status].label}.`);
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal update attendance."));
    }
  };

  const handleClear = async (clerkUserId: string, nickname: string) => {
    if (!confirm(`Hapus attendance ${nickname}?`)) return;
    try {
      await clearAttendance({
        clerkUserId,
        roomId: roomId as never,
      });
      toast.success(`Attendance ${nickname} di-clear.`);
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal clear."));
    }
  };

  return (
    <section className="soft-card p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Attendance — {summary.total} tercatat
          </p>
          <div className="mt-2 flex flex-wrap gap-2 text-xs font-bold">
            <Pill kind="present" count={summary.present} />
            <Pill kind="late" count={summary.late} />
            <Pill kind="absent" count={summary.absent} />
            <Pill kind="no_show" count={summary.no_show} />
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="soft-button-secondary inline-flex items-center gap-1 !px-3 !py-1.5 text-xs"
        >
          {expanded ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" /> Tutup
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" /> Detail
            </>
          )}
        </button>
      </div>

      {expanded && list && (
        <ul className="mt-4 divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface-frame)]">
          {list.map((row) => {
            const meta = STATUS_META[row.status];
            const Icon = meta.Icon;
            return (
              <li key={row._id} className="p-3">
                <div className="flex items-start gap-3">
                  <span
                    className={
                      "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full " +
                      meta.bg +
                      " " +
                      meta.text
                    }
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-[var(--ink)]">
                      {row.ingameNickname}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                      {meta.label}
                      {row.checkInAt &&
                        ` · ${new Date(row.checkInAt).toLocaleTimeString(
                          "id-ID",
                          { hour: "2-digit", minute: "2-digit" },
                        )}`}
                      {row.checkInMethod &&
                        ` · ${row.checkInMethod === "self" ? "self check-in" : "admin marked"}`}
                      {row.mainRole && ` · ${row.mainRole}`}
                    </p>
                    {row.notes && (
                      <p className="mt-1 text-xs italic text-[var(--ink-secondary)]">
                        "{row.notes}"
                      </p>
                    )}
                  </div>
                </div>

                {/* Quick actions */}
                {adminToken && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {(["present", "late", "absent", "no_show"] as const).map(
                      (s) => {
                        if (s === row.status) return null;
                        const m = STATUS_META[s];
                        return (
                          <button
                            key={s}
                            type="button"
                            onClick={() =>
                              handleMark(row.clerkUserId, row.ingameNickname, s)
                            }
                            className={
                              "inline-flex items-center gap-1 rounded-full border border-[var(--line)] px-2 py-0.5 text-[10px] font-bold transition-colors hover:" +
                              m.bg
                            }
                          >
                            {m.label}
                          </button>
                        );
                      },
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        handleClear(row.clerkUserId, row.ingameNickname)
                      }
                      className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/5 px-2 py-0.5 text-[10px] font-bold text-red-700 hover:bg-red-500/10"
                    >
                      <X className="h-3 w-3" /> Clear
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Pill({ kind, count }: { kind: Status; count: number }) {
  const meta = STATUS_META[kind];
  const Icon = meta.Icon;
  return (
    <span
      className={
        "inline-flex items-center gap-1 rounded-full px-2 py-1 " +
        meta.bg +
        " " +
        meta.text
      }
    >
      <Icon className="h-3 w-3" /> {count} {meta.label.toLowerCase()}
    </span>
  );
}
