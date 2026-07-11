import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Crown, Trophy } from "lucide-react";
import { rowToRoom, type ConvexRoomRow } from "@/lib/rooms";
import { groupByRound, roundLabel, type BracketRow, type BracketMatchRow } from "@/lib/brackets";
import { rowToPlayer, type ConvexPlayerRow, type Player } from "@/lib/players";
import { getDisplayName, getDisplayRole } from "@/lib/player-display";
import { TeamBadge } from "@/components/ui/team-badge";
import { useSlowLoading } from "@/lib/use-slow-loading";

export const Route = createFileRoute("/team/$roomCode/$teamSlug")({
  head: () => ({
    meta: [
      { title: "Team — Pak Login Pak" },
      { name: "description", content: "Profil tim, roster, dan hasil match." },
    ],
  }),
  component: PublicTeamPage,
});

const sectionLabel: Record<string, string> = {
  winner: "Winner Bracket",
  loser: "Lower Bracket",
  grand_final: "Grand Final",
};

function PublicTeamPage() {
  const { roomCode, teamSlug } = Route.useParams();
  const teamName = decodeURIComponent(teamSlug);

  const args = roomCode ? { roomCode } : "skip";
  const roomRow = useQuery(anyApi.rooms.getRoomByCode, args as { roomCode: string }) as
    | ConvexRoomRow
    | null
    | undefined;
  const playerRows = useQuery(anyApi.players.listPlayersByRoom, args as { roomCode: string }) as
    | ConvexPlayerRow[]
    | null
    | undefined;
  const board = useQuery(anyApi.brackets.getBracketBoard, args as { roomCode: string }) as
    | { bracket: BracketRow | null; matches: BracketMatchRow[] }
    | undefined;

  const room = roomRow ? rowToRoom(roomRow) : null;
  const players: Player[] = useMemo(
    () => (playerRows ? playerRows.map(rowToPlayer) : []),
    [playerRows],
  );
  const matches = board?.matches ?? [];
  const bracket = board?.bracket ?? null;

  const roster = useMemo(
    () => players.filter((p) => p.team_name === teamName || p.registered_team_name === teamName),
    [players, teamName],
  );

  const teamMatches = useMemo(
    () =>
      matches
        .filter((m) => m.teamAName === teamName || m.teamBName === teamName)
        .sort((a, b) => a.round - b.round || a.matchNumber - b.matchNumber),
    [matches, teamName],
  );

  const totalRounds = useMemo(() => {
    const g = groupByRound(matches);
    return g.size ? Math.max(...g.keys()) : 0;
  }, [matches]);

  const record = useMemo(() => {
    let w = 0;
    let l = 0;
    for (const m of teamMatches) {
      if (m.status !== "Finished" || !m.winnerTeamName) continue;
      if (m.winnerTeamName === teamName) w++;
      else if (m.loserTeamName === teamName) l++;
    }
    return { w, l };
  }, [teamMatches, teamName]);

  const mvps = useMemo(() => {
    const ids = new Set(roster.map((p) => p.id));
    return matches
      .filter((m) => m.mvpPlayerId && ids.has(m.mvpPlayerId))
      .map((m) => ({
        match: m,
        player: roster.find((p) => p.id === m.mvpPlayerId)!,
      }));
  }, [matches, roster]);

  const isChampion = bracket?.championTeamName === teamName;
  const loading = roomRow === undefined || board === undefined;
  const slowLoading = useSlowLoading(loading);

  return (
    <main className="page-shell">
      <div className="page-frame mx-auto max-w-3xl">
        <Link
          to="/room/$roomCode"
          params={{ roomCode }}
          className="mb-4 inline-flex items-center gap-1 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)]"
        >
          ← Kembali ke room
        </Link>

        {loading ? (
          slowLoading ? (
            <div className="soft-card p-6 text-sm text-[var(--ink-muted)]">
              <p>Tim belum kebaca dari staging.</p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="mt-3 text-xs font-semibold text-[var(--ink-secondary)] underline-offset-2 hover:underline"
              >
                Refresh halaman
              </button>
            </div>
          ) : (
            <div className="soft-card p-6 text-sm text-[var(--ink-muted)]">Memuat tim...</div>
          )
        ) : roster.length === 0 && teamMatches.length === 0 ? (
          <div className="soft-card p-6 text-sm text-[var(--ink-muted)]">
            Tim "{teamName}" tidak ditemukan di room ini.
          </div>
        ) : (
          <div className="space-y-6">
            {/* Header */}
            <header>
              <p className="eyebrow">{room?.title ?? "Tim"}</p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <TeamBadge team={teamName} size="md" />
                {isChampion && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                    <Crown className="h-3.5 w-3.5" /> Juara
                  </span>
                )}
              </div>
              <p className="mt-3 text-sm text-[var(--ink-secondary)]">
                {roster.length} pemain · Rekor {record.w}–{record.l}
              </p>
            </header>

            {/* Roster */}
            {roster.length > 0 && (
              <section className="soft-card-flat overflow-hidden">
                <h2 className="border-b border-[var(--line)] px-4 py-3 text-sm font-semibold text-[var(--ink)]">
                  Roster
                </h2>
                <ul className="divide-y divide-[var(--line)] text-sm">
                  {roster.map((p) => (
                    <li key={p.id} className="flex items-center justify-between px-4 py-2.5">
                      <span className="inline-flex items-center gap-1.5 text-[var(--ink)]">
                        {p.is_captain && <Crown className="h-3.5 w-3.5 text-amber-500" />}
                        {getDisplayName(p)}
                      </span>
                      <span className="text-xs text-[var(--ink-muted)]">
                        {getDisplayRole(p)} · {p.rank}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Match history */}
            {teamMatches.length > 0 && (
              <section className="soft-card-flat overflow-hidden">
                <h2 className="border-b border-[var(--line)] px-4 py-3 text-sm font-semibold text-[var(--ink)]">
                  Match History
                </h2>
                <ul className="divide-y divide-[var(--line)] text-sm">
                  {teamMatches.map((m) => {
                    const opp = m.teamAName === teamName ? m.teamBName : m.teamAName;
                    const my = m.teamAName === teamName ? m.teamAScore : m.teamBScore;
                    const their = m.teamAName === teamName ? m.teamBScore : m.teamAScore;
                    const finished = m.status === "Finished" && m.winnerTeamName;
                    const won = finished && m.winnerTeamName === teamName;
                    const label = m.bracketSection
                      ? (sectionLabel[m.bracketSection] ?? "Match")
                      : roundLabel(m.round, totalRounds);
                    return (
                      <li key={m._id} className="flex items-center justify-between px-4 py-2.5">
                        <span className="min-w-0">
                          <span className="block text-[10px] tracking-wider text-[var(--ink-muted)] uppercase">
                            {label}
                          </span>
                          <span className="text-[var(--ink)]">vs {opp || "TBD"}</span>
                        </span>
                        <span className="flex items-center gap-2">
                          {finished ? (
                            <>
                              <span className="tabular-nums text-[var(--ink-secondary)]">
                                {my ?? 0}–{their ?? 0}
                              </span>
                              <span
                                className={
                                  "rounded-full px-2 py-0.5 text-[10px] font-semibold " +
                                  (won
                                    ? "bg-emerald-500/15 text-emerald-700"
                                    : "bg-black/[0.05] text-[var(--ink-muted)]")
                                }
                              >
                                {won ? "WIN" : "LOSS"}
                              </span>
                            </>
                          ) : (
                            <span className="text-xs text-[var(--ink-muted)]">Upcoming</span>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {/* MVP history */}
            {mvps.length > 0 && (
              <section className="soft-card-flat overflow-hidden">
                <h2 className="flex items-center gap-1.5 border-b border-[var(--line)] px-4 py-3 text-sm font-semibold text-[var(--ink)]">
                  <Trophy className="h-4 w-4 text-amber-500" /> MVP
                </h2>
                <ul className="divide-y divide-[var(--line)] text-sm">
                  {mvps.map(({ match, player }) => (
                    <li key={match._id} className="flex items-center justify-between px-4 py-2.5">
                      <span className="text-[var(--ink)]">{getDisplayName(player)}</span>
                      <span className="text-xs text-[var(--ink-muted)]">
                        Match {match.matchNumber}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
