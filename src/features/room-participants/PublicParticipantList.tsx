import { Link } from "@tanstack/react-router";
import { memo, useCallback, useMemo, useState } from "react";
import { toast } from "sonner";
import { PlayerBadgeChip } from "@/components/ui/player-badge-chip";
import { TeamBadge } from "@/components/ui/team-badge";
import { usePlayerBadgesFor } from "@/components/ui/player-badges-provider";
import { BADGE_STYLE, topBadgeOf } from "@/lib/player-badges";
import { buildTeamLineupShareText } from "@/lib/share-team-lineup";
import { findBrandedTeamByName } from "@/lib/branded-teams";
import { getDisplayName, getDisplaySecondary } from "@/lib/player-display";
import { isExcludedFromActive } from "@/lib/player-status";
import { nextExpandedId } from "@/lib/single-accordion";
import { findOpponentTeamName } from "@/lib/room-match-utils";
import type { BracketMatchRow } from "@/lib/brackets";
import type { Player } from "@/lib/players";

function PublicParticipantListImpl({
  players,
  roomTitle,
  roomCode,
  matches,
}: {
  players: Player[];
  /** Pass-through for the per-team Copy lineup pill. */
  roomTitle: string;
  roomCode: string;
  matches: BracketMatchRow[];
}) {
  // Group by team. When at least one player has a team_name, render the
  // grouped layout (one card per team + Belum Dibagi Team at the end).
  // Otherwise fall back to the compact flat list.
  const groups = useMemo(() => {
    const byTeam = new Map<string, Player[]>();
    const unassigned: Player[] = [];
    for (const p of players) {
      // Hide Batal/No-show from the public Daftar Player. Admin
      // still sees them on the dashboard.
      if (isExcludedFromActive(p.status)) continue;
      if (p.team_name) {
        const arr = byTeam.get(p.team_name);
        if (arr) arr.push(p);
        else byTeam.set(p.team_name, [p]);
      } else {
        unassigned.push(p);
      }
    }
    const teamGroups = [...byTeam.entries()]
      .map(([teamName, list]) => ({
        teamName,
        branded: findBrandedTeamByName(teamName),
        players: list,
      }))
      .sort((a, b) => {
        // Sort branded teams by their canonical index; unknown names
        // (synthesized index 0) drop to the bottom.
        const ai = a.branded.index || 9999;
        const bi = b.branded.index || 9999;
        return ai - bi;
      });
    return { teamGroups, unassigned };
  }, [players]);

  if (players.length === 0) {
    return <div className="soft-card-empty mt-6">Belum ada player yang masuk list.</div>;
  }

  const hasTeams = groups.teamGroups.length > 0;

  return (
    <section id="daftar-player" className="mt-6">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold text-[var(--ink)]">Daftar Player</h2>
        <span className="text-xs text-[var(--ink-muted)]">{players.length} player</span>
      </div>

      {hasTeams ? (
        <PublicTeamGroupAccordion
          teamGroups={groups.teamGroups}
          unassigned={groups.unassigned}
          roomTitle={roomTitle}
          roomCode={roomCode}
          matches={matches}
        />
      ) : (
        <PublicFlatPlayerList players={players} />
      )}
    </section>
  );
}

function PublicTeamGroupAccordion({
  teamGroups,
  unassigned,
  roomTitle,
  roomCode,
  matches,
}: {
  teamGroups: Array<{ teamName: string; players: Player[] }>;
  unassigned: Player[];
  /** Pass-through for the per-team Copy lineup pill. */
  roomTitle: string;
  roomCode: string;
  matches: BracketMatchRow[];
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const onToggle = useCallback((id: string) => {
    setExpandedId((curr) => nextExpandedId(curr, id));
  }, []);

  return (
    <div className="soft-card-flat mt-3 divide-y divide-[var(--line)]">
      {teamGroups.map((g) => {
        const id = `team:${g.teamName}`;
        return (
          <PublicTeamGroupCard
            key={id}
            teamName={g.teamName}
            players={g.players}
            expanded={expandedId === id}
            onToggle={() => onToggle(id)}
            roomCode={roomCode}
            onCopyLineup={() => {
              copyTeamLineup({
                teamName: g.teamName,
                players: g.players,
                roomTitle,
                roomCode,
                matches,
              });
            }}
          />
        );
      })}
      {unassigned.length > 0 && (
        <PublicTeamGroupCard
          key="unassigned"
          teamName="Belum Dibagi Team"
          players={unassigned}
          expanded={expandedId === "unassigned"}
          onToggle={() => onToggle("unassigned")}
          unassigned
        />
      )}
    </div>
  );
}

async function copyTeamLineup({
  teamName,
  players,
  roomTitle,
  roomCode,
  matches,
}: {
  teamName: string;
  players: Player[];
  roomTitle: string;
  roomCode: string;
  matches: BracketMatchRow[];
}) {
  const me = findBrandedTeamByName(teamName);
  const opponentName = findOpponentTeamName(teamName, matches);
  const opponentCode = opponentName ? findBrandedTeamByName(opponentName).code : null;
  const text = buildTeamLineupShareText({
    roomTitle,
    teamName,
    teamCode: me.code,
    players,
    opponentCode,
    roomUrl:
      typeof window !== "undefined"
        ? `${window.location.origin}/room/${roomCode}`
        : `/room/${roomCode}`,
  });
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      toast.success("Lineup berhasil dicopy. Siap ditempel ke WhatsApp.");
      return;
    }
    throw new Error("clipboard unavailable");
  } catch {
    toast.error("Gagal copy otomatis, coba salin manual.");
  }
}

