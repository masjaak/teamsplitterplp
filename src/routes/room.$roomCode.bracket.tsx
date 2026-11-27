import { createFileRoute } from "@tanstack/react-router";
import { Crown } from "@phosphor-icons/react/ssr";
import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { rowToRoom, type ConvexRoomRow, type Room } from "@/lib/rooms";
import { rowToPlayer, type ConvexPlayerRow, type Player } from "@/lib/players";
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
  const roomRow = useQuery(anyApi.rooms.getRoomByCode, queryArgs as { roomCode: string }) as
    ConvexRoomRow | null | undefined;
  const board = useQuery(anyApi.brackets.getBracketBoard, queryArgs as { roomCode: string }) as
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
  const totalRounds = matches.length === 0 ? 0 : Math.max(...grouped.keys());
  const publicDisplay = useMemo(
    () => computeBracketPublicDisplay(bracket, matches),
    [bracket, matches],
  );
  const isDraftPublic = publicDisplay.kind === "draft";

  // Frameless member route — V01.3 extension. `plp-m-board` re-themes the
  // shared TeamLineupSheet through its CSS variables (admin keeps its look).
  return (
    <main className="plp-m-page plp-m-tournament plp-m-board">
      {loading ? (
        slowLoading ? (
          <section className="plp-m-feedback plp-m-feedback--error" role="alert">
            <p className="plp-m-feedback-title">Bracket belum kebaca dari staging.</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
            >
              Refresh halaman
            </button>
          </section>
        ) : (
          <div className="plp-m-skeleton" aria-busy="true">
            <span className="sr-only">Memuat bracket...</span>
          </div>
        )
      ) : missing || !room ? (
        <section className="plp-m-intro">
          <h1 className="plp-m-page-title">Room mabar tidak ditemukan.</h1>
          <p className="plp-m-body-secondary">Cek lagi kode room dari menu Room.</p>
        </section>
      ) : (
        <>
          <section className="plp-m-intro">
            <p className="plp-m-list-meta">ROOM {room.roomCode.toUpperCase()}</p>
            <h1 className="plp-m-page-title">{room.title}</h1>
            <p className="plp-m-body-secondary">Bracket mabar — papan jadwal &amp; hasil.</p>
          </section>

          {!bracket || matches.length === 0 ? (
            <p className="plp-m-body-secondary">Bracket belum dibuat admin.</p>
          ) : getTournamentFormat(bracket) === "round_robin" ? (
            <RoundRobinPublicBoard
              bracket={bracket}
              matches={matches}
              standings={standings}
              onTeamClick={setLineupTeam}
            />
          ) : (
            <>
              {isDraftPublic && publicDisplay.kind === "draft" && (
                <section className="plp-m-feedback plp-m-feedback--warning">
                  <p className="plp-m-feedback-title">Belum dimulai</p>
                  <p className="plp-m-body-secondary">{publicDisplay.message}</p>
                </section>
              )}
              {bracket.status === "Finished" && bracket.championTeamName && (
                <ChampionLine
                  label="Juara"
                  teamName={bracket.championTeamName}
                  onTeamClick={setLineupTeam}
                />
              )}
              {[...grouped.keys()]
                .sort((a, b) => a - b)
                .map((round) => (
                  <RoundSection
                    key={round}
                    title={roundLabel(round, totalRounds)}
                    matches={grouped.get(round) ?? []}
                    onTeamClick={setLineupTeam}
                  />
                ))}
            </>
          )}

          <TeamLineupSheet
            teamName={lineupTeam}
            players={players}
            onClose={() => setLineupTeam(null)}
          />
        </>
      )}
    </main>
  );
}

function ChampionLine({
  label,
  teamName,
  onTeamClick,
}: {
  label: string;
  teamName: string;
  onTeamClick: (teamName: string) => void;
}) {
  return (
    <section className="plp-m-champion-line">
      <Crown size={24} weight="fill" aria-hidden />
      <span>
        <span className="plp-m-list-meta">{label}</span>
        <TeamNameButton name={teamName} onClick={onTeamClick} bold />
      </span>
    </section>
  );
}

// One round as a plain match list; byes and finished matches keep their wording.
function RoundSection({
  title,
  matches,
  onTeamClick,
}: {
  title: string;
  matches: BracketMatchRow[];
  onTeamClick: (teamName: string) => void;
}) {
  return (
    <section className="plp-m-section">
      <h2 className="plp-m-section-title">{title}</h2>
      <ul className="plp-m-list">
        {matches.map((m) => (
          <li key={m._id} className="plp-m-list-row">
            {m.status === "Bye" ? (
              <span className="plp-m-match-line">
                <span className="plp-m-list-meta">Match {m.matchNumber}</span>
                <TeamNameButton name={m.byeTeamName} onClick={onTeamClick} bold />
                <span className="plp-m-list-meta">mendapat BYE</span>
              </span>
            ) : (
              <>
                <span className="plp-m-versus">
                  <TeamNameButton name={m.teamAName} onClick={onTeamClick} />
                  <span className="plp-m-versus-mid tabular-nums">
                    {m.status === "Finished" && m.winnerTeamName
                      ? `${m.teamAScore ?? 0} - ${m.teamBScore ?? 0}`
                      : "vs"}
                  </span>
                  <TeamNameButton name={m.teamBName} onClick={onTeamClick} align="right" />
                </span>
                {m.status === "Finished" && m.winnerTeamName ? (
                  <span className="plp-m-list-meta">
                    Pemenang: <TeamNameButton name={m.winnerTeamName} onClick={onTeamClick} bold />
                  </span>
                ) : null}
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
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
    <>
      {bracket.status === "Finished" && bracket.championTeamName && (
        <ChampionLine
          label="Peringkat 1"
          teamName={bracket.championTeamName}
          onTeamClick={onTeamClick}
        />
      )}
      <section className="plp-m-section">
        <h2 className="plp-m-section-title">Standings</h2>
        <div className="plp-m-scroll-x" tabIndex={0} role="region" aria-label="Standings">
          <table className="plp-m-table">
            <thead>
              <tr>
                <th scope="col">Rank</th>
                <th scope="col">Team</th>
                <th scope="col" className="plp-m-num">
                  P
                </th>
                <th scope="col" className="plp-m-num">
                  W
                </th>
                <th scope="col" className="plp-m-num">
                  L
                </th>
                <th scope="col" className="plp-m-num">
                  Pts
                </th>
                <th scope="col" className="plp-m-num">
                  Diff
                </th>
              </tr>
            </thead>
            <tbody>
              {standings.map((row) => (
                <tr key={row.teamName}>
                  <td>{row.rank}</td>
                  <td>
                    <TeamNameButton name={row.teamName} onClick={onTeamClick} bold />
                  </td>
                  <td className="plp-m-num">{row.played}</td>
                  <td className="plp-m-num">{row.win}</td>
                  <td className="plp-m-num">{row.loss}</td>
                  <td className="plp-m-num">{row.points}</td>
                  <td className="plp-m-num">{row.scoreDiff}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {[...grouped.keys()]
        .sort((a, b) => a - b)
        .map((round) => (
          <RoundSection
            key={round}
            title={`Round ${round}`}
            matches={grouped.get(round) ?? []}
            onTeamClick={onTeamClick}
          />
        ))}
    </>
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
    "plp-m-team-name" +
    (align === "right" ? " plp-m-team-name--end" : "") +
    (bold ? " plp-m-team-name--strong" : "");
  if (!name) {
    return <span className={cls}>—</span>;
  }
  return (
    <button type="button" onClick={() => onClick(name)} className={cls} title="Lihat lineup tim">
      {name}
    </button>
  );
}
