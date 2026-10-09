import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { BracketBoardView } from "@/components/bracket/BracketBoardView";
import { DoubleElimBoard } from "@/components/bracket/DoubleElimBoard";
import { TeamLineupSheet } from "@/components/bracket/TeamLineupSheet";
import { TeamBadge } from "@/components/ui/team-badge";
import {
  computeBracketPublicDisplay,
  type BracketPublicDisplay,
} from "@/lib/bracket-public-display";
import {
  groupByRound,
  type BracketRow,
  type BracketMatchRow,
  type RoundRobinStandingRow,
} from "@/lib/brackets";
import { findBrandedTeamByName } from "@/lib/branded-teams";
import { isLegacyBracket } from "@/lib/legacy-bracket";
import { isExcludedFromActive } from "@/lib/player-status";
import { buildMatchScheduleText } from "@/lib/share-match-schedule";
import { getTournamentFormat } from "@/lib/tournament-format";
import type { Player } from "@/lib/players";
import { RoundRobinEmbeddedPublic } from "./RoundRobinEmbeddedPublic";
import { RoomMatchList } from "./RoomMatchList";

function PublicBracketSectionImpl({
  bracket,
  matches,
  standings,
  players,
  roomTitle,
  roomCode,
  winnerPhotoLandscapeUrl,
  winnerPhotoPortraitUrl,
  roomMatchAt,
  roomTz,
}: {
  bracket: BracketRow | null;
  matches: BracketMatchRow[];
  standings: RoundRobinStandingRow[];
  players: Player[];
  roomTitle: string;
  roomCode: string;
  winnerPhotoLandscapeUrl?: string | null;
  winnerPhotoPortraitUrl?: string | null;
  roomMatchAt?: string;
  roomTz?: string;
}) {
  const [openMatchId, setOpenMatchId] = useState<string | null>(null);
  // Selected team for the lineup sheet — same UX as /admin/bracket
  // and /room/:code/bracket. Tap any team name in the bracket
  // (regardless of view mode) to open the bottom sheet with the
  // mains + reserves roster.
  const [lineupTeam, setLineupTeam] = useState<string | null>(null);
  // Public Board / List toggle. Board for true tournament brackets
  // (column layout + connectors); List for casual single-round data
  // (legacy fallback) and for users who prefer the linear schedule.
  const [viewMode, setViewMode] = useState<"board" | "list">("board");

  // Pre-group players by team_name once. Without this we were running
  // O(matches × players) filters on every render — visibly janky on
  // mobile when the user tapped a match. Now each accordion open is an
  // O(1) Map lookup.
  const rostersByTeam = useMemo(() => {
    const map = new Map<string, Player[]>();
    for (const p of players) {
      if (!p.team_name) continue;
      // Exclude Batal / No-show from the active match roster. The
      // record is preserved (admin sees them), but the public
      // panel shows the active 5v5 only.
      if (isExcludedFromActive(p.status)) continue;
      const key = p.team_name.toLowerCase();
      const arr = map.get(key);
      if (arr) {
        arr.push(p);
      } else {
        map.set(key, [p]);
      }
    }
    return map;
  }, [players]);

  const rosterFor = useCallback(
    (teamName: string | undefined): Player[] => {
      if (!teamName) return [];
      return rostersByTeam.get(teamName.toLowerCase()) ?? [];
    },
    [rostersByTeam],
  );

  // Group matches by round once. Same memo prevents re-grouping on every
  // open/close click.
  const grouped = useMemo(() => groupByRound(matches), [matches]);
  const totalRounds = useMemo(
    () => (grouped.size === 0 ? 0 : Math.max(...grouped.keys())),
    [grouped],
  );

  // Legacy data → list view is more useful (no progression to draw).
  // Memoised so the effect below stabilises and doesn't loop.
  const legacy = useMemo(() => isLegacyBracket(matches), [matches]);
  const tournamentFormat = getTournamentFormat(bracket);
  const isDE = tournamentFormat === "double_elimination";
  const isRoundRobin = tournamentFormat === "round_robin";
  // One-time switch: if the bracket is legacy, flip the toggle to
  // List so the default render is the existing card schedule. Admin
  // can still flip to Board (will show the legacy warning banner).
  useEffect(() => {
    if (legacy) setViewMode("list");
  }, [legacy]);

  // Decide what the public should see for this bracket. The state machine
  // collapses the (status × matches × championTeamName) cross-product into
  // a single tagged union — see `bracket-public-display.ts` for the full
  // transition table & tests.
  const publicDisplay: BracketPublicDisplay = useMemo(
    () => computeBracketPublicDisplay(bracket, matches),
    [bracket, matches],
  );

  if (publicDisplay.kind === "hidden") return null;
  // Type-narrowing belt-and-braces: the state machine only returns a
  // non-hidden kind when both `bracket` and `matches` are populated.
  // The extra runtime check exists purely so TypeScript narrows
  // `bracket` from `BracketRow | null` to `BracketRow` for the rest
  // of the render — same outcome, no behavioural change.
  if (!bracket) return null;
  const isDraftPublic = publicDisplay.kind === "draft";

  async function onCopySchedule() {
    const text = buildMatchScheduleText({
      roomTitle,
      roomUrl:
        typeof window !== "undefined"
          ? `${window.location.origin}/room/${roomCode}`
          : `/room/${roomCode}`,
      matches,
      resolveCode: (name) => (name ? findBrandedTeamByName(name).code : ""),
    });
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        toast.success("Jadwal match berhasil dicopy.");
        return;
      }
      throw new Error("clipboard unavailable");
    } catch {
      toast.error("Gagal copy otomatis, coba salin manual.");
    }
  }

  return (
    <section className="mt-6">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-[var(--ink)]">
          Jadwal Match
          {isDraftPublic && (
            <span className="ml-2 inline-flex items-center rounded-full border border-[var(--line-strong)] bg-[var(--surface)] px-2 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Belum dimulai
            </span>
          )}
        </h2>
        <button
          type="button"
          onClick={onCopySchedule}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-frame)]"
        >
          Copy jadwal
        </button>
      </div>
      {isDraftPublic && publicDisplay.kind === "draft" && (
        <p className="mt-2 rounded-[10px] border border-dashed border-[var(--line-strong)] bg-[var(--surface-frame)] px-3 py-2 text-xs text-[var(--ink-secondary)]">
          {publicDisplay.message}
        </p>
      )}
      {/* Board / List toggle. Two-button pill, NOT a native select.
       *  Board is the default for true tournament data; List is the
       *  default + only useful view for legacy single-round data. */}
      {!legacy && !isRoundRobin && (
        <div
          role="tablist"
          aria-label="Tampilan jadwal"
          className="mt-3 inline-flex rounded-full border border-[color:var(--line-strong)] bg-[var(--surface)] p-0.5 text-xs font-semibold"
        >
          <button
            role="tab"
            type="button"
            aria-selected={viewMode === "board"}
            onClick={() => setViewMode("board")}
            className={
              "rounded-full px-3 py-1 transition-colors " +
              (viewMode === "board"
                ? "bg-[var(--surface-frame)] text-[var(--ink)]"
                : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]")
            }
          >
            Board
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={viewMode === "list"}
            onClick={() => setViewMode("list")}
            className={
              "rounded-full px-3 py-1 transition-colors " +
              (viewMode === "list"
                ? "bg-[var(--surface-frame)] text-[var(--ink)]"
                : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]")
            }
          >
            List
          </button>
        </div>
      )}
      {bracket.status === "Finished" &&
        bracket.championTeamName &&
        (winnerPhotoLandscapeUrl || winnerPhotoPortraitUrl ? (
          <figure className="mt-3 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
            <picture>
              {winnerPhotoPortraitUrl && (
                <source media="(orientation: portrait)" srcSet={winnerPhotoPortraitUrl} />
              )}
              <img
                src={winnerPhotoLandscapeUrl || winnerPhotoPortraitUrl || ""}
                alt={`Juara — ${bracket.championTeamName}`}
                className="block w-full"
                loading="lazy"
              />
            </picture>
            <figcaption className="flex items-center justify-between gap-2 border-t border-[var(--line)] px-3 py-2">
              <span className="text-xs uppercase tracking-wide text-[var(--ink-muted)]">Juara</span>
              <button
                type="button"
                onClick={() => setLineupTeam(bracket.championTeamName ?? null)}
                className="rounded-md p-0.5 transition-colors hover:bg-[var(--surface-frame)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/40"
                title="Lihat lineup juara"
              >
                <TeamBadge team={bracket.championTeamName} size="sm" />
              </button>
            </figcaption>
          </figure>
        ) : (
          <div className="soft-card mt-3 flex items-baseline justify-between">
            <span className="text-xs uppercase tracking-wide text-[var(--ink-muted)]">Juara</span>
            <button
              type="button"
              onClick={() => setLineupTeam(bracket.championTeamName ?? null)}
              className="rounded-md p-0.5 transition-colors hover:bg-[var(--surface-frame)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/40"
              title="Lihat lineup juara"
            >
              <TeamBadge team={bracket.championTeamName} size="md" />
            </button>
          </div>
        ))}
      {isRoundRobin ? (
        <RoundRobinEmbeddedPublic
          matches={matches}
          standings={standings}
          onTeamClick={setLineupTeam}
        />
      ) : viewMode === "board" && !legacy ? (
        <div className="mt-3">
          {isDE ? (
            <DoubleElimBoard
              matches={matches}
              players={players}
              mode="public"
              scheduleTz={roomTz}
              onTeamClick={setLineupTeam}
            />
          ) : (
            <BracketBoardView
              matches={matches}
              players={players}
              mode="public"
              scheduleTz={roomTz}
              onTeamClick={setLineupTeam}
            />
          )}
        </div>
      ) : isDE ? (
        <div className="mt-3">
          <DoubleElimBoard
            matches={matches}
            players={players}
            mode="public"
            scheduleTz={roomTz}
            onTeamClick={setLineupTeam}
          />
        </div>
      ) : (
        <RoomMatchList
          matches={matches}
          players={players}
          grouped={grouped}
          totalRounds={totalRounds}
          openMatchId={openMatchId}
          setOpenMatchId={setOpenMatchId}
          onTeamClick={setLineupTeam}
          rosterFor={rosterFor}
        />
      )}
      <TeamLineupSheet
        teamName={lineupTeam}
        players={players}
        onClose={() => setLineupTeam(null)}
      />
    </section>
  );
}

export const PublicBracketSection = memo(PublicBracketSectionImpl);
