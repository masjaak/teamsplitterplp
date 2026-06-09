// Mobile-first sheet that surfaces a team's roster from a bracket
// view. Tapped on a team row → full-width bottom sheet on mobile,
// centered modal on desktop. Designed to keep readability tight on
// small screens (44px+ tap targets, generous padding, sticky header).
//
// All filtering / sorting happens here so callers just pass the raw
// players array. Roles follow the `ROLES` ordering from `@/lib/players`
// so the lineup reads in MLBB convention (EXP → Mid → Jungle → Gold →
// Roam) which matches WhatsApp share output the admin already uses.

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import {
  ROLES,
  type Player,
  type Role,
} from "@/lib/players";
import {
  findBrandedTeamByName,
  type BrandedTeam,
} from "@/lib/branded-teams";
import { TeamLogo } from "@/components/ui/team-badge";

type LineupRow = {
  player: Player;
  /** Role used to sort & label. Falls back to mainRole when no
   *  assignedRole is set (legacy / pre-split data). */
  role: Role | null;
};

function rolePriority(role: Role | null): number {
  if (!role) return ROLES.length;
  const idx = ROLES.indexOf(role);
  return idx === -1 ? ROLES.length : idx;
}

function statusTone(status: string): {
  label: string;
  classes: string;
} {
  if (status === "Cadangan")
    return {
      label: "Cadangan",
      classes: "bg-amber-500/15 text-amber-800",
    };
  if (status === "Batal" || status === "No-show")
    return {
      label: status,
      classes: "bg-red-500/15 text-red-800",
    };
  if (status === "Tentative")
    return {
      label: "Tentative",
      classes: "bg-blue-500/15 text-blue-800",
    };
  return { label: "Ready", classes: "bg-emerald-500/15 text-emerald-800" };
}

function deriveLineup(
  players: Player[],
  teamName: string,
): { mains: LineupRow[]; reserves: LineupRow[] } {
  const inTeam = players.filter(
    (p) => (p.team_name ?? "").toLowerCase() === teamName.toLowerCase(),
  );
  const mains = inTeam
    .filter((p) => p.is_valid && p.status !== "Cadangan")
    .map<LineupRow>((p) => ({
      player: p,
      role: ((p.assigned_role || p.main_role) as Role) || null,
    }))
    .sort((a, b) => rolePriority(a.role) - rolePriority(b.role));
  const reserves = inTeam
    .filter((p) => !mains.some((m) => m.player.id === p.id))
    .map<LineupRow>((p) => ({
      player: p,
      role: (p.main_role as Role) || null,
    }));
  return { mains, reserves };
}

export function TeamLineupSheet({
  teamName,
  players,
  onClose,
}: {
  teamName: string | null;
  players: Player[];
  onClose: () => void;
}) {
  // Lock body scroll while sheet is open. Plus close on Esc.
  // `onClose` is captured via ref so callers can pass an inline arrow
  // without re-running this effect on every parent re-render (which
  // would mount/unmount the keydown listener + thrash body.overflow).
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    if (teamName === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [teamName]);

  if (teamName === null) return null;

  const branded: BrandedTeam | null = findBrandedTeamByName(teamName);
  const { mains, reserves } = deriveLineup(players, teamName);
  const total = mains.length + reserves.length;

  return (
    <>
      {/* Backdrop */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Tutup"
        className="fixed inset-0 z-40 bg-black/40 transition-opacity"
      />
      {/* Sheet — bottom on mobile, centered card on sm+ */}
      <div
        role="dialog"
        aria-modal
        aria-label={`Lineup ${teamName}`}
        className="fixed inset-x-0 bottom-0 z-50 max-h-[85vh] overflow-hidden rounded-t-2xl bg-[var(--surface)] shadow-2xl sm:inset-0 sm:m-auto sm:h-fit sm:max-w-lg sm:rounded-2xl"
      >
        {/* Drag handle (mobile affordance) */}
        <div className="flex justify-center pt-2 sm:hidden">
          <span className="h-1 w-10 rounded-full bg-[var(--line-strong)]" />
        </div>

        {/* Header */}
        <div className="sticky top-0 z-10 flex items-start gap-3 bg-[var(--surface)] px-5 py-4 sm:px-6">
          {branded ? (
            <TeamLogo team={branded} size="md" />
          ) : (
            <span
              aria-hidden
              className="block h-10 w-10 rounded-full border border-dashed border-[color:var(--line-strong)]"
            />
          )}
          <div className="min-w-0 flex-1">
            <p className="eyebrow">Lineup · {total} player</p>
            <h2 className="text-base font-bold leading-tight text-[var(--ink)] sm:text-lg">
              {branded?.code ?? teamName}
            </h2>
            {branded && branded.code !== teamName && (
              <p className="truncate text-xs text-[var(--ink-muted)]">
                {teamName}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="-mr-2 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-frame)] hover:text-[var(--ink)]"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-3 pb-5 sm:px-4">
          {total === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-[var(--ink-muted)]">
              Belum ada player di tim ini.
            </p>
          ) : (
            <>
              {mains.length > 0 && (
                <Section title="Lineup Utama">
                  {mains.map((row) => (
                    <PlayerRow key={row.player.id} row={row} />
                  ))}
                </Section>
              )}
              {reserves.length > 0 && (
                <Section title="Cadangan / Pending">
                  {reserves.map((row) => (
                    <PlayerRow key={row.player.id} row={row} />
                  ))}
                </Section>
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-3">
      <p className="px-2 pb-1.5 text-[11px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
        {title}
      </p>
      <ul className="divide-y divide-[color:var(--line)] rounded-xl border border-[color:var(--line)] bg-[var(--surface-frame)]">
        {children}
      </ul>
    </section>
  );
}

function PlayerRow({ row }: { row: LineupRow }) {
  const { player, role } = row;
  const tone = statusTone(player.status);
  return (
    <li className="flex items-center gap-3 px-3 py-2.5 sm:py-2">
      <div className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface)] text-xs font-bold text-[var(--ink-secondary)]">
        {(player.nickname || player.name || "?").trim()[0]?.toUpperCase() ??
          "?"}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-[var(--ink)]">
          {player.nickname}
        </p>
        <p className="truncate text-[11px] text-[var(--ink-muted)]">
          {player.name} · {player.rank}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {role && (
          <span className="rounded-full bg-[var(--ink)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--ink)]">
            {role}
          </span>
        )}
        <span
          className={
            "rounded-full px-2 py-0.5 text-[10px] font-semibold " + tone.classes
          }
        >
          {tone.label}
        </span>
      </div>
    </li>
  );
}
