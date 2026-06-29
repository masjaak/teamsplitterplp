import { useMemo } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { getRoomHealthCheck, type HealthCheck, type HealthSeverity } from "@/lib/room-health-check";
import type { Player } from "@/lib/players";
import type { BracketMatchRow, BracketRow } from "@/lib/brackets";

type RoomHealthPanelProps = {
  room: { roomCode: string; maxPlayers: number; status?: string };
  players: Player[];
};

const EMPTY_MATCHES: BracketMatchRow[] = [];

// Compact admin-only panel that surfaces invariant violations the admin can fix
// before a mabar starts. The checks are pure derivation; this component only
// renders the result and subscribes to the room bracket state.
export function RoomHealthPanel({ room, players }: RoomHealthPanelProps) {
  const board = useQuery(
    anyApi.brackets.getBracketBoard,
    room.roomCode ? { roomCode: room.roomCode } : "skip",
  ) as { bracket: BracketRow | null; matches: BracketMatchRow[] } | undefined;
  const matches = board?.matches ?? EMPTY_MATCHES;

  const health = useMemo(
    () => getRoomHealthCheck({ room, players, matches }),
    [room, players, matches],
  );

  if (players.length === 0 && matches.length === 0) return null;

  return (
    <section className="mb-6 soft-card p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
            Room Health
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Cek otomatis sebelum mabar mulai. Tidak memblokir aksi.
          </p>
        </div>
        <HealthBadge severity={health.overall} />
      </div>
      {health.overall !== "ok" && (
        <ul className="mt-3 space-y-2">
          {health.checks
            .filter((check) => check.severity !== "ok")
            .map((check) => (
              <HealthCheckRow key={check.id} check={check} />
            ))}
        </ul>
      )}
    </section>
  );
}

function HealthBadge({ severity }: { severity: HealthSeverity }) {
  const { label, classes } = healthBadgeStyle(severity);
  return (
    <span
      className={
        "inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider " +
        classes
      }
    >
      {label}
    </span>
  );
}

function healthBadgeStyle(severity: HealthSeverity): {
  label: string;
  classes: string;
} {
  if (severity === "error") {
    return {
      label: "Ada masalah",
      classes: "border-destructive/40 bg-destructive/10 text-destructive",
    };
  }
  if (severity === "warning") {
    return {
      label: "Perlu dicek",
      classes: "border-amber-300/60 bg-amber-50 text-amber-700",
    };
  }
  return {
    label: "Sehat",
    classes: "border-emerald-300/60 bg-emerald-50 text-emerald-700",
  };
}

function HealthCheckRow({ check }: { check: HealthCheck }) {
  const isError = check.severity === "error";
  return (
    <li
      className={
        "rounded-lg border px-3 py-2 text-xs " +
        (isError
          ? "border-destructive/40 bg-destructive/5 text-destructive"
          : "border-amber-200/60 bg-amber-50/60 text-amber-800")
      }
    >
      <div className="font-semibold">{check.message}</div>
      {check.details && check.details.length > 0 && (
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          {check.details.map((detail) => (
            <li key={detail}>{detail}</li>
          ))}
        </ul>
      )}
    </li>
  );
}
