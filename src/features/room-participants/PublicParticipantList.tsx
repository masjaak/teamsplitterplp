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
    return <p className="plp-m-body-secondary">Belum ada player yang masuk list.</p>;
  }

  const hasTeams = groups.teamGroups.length > 0;

  return (
    <section id="daftar-player" className="plp-m-section plp-m-players">
      <div className="plp-m-section-head">
        <h2 className="plp-m-section-title">Daftar Player</h2>
        <span className="plp-m-slide-meta">{players.length} player</span>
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
    <div className="plp-m-team-list">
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
      <div className="plp-m-team-row">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="plp-m-team-toggle"
        >
          <span className="flex min-w-0 items-center gap-3">
            {unassigned ? (
              <span className="text-sm font-semibold text-[var(--ink)]">{teamName}</span>
            ) : (
              <TeamBadge team={teamName} size="md" />
            )}
          </span>
          <span className="flex shrink-0 items-center gap-3">
            <span className="plp-m-slide-meta">{players.length} player</span>
            <span className="plp-m-team-toggle-label">
              {expanded ? "Tutup" : "Lihat"}
            </span>
          </span>
        </button>
        {showCopyLineup && (
          <button
            type="button"
            onClick={onCopyLineup}
            className="plp-m-btn plp-m-btn--tertiary"
          >
            Copy lineup
          </button>
        )}
      </div>
      {/* Roster rows render ONLY when this team is expanded — closed
       * teams stay DOM-light, which is the whole point of this UX
       * change (page no longer balloons on mobile). */}
      {expanded && (
        <div className="plp-m-team-roster">
          <ul className="plp-m-player-list">
            {players.map((p) => (
              <PlayerCompactRow key={p.id} player={p} />
            ))}
          </ul>
          {!unassigned && roomCode && (
            <Link
              to="/team/$roomCode/$teamSlug"
              params={{ roomCode, teamSlug: teamName }}
              className="plp-m-text-link"
            >
              Lihat halaman tim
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
      <ul className="plp-m-player-list">
        {visible.map((p) => (
          <PlayerCompactRow key={p.id} player={p} />
        ))}
      </ul>
      {hasMore && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="plp-m-btn plp-m-btn--secondary"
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
      className={"plp-m-player-row" + (topBadge ? " " + BADGE_STYLE[topBadge.tier].ring : "")}
    >
      <div className="plp-m-player-line">
        <div className="min-w-0">
          <div className="plp-m-player-name">
            <span className="truncate">{primary}</span>
            <PlayerBadgeChip nickname={player.nickname} size="xs" />
          </div>
          {secondary && <div className="plp-m-player-meta">{secondary}</div>}
        </div>
        <span className="plp-m-player-meta plp-m-player-rank">
          {player.rank}
          {!player.is_valid && <span className="plp-m-player-invalid"> · Invalid</span>}
        </span>
      </div>
    </li>
  );
}

export const PublicParticipantList = memo(PublicParticipantListImpl);