function PublicTeamGroupCard({
  teamName,
  players,
  expanded,
  onToggle,
  unassigned = false,
  onCopyLineup,
  roomCode,
}: {
  teamName: string;
  players: Player[];
  expanded: boolean;
  onToggle: () => void;
  unassigned?: boolean;
  /** When set AND team has players, render the 'Copy lineup' pill.
   *  Caller is the parent accordion, which has opponent + room data. */
  onCopyLineup?: () => void;
  /** Enables the "team page" link for real teams. */
  roomCode?: string;
}) {
  // Copy-lineup pill is shown only on real teams (not 'Belum Dibagi
  // Team'), only when the team has at least one player. Hidden for
  // Cadangan / unassigned per spec.
  const showCopyLineup = !unassigned && onCopyLineup !== undefined && players.length > 0;
  return (
    <div>
      {/* Header row: toggle button + meta + (optional) copy pill,
       * all as SIBLING flex children. The toggle is a single button
       * spanning the title block; the pill is its own button next
       * to it — never nested, never absolute-positioned. Avoids the
       * old bug where the pill (positioned absolute against a
       * wrapper that grew to include the expanded roster) ended up
       * floating in the middle of the player list when the team
       * was expanded. */}
      <div className="flex items-center gap-2 px-2 py-1 sm:gap-3 sm:px-3">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 items-center justify-between gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-[var(--surface-frame)]"
        >
          <span className="flex min-w-0 items-center gap-3">
            {unassigned ? (
              <span className="text-sm font-semibold text-[var(--ink)]">{teamName}</span>
            ) : (
              <TeamBadge team={teamName} size="md" />
            )}
          </span>
          <span className="flex shrink-0 items-center gap-3">
            <span className="text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
              {players.length} player
            </span>
            <span className="text-xs font-semibold text-[var(--ink-secondary)]">
              {expanded ? "Tutup" : "Lihat"}
            </span>
          </span>
        </button>
        {showCopyLineup && (
          <button
            type="button"
            onClick={onCopyLineup}
            className="shrink-0 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-frame)]"
          >
            Copy lineup
          </button>
        )}
      </div>
      {/* Roster rows render ONLY when this team is expanded — closed
       * teams stay DOM-light, which is the whole point of this UX
       * change (page no longer balloons on mobile). */}
      {expanded && (
        <div className="px-3 pb-3">
          <ul className="space-y-1.5">
            {players.map((p) => (
              <PlayerCompactRow key={p.id} player={p} />
            ))}
          </ul>
          {!unassigned && roomCode && (
            <Link
              to="/team/$roomCode/$teamSlug"
              params={{ roomCode, teamSlug: teamName }}
              className="mt-2 inline-flex text-xs font-semibold text-[var(--ink-secondary)] underline-offset-2 hover:underline"
            >
              Lihat halaman tim →
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

function PublicFlatPlayerList({ players }: { players: Player[] }) {
  const PREVIEW_COUNT = 5;
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? players : players.slice(0, PREVIEW_COUNT);
  const hasMore = players.length > PREVIEW_COUNT;
  return (
    <>
      <ul className="mt-3 space-y-1.5">
        {visible.map((p) => (
          <PlayerCompactRow key={p.id} player={p} />
        ))}
      </ul>
      {hasMore && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="soft-button-secondary mt-3 w-full"
        >
          {showAll
            ? "Sembunyikan daftar"
            : `Lihat ${players.length - PREVIEW_COUNT} player lainnya`}
        </button>
      )}
    </>
  );
}

function PlayerCompactRow({ player }: { player: Player }) {
  // Spec change: in-game nickname is the primary identity (mabar
  // matters more than registration name), name + assigned-role from
  // Split Team is the secondary line. See `player-display.ts` for the
  // priority ladder + tests.
  const primary = getDisplayName(player);
  const secondary = getDisplaySecondary(player);
  const topBadge = topBadgeOf(usePlayerBadgesFor(player.nickname));
  return (
    <li
      className={
        "rounded-lg border bg-[var(--surface-frame)] px-3 py-2 " +
        (topBadge
          ? BADGE_STYLE[topBadge.tier].ring +
            " border-transparent " +
            BADGE_STYLE[topBadge.tier].glow
          : "border-[var(--line)]")
      }
    >
      <div className="flex items-baseline justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--ink)]">
            <span className="truncate">{primary}</span>
            <PlayerBadgeChip nickname={player.nickname} size="xs" />
          </div>
          {secondary && <div className="truncate text-xs text-[var(--ink-muted)]">{secondary}</div>}
        </div>
        <span className="shrink-0 text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
          {player.rank}
          {!player.is_valid && <span className="ml-1 text-destructive">· Invalid</span>}
        </span>
      </div>
    </li>
  );
}

export const PublicParticipantList = memo(PublicParticipantListImpl);
