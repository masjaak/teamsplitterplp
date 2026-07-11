// Phase 7 — Roster lock state badge.
//
// Compact pill that shows the current lock state for a room +
// (optionally) bracket. Tap reveals a tooltip / modal with reasoning
// and what's allowed/blocked. Used on /admin (per selected room) and
// /admin/bracket/$roomCode (header).

import { useState } from "react";
import { CheckCircle2, Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import {
  deriveRosterLockState,
  rosterLockTone,
  type RosterLockState,
} from "@/lib/roster-lock-state";

type Props = {
  roomStatus: string;
  bracketStatus?: string | null;
  /** When true, render a compact pill only (no tap-to-expand details). */
  compact?: boolean;
};

const TONE_STYLES = {
  open: {
    bg: "bg-emerald-500/15",
    text: "text-emerald-700",
    border: "border-emerald-500/30",
    label: "Roster Open",
    Icon: CheckCircle2,
  },
  neutral: {
    bg: "bg-[var(--ink)]/8",
    text: "text-[var(--ink)]",
    border: "border-[var(--line)]",
    label: "Roster Locked",
    Icon: Lock,
  },
  warn: {
    bg: "bg-amber-500/15",
    text: "text-amber-700",
    border: "border-amber-500/30",
    label: "Roster Active",
    Icon: ShieldAlert,
  },
  frozen: {
    bg: "bg-red-500/10",
    text: "text-red-700",
    border: "border-red-500/30",
    label: "Roster Sealed",
    Icon: ShieldCheck,
  },
} as const;

export function RosterLockBadge({
  roomStatus,
  bracketStatus,
  compact,
}: Props) {
  const state = deriveRosterLockState({ roomStatus, bracketStatus });
  const tone = rosterLockTone(state);
  const style = TONE_STYLES[tone];
  const Icon = style.Icon;
  const [open, setOpen] = useState(false);

  if (compact) {
    return (
      <span
        className={
          "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase " +
          style.bg +
          " " +
          style.text +
          " " +
          style.border
        }
        title={state.reason}
      >
        <Icon className="h-3 w-3" aria-hidden />
        {style.label}
      </span>
    );
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={
          "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold tracking-wider uppercase transition-colors " +
          style.bg +
          " " +
          style.text +
          " " +
          style.border +
          " hover:brightness-105"
        }
      >
        <Icon className="h-3.5 w-3.5" aria-hidden />
        {style.label}
      </button>
      {open && (
        <div
          className={
            "absolute left-0 top-full z-30 mt-2 w-72 rounded-xl border bg-[var(--surface)] p-3 shadow-lg " +
            style.border
          }
        >
          <p className="text-xs font-semibold text-[var(--ink)]">
            {style.label.replace("Roster ", "")}
          </p>
          <p className="mt-1 text-xs text-[var(--ink-secondary)]">
            {state.reason}
          </p>
          <ul className="mt-3 space-y-1 text-[11px]">
            <Capability
              ok={state.canRegister}
              label="Member daftar via form publik"
            />
            <Capability
              ok={state.canSplit}
              label="Admin split / acak ulang team"
            />
            <Capability ok={state.canReset} label="Admin reset team" />
            <Capability
              ok={state.canEdit}
              label="Admin edit metadata player"
            />
            <Capability
              ok={state.canSubstitute}
              label="Admin Ganti Pemain (substitute)"
            />
          </ul>
        </div>
      )}
    </div>
  );
}

function Capability({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2">
      <span
        className={
          "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold " +
          (ok
            ? "bg-emerald-500/20 text-emerald-700"
            : "bg-red-500/15 text-red-700")
        }
      >
        {ok ? "✓" : "✕"}
      </span>
      <span
        className={
          ok ? "text-[var(--ink-secondary)]" : "text-[var(--ink-muted)] line-through"
        }
      >
        {label}
      </span>
    </li>
  );
}

// Re-export for convenience.
export { deriveRosterLockState };
export type { RosterLockState };
