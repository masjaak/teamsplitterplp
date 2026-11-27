import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { BracketBoardView } from "@/components/bracket/BracketBoardView";
import {
  tournamentMatchesToBracketRows,
  tournamentParticipantsToPlayers,
} from "@/lib/tournament-bridge";

export const Route = createFileRoute("/tournament/$tournamentId")({
  head: () => ({
    meta: [
      { title: "Tournament — Pak Login Pak" },
      { name: "description", content: "Standings, bracket, dan match tournament Pak Login Pak." },
    ],
  }),
  component: PublicTournamentPage,
});

// Frameless member route — V01.3 extension: page intro, stage segments,
// standings as a plain table, bracket board inside the member-themed wrapper.
function PublicTournamentPage() {
  const { tournamentId } = Route.useParams();
  const data = useQuery(anyApi.tournaments.getPublic, { tournamentId }) as any;
  const [activeStageId, setActiveStageId] = useState<string | null>(null);

  if (data === undefined) {
    return (
      <main className="plp-m-page plp-m-tournament" aria-busy="true">
        <p className="plp-m-body-secondary">Memuat tournament…</p>
        <div className="plp-m-skeleton" />
      </main>
    );
  }
  if (!data) {
    return (
      <main className="plp-m-page plp-m-tournament">
        <section className="plp-m-intro">
          <h1 className="plp-m-page-title">Tournament belum tersedia</h1>
          <p className="plp-m-body-secondary">
            Draft dan archived tournament tidak ditampilkan ke publik.
          </p>
        </section>
        <Link to="/jadwal" className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed">
          Lihat room
        </Link>
      </main>
    );
  }

  const participants = new Map<string, { displayName: string }>(
    data.participants.map((participant: any) => [participant._id, participant]),
  );
  const sortedStages = [...data.stages].sort((a: any, b: any) => a.order - b.order);
  const currentStageId = activeStageId ?? data.tournament.activeStageId ?? sortedStages[0]?._id;
  const stageSelector = sortedStages.length > 1 ? currentStageId : null;

  return (
    <main className="plp-m-page plp-m-tournament">
      <header className="plp-m-tournament-head">
        <section className="plp-m-intro">
          <p className="plp-m-list-meta">
            {formatStatus(data.tournament.status)}
            {data.room?.title ? ` · ${data.room.title}` : ""} · {data.participants.length}{" "}
            participant
          </p>
          <h1 className="plp-m-page-title">{data.tournament.name}</h1>
        </section>
        {data.room && (
          <Link
            to="/room/$roomCode"
            params={{ roomCode: data.room.roomCode }}
            className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
          >
            Registration
          </Link>
        )}
      </header>

      {sortedStages.length > 1 ? (
        <div className="plp-m-segments" role="group" aria-label="Pilih stage">
          {sortedStages.map((stage: any) => (
            <button
              key={stage._id}
              type="button"
              className="plp-m-segment"
              aria-pressed={stage._id === currentStageId}
              onClick={() => setActiveStageId(stage._id)}
            >
              {stage.name}
            </button>
          ))}
        </div>
      ) : null}

      {sortedStages.length === 0 ? (
        <p className="plp-m-body-secondary">Stage belum dibuat admin.</p>
      ) : null}

      {sortedStages
        .filter((stage: any) => !stageSelector || stage._id === currentStageId)
        .map((stage: any) => {
          const matches = data.matches.filter((match: any) => match.stageId === stage._id);
          const standings = data.standings.filter((row: any) => row.stageId === stage._id);
          const isElimination =
            stage.type === "single_elimination" || stage.type === "double_elimination";

          return (
            <section key={stage._id} className="plp-m-section plp-m-stage">
              <div className="plp-m-intro">
                <p className="plp-m-list-meta">
                  Stage {stage.order} · {formatStatus(stage.status)}
                </p>
                <h2 className="plp-m-section-title">{stage.name}</h2>
              </div>

              {standings.length > 0 && (
                <div className="plp-m-stage-block">
                  <h3 className="plp-m-subheading">Standings</h3>
                  <div
                    className="plp-m-scroll-x overflow-x-auto"
                    tabIndex={0}
                    role="region"
                    aria-label={`Standings ${stage.name}`}
                  >
                    <table className="plp-m-table">
                      <thead>
                        <tr>
                          {["Rank", "Participant", "Group", "P", "W", "L", "Points", "Diff"].map(
                            (heading) => (
                              <th key={heading} scope="col">
                                {heading}
                              </th>
                            ),
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {standings.map((row: any) => (
                          <tr key={`${row.group}-${row.participantId}`}>
                            <td>{row.rank}</td>
                            <td>
                              <Link
                                to="/tournament/$tournamentId/player/$participantId"
                                params={{ tournamentId, participantId: row.participantId }}
                                className="plp-m-text-link"
                              >
                                {row.displayName}
                              </Link>
                            </td>
                            <td>{row.group ?? "—"}</td>
                            <td>{row.played}</td>
                            <td>{row.wins}</td>
                            <td>{row.losses}</td>
                            <td>{row.points}</td>
                            <td>{row.scoreDiff}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {isElimination && matches.length > 0 ? (
                <div className="plp-m-board">
                  <BracketBoardView
                    matches={tournamentMatchesToBracketRows(
                      matches,
                      new Map(data.participants.map((p: any) => [p._id, p.displayName])),
                      new Map(data.participants.map((p: any) => [p._id, p.teamIdentity])),
                    )}
                    players={tournamentParticipantsToPlayers(data.participants)}
                    mode="public"
                    entryType={data.tournament.participantMode}
                  />
                </div>
              ) : matches.length > 0 ? (
                <ul className="plp-m-match-grid round-robin">
                  {matches.map((match: any) => (
                    <li key={match._id} className="plp-m-match">
                      <p className="plp-m-list-meta">
                        {match.group ? `Group ${match.group} · ` : ""}
                        {match.bracketSection ? `${match.bracketSection} · ` : ""}R{match.round} M
                        {match.matchNumber}
                      </p>
                      <MatchSide
                        tournamentId={tournamentId}
                        participantId={match.participantAId}
                        name={participants.get(match.participantAId)?.displayName}
                        score={match.scoreA}
                      />
                      <MatchSide
                        tournamentId={tournamentId}
                        participantId={match.participantBId}
                        name={participants.get(match.participantBId)?.displayName}
                        score={match.scoreB}
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="plp-m-body-secondary">Match belum diterapkan.</p>
              )}
            </section>
          );
        })}
    </main>
  );
}

function formatStatus(value: unknown) {
  return String(value ?? "").replaceAll("_", " ");
}

function MatchSide({
  tournamentId,
  participantId,
  name,
  score,
}: {
  tournamentId: string;
  participantId?: string | null;
  name?: string;
  score?: number | null;
}) {
  return (
    <div className="plp-m-match-side">
      {participantId && name ? (
        <Link
          to="/tournament/$tournamentId/player/$participantId"
          params={{ tournamentId, participantId }}
          className="plp-m-match-name"
        >
          {name}
        </Link>
      ) : (
        <span className="plp-m-match-name">TBD / BYE</span>
      )}
      <strong className="plp-m-match-score">{score ?? "—"}</strong>
    </div>
  );
}
