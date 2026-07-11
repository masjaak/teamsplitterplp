import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { rowToRoom, type ConvexRoomRow, type Room } from "@/lib/rooms";
import {
  rowToPlayer,
  type ConvexPlayerRow,
  type Player,
} from "@/lib/players";
import {
  groupByRound,
  roundLabel,
  type BracketRow,
  type BracketMatchRow,
  type RoundRobinStandingRow,
} from "@/lib/brackets";
import { computeBracketPublicDisplay } from "@/lib/bracket-public-display";
import { TeamLineupSheet } from "@/components/bracket/TeamLineupSheet";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { getTournamentFormat } from "@/lib/tournament-format";

export const Route = createFileRoute("/room/$roomCode/bracket")({
  head: () => ({
    meta: [
      { title: "Bracket Mabar — Pak Login Pak" },
      { name: "description", content: "Bracket dan jadwal match mabar." },
    ],
  }),
  component: PublicBracket,
});

// Removed 30s polling — public bracket page now subscribes via
// Convex `useQuery` and updates the moment any admin mutation lands.

function PublicBracket() {
  const { roomCode } = Route.useParams();

  const queryArgs = roomCode ? { roomCode } : "skip";
  const roomRow = useQuery(
    anyApi.rooms.getRoomByCode,
    queryArgs as { roomCode: string },
  ) as ConvexRoomRow | null | undefined;
  const board = useQuery(
    anyApi.brackets.getBracketBoard,
    queryArgs as { roomCode: string },
  ) as
    | {
        bracket: BracketRow | null;
        matches: BracketMatchRow[];
        standings?: RoundRobinStandingRow[];
      }
    | undefined;
  // Players list — needed so the public TeamLineupSheet can render
  // each team's roster on tap. Same reactive subscription pattern as
  // the rest of this page; updates live when admin shifts rosters.
  const playerRows = useQuery(
    anyApi.players.listPlayersByRoom,
    queryArgs as { roomCode: string },
  ) as ConvexPlayerRow[] | null | undefined;
  const players: Player[] = useMemo(
    () => (playerRows ? playerRows.map(rowToPlayer) : []),
    [playerRows],
  );

  const [lineupTeam, setLineupTeam] = useState<string | null>(null);

  const room: Room | null = roomRow ? rowToRoom(roomRow) : null;
  const missing = roomRow === null;
  const loading = roomRow === undefined || board === undefined;
  const slowLoading = useSlowLoading(loading);
  const bracket = board?.bracket ?? null;
  const matches = board?.matches ?? [];
  const standings = board?.standings ?? [];

  const grouped = useMemo(() => groupByRound(matches), [matches]);
  const totalRounds =
    matches.length === 0 ? 0 : Math.max(...grouped.keys());
  const publicDisplay = useMemo(
    () => computeBracketPublicDisplay(bracket, matches),
    [bracket, matches],
  );
  const isDraftPublic = publicDisplay.kind === "draft";

  return (
    <main className="page-shell">
      <div className="page-frame mx-auto w-full max-w-2xl md:max-w-3xl lg:max-w-5xl xl:max-w-[1120px]">
        {loading ? (
          slowLoading ? (
            <div className="soft-card border-dashed p-6 text-center text-sm text-muted-foreground">
              <p>Bracket belum kebaca dari staging.</p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="mt-3 text-xs font-semibold text-[var(--ink-secondary)] underline-offset-2 hover:underline"
              >
                Refresh halaman
              </button>
            </div>
          ) : (
            <div className="soft-card border-dashed p-6 text-center text-sm text-muted-foreground">
              Memuat bracket...
            </div>
          )
        ) : missing || !room ? (
          <div className="soft-card p-5 text-sm">
            Room mabar tidak ditemukan.
          </div>
        ) : (
          <>
            <header className="mb-6">
              <p className="text-xs uppercase tracking-wide text-[var(--ink-muted)]">
                ROOM {room.roomCode.toUpperCase()}
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--ink)]">
                {room.title}
              </h1>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Bracket mabar — papan jadwal &amp; hasil.
              </p>
            </header>

            {!bracket || matches.length === 0 ? (
              <div className="soft-card p-5 text-sm">
                Bracket belum dibuat admin.
              </div>
            ) : getTournamentFormat(bracket) === "round_robin" ? (
              <RoundRobinPublicBoard
                bracket={bracket}
                matches={matches}
                standings={standings}
                onTeamClick={setLineupTeam}
              />
            ) : (
              <div className="space-y-4">
                {isDraftPublic && publicDisplay.kind === "draft" && (
                  <div className="soft-card border-dashed bg-[var(--surface-frame)] p-3 text-xs text-[var(--ink-secondary)]">
                    <div className="mb-0.5 inline-flex items-center rounded-full border border-[var(--line-strong)] bg-[var(--surface)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                      Belum dimulai
                    </div>
                    <div className="mt-1">{publicDisplay.message}</div>
                  </div>
                )}
                {bracket.status === "Finished" && bracket.championTeamName && (
                  <div className="soft-card bg-secondary/40 p-4">
                    <div className="text-xs uppercase tracking-wide text-muted-foreground">
                      Juara
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setLineupTeam(bracket.championTeamName ?? null)
                      }
                      className="mt-1 inline-block text-lg font-semibold underline-offset-4 hover:underline"
                      title="Lihat lineup juara"
                    >
                      {bracket.championTeamName}
                    </button>
                  </div>
                )}

                {[...grouped.keys()]
                  .sort((a, b) => a - b)
                  .map((round) => (
                    <div
                      key={round}
                      className="soft-card p-4"
                    >
                      <h2 className="mb-3 text-base font-semibold">
                        {roundLabel(round, totalRounds)}
                      </h2>
                      <ul className="space-y-2 text-sm">
                        {(grouped.get(round) ?? []).map((m) => (
                          <li
                            key={m._id}
                            className="flex flex-col gap-1 rounded-md border border-border p-2"
                          >
                            {m.status === "Bye" ? (
                              <div>
                                <span className="text-xs text-muted-foreground">
                                  Match {m.matchNumber}:
                                </span>{" "}
                                <TeamNameButton
                                  name={m.byeTeamName}
                                  onClick={setLineupTeam}
                                  bold
                                />{" "}
                                <span className="text-xs text-muted-foreground">
                                  mendapat BYE
                                </span>
                              </div>
                            ) : m.status === "Finished" && m.winnerTeamName ? (
                              <>
                                <div className="flex items-baseline justify-between gap-2">
                                  <TeamNameButton
                                    name={m.teamAName}
                                    onClick={setLineupTeam}
                                  />
                                  <span className="text-xs text-muted-foreground">
                                    {m.teamAScore ?? 0} - {m.teamBScore ?? 0}
                                  </span>
                                  <TeamNameButton
                                    name={m.teamBName}
                                    onClick={setLineupTeam}
                                    align="right"
                                  />
                                </div>
                                <div className="text-xs text-muted-foreground">
                                  Pemenang:{" "}
                                  <TeamNameButton
                                    name={m.winnerTeamName}
                                    onClick={setLineupTeam}
                                    bold
                                  />
                                </div>
                              </>
                            ) : (
                              <div className="flex items-baseline justify-between gap-2">
                                <TeamNameButton
                                  name={m.teamAName}
                                  onClick={setLineupTeam}
                                />
                                <span className="text-xs text-muted-foreground">
                                  vs
                                </span>
                                <TeamNameButton
                                  name={m.teamBName}
                                  onClick={setLineupTeam}
                                  align="right"
                                />
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
              </div>
            )}

            <p className="mt-6 text-center text-xs text-[var(--ink-muted)]">
              Pak Login Pak — komunitas mabar Mobile Legends.
            </p>
            <TeamLineupSheet
              teamName={lineupTeam}
              players={players}
              onClose={() => setLineupTeam(null)}
            />
          </>
        )}
      </div>
    </main>
  );
}

function RoundRobinPublicBoard({
  bracket,
  matches,
  standings,
  onTeamClick,
}: {
  bracket: BracketRow;
  matches: BracketMatchRow[];
  standings: RoundRobinStandingRow[];
  onTeamClick: (teamName: string) => void;
}) {
  const grouped = useMemo(() => groupByRound(matches), [matches]);
  return (
    <div className="space-y-4">
      {bracket.status === "Finished" && bracket.championTeamName && (
        <div className="soft-card bg-secondary/40 p-4">
          <div className="text-xs uppercase tracking-wide text-muted-foreground">
            Peringkat 1
          </div>
          <button
            type="button"
            onClick={() => onTeamClick(bracket.championTeamName ?? "")}
            className="mt-1 inline-block text-lg font-semibold underline-offset-4 hover:underline"
          >
            {bracket.championTeamName}
          </button>
        </div>
      )}
      <div className="soft-card overflow-x-auto p-4">
        <h2 className="mb-3 text-base font-semibold">Standings</h2>
        <table className="w-full min-w-[520px] text-sm">
          <thead className="text-left text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
            <tr>
              <th className="py-2 pr-3">Rank</th>
              <th className="py-2 pr-3">Team</th>
              <th className="py-2 pr-3 text-right">P</th>
              <th className="py-2 pr-3 text-right">W</th>
              <th className="py-2 pr-3 text-right">L</th>
              <th className="py-2 pr-3 text-right">Pts</th>
              <th className="py-2 text-right">Diff</th>
            </tr>
          </thead>
          <tbody>
            {standings.map((row) => (
              <tr key={row.teamName} className="border-t border-[var(--line)]">
                <td className="py-2 pr-3 font-semibold">{row.rank}</td>
                <td className="py-2 pr-3">
                  <TeamNameButton name={row.teamName} onClick={onTeamClick} bold />
                </td>
                <td className="py-2 pr-3 text-right">{row.played}</td>
                <td className="py-2 pr-3 text-right">{row.win}</td>
                <td className="py-2 pr-3 text-right">{row.loss}</td>
                <td className="py-2 pr-3 text-right font-semibold">{row.points}</td>
                <td className="py-2 text-right">{row.scoreDiff}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {[...grouped.keys()]
        .sort((a, b) => a - b)
        .map((round) => (
          <div key={round} className="soft-card p-4">
            <h2 className="mb-3 text-base font-semibold">Round {round}</h2>
            <ul className="space-y-2 text-sm">
              {(grouped.get(round) ?? []).map((m) => (
                <li key={m._id} className="rounded-md border border-border p-2">
                  {m.status === "Finished" && m.winnerTeamName ? (
                    <>
                      <div className="flex items-baseline justify-between gap-2">
                        <TeamNameButton name={m.teamAName} onClick={onTeamClick} />
                        <span className="text-xs text-muted-foreground">
                          {m.teamAScore ?? 0} - {m.teamBScore ?? 0}
                        </span>
                        <TeamNameButton name={m.teamBName} onClick={onTeamClick} align="right" />
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        Pemenang:{" "}
                        <TeamNameButton name={m.winnerTeamName} onClick={onTeamClick} bold />
                      </div>
                    </>
                  ) : (
                    <div className="flex items-baseline justify-between gap-2">
                      <TeamNameButton name={m.teamAName} onClick={onTeamClick} />
                      <span className="text-xs text-muted-foreground">vs</span>
                      <TeamNameButton name={m.teamBName} onClick={onTeamClick} align="right" />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
    </div>
  );
}

/**
 * Tap-to-open team name. Renders as a plain <span> when the team is
 * unknown ("—" placeholder) so members don't get an accidental empty
 * tap target. Otherwise it's a button that opens the lineup sheet.
 */
function TeamNameButton({
  name,
  onClick,
  bold,
  align,
}: {
  name?: string | null;
  onClick: (teamName: string) => void;
  bold?: boolean;
  align?: "right";
}) {
  const cls =
    "truncate" +
    (align === "right" ? " text-right" : "") +
    (bold ? " font-medium text-foreground" : "");
  if (!name) {
    return <span className={cls}>—</span>;
  }
  return (
    <button
      type="button"
      onClick={() => onClick(name)}
      className={
        cls +
        " cursor-pointer underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/40 rounded"
      }
      title="Lihat lineup tim"
    >
      {name}
    </button>
  );
}
