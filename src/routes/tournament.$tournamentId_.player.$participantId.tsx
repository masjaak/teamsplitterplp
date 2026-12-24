import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";

export const Route = createFileRoute("/tournament/$tournamentId_/player/$participantId")({
  head: ({ params }) => ({
    meta: [
      { title: `Player — Tournament — Pak Login Pak` },
      { name: "description", content: "Player bracket path, next match, dan match history." },
    ],
  }),
  component: PlayerPage,
});

// Frameless member route — V01.3 extension: intro + record line, next match,
// match history as a plain list with W/L in text (not colour alone).
function PlayerPage() {
  const { tournamentId, participantId } = Route.useParams();
  const data = useQuery(anyApi.tournaments.getPublic, { tournamentId }) as any;

  if (data === undefined) {
    return (
      <main className="plp-m-page plp-m-tournament" aria-busy="true">
        <p className="plp-m-body-secondary">Memuat data player…</p>
        <div className="plp-m-skeleton" />
      </main>
    );
  }
  if (!data) {
    return (
      <main className="plp-m-page plp-m-tournament">
        <h1 className="plp-m-page-title">Tournament tidak tersedia</h1>
        <Link to="/jadwal" className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed">
          Lihat room
        </Link>
      </main>
    );
  }

  const player = data.participants.find((p: any) => p._id === participantId);
  if (!player) {
    return (
      <main className="plp-m-page plp-m-tournament">
        <section className="plp-m-intro">
          <h1 className="plp-m-page-title">Player tidak ditemukan</h1>
          <p className="plp-m-body-secondary">Participant tidak terdaftar di tournament ini.</p>
        </section>
        <Link
          to="/tournament/$tournamentId"
          params={{ tournamentId }}
          className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
        >
          Kembali ke Tournament
        </Link>
      </main>
    );
  }

  const myMatches = data.matches.filter(
    (m: any) => m.participantAId === participantId || m.participantBId === participantId,
  );
  const nextMatch = myMatches.find((m: any) => m.status !== "finished");
  const matchHistory = myMatches.filter((m: any) => m.status === "finished");
  const wins = matchHistory.filter((m: any) => m.winnerParticipantId === participantId).length;
  const losses = matchHistory.length - wins;
  const participants = new Map<string, { displayName: string }>(
    data.participants.map((p: any) => [p._id, p]),
  );

  return (
    <main className="plp-m-page plp-m-tournament">
      <Link
        to="/tournament/$tournamentId"
        params={{ tournamentId }}
        className="plp-m-btn plp-m-btn--tertiary plp-m-btn--fixed"
      >
        Bracket Board
      </Link>
      <section className="plp-m-intro">
        <p className="plp-m-list-meta">{data.tournament.name}</p>
        <h1 className="plp-m-page-title">{player.displayName}</h1>
        <p className="plp-m-body-secondary">
          {wins}W / {losses}L · Seed #{player.seed ?? "—"}
        </p>
      </section>

      {nextMatch && (
        <section className="plp-m-section">
          <h2 className="plp-m-section-title">Next Match</h2>
          <div className="plp-m-match plp-m-match--wide">
            <p className="plp-m-list-meta">
              R{nextMatch.round} M{nextMatch.matchNumber}
              {nextMatch.group ? ` · Group ${nextMatch.group}` : ""}
            </p>
            <div className="plp-m-match-side">
              <span className="plp-m-match-name">
                {participants.get(nextMatch.participantAId)?.displayName ?? "TBD"}
              </span>
              <strong className="plp-m-match-score">{nextMatch.scoreA ?? "—"}</strong>
            </div>
            <div className="plp-m-match-side">
              <span className="plp-m-match-name">
                {participants.get(nextMatch.participantBId)?.displayName ?? "TBD"}
              </span>
              <strong className="plp-m-match-score">{nextMatch.scoreB ?? "—"}</strong>
            </div>
          </div>
        </section>
      )}

      <section className="plp-m-section">
        <h2 className="plp-m-section-title">Match History</h2>
        {matchHistory.length === 0 ? (
          <p className="plp-m-body-secondary">Belum ada match selesai.</p>
        ) : (
          <ul className="plp-m-list">
            {matchHistory
              .sort((a: any, b: any) => b.round - a.round)
              .map((match: any) => {
                const won = match.winnerParticipantId === participantId;
                const opponentId =
                  match.participantAId === participantId
                    ? match.participantBId
                    : match.participantAId;
                return (
                  <li key={match._id} className="plp-m-list-row plp-m-result-row">
                    <span>
                      <span className="plp-m-list-meta">
                        R{match.round} M{match.matchNumber}
                      </span>
                      <span className="plp-m-subheading">
                        vs {participants.get(opponentId)?.displayName ?? "—"}
                      </span>
                    </span>
                    <span className="plp-m-result">
                      <span className="tabular-nums">
                        {match.scoreA ?? "—"} – {match.scoreB ?? "—"}
                      </span>
                      <span className="plp-m-result-tag" data-won={won || undefined}>
                        {won ? "Menang" : "Kalah"}
                      </span>
                    </span>
                  </li>
                );
              })}
          </ul>
        )}
      </section>
    </main>
  );
}
