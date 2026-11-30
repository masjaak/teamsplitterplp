import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";

export const Route = createFileRoute("/tournament/$tournamentId")({
  head: () => ({
    meta: [
      { title: "Tournament — Pak Login Pak" },
      { name: "description", content: "Standings, bracket, dan match tournament Pak Login Pak." },
    ],
  }),
  component: PublicTournamentPage,
});

// Legacy event URL: the room page (/room/$roomCode) is the single Event Hub with registration,
// participation, standings and every published stage, so this route only forwards to it.
function PublicTournamentPage() {
  const { tournamentId } = Route.useParams();
  const data = useQuery(anyApi.tournaments.getPublic, { tournamentId }) as
    { room?: { roomCode: string } | null } | null | undefined;

  if (data === undefined) {
    return (
      <main className="plp-m-page plp-m-tournament" aria-busy="true">
        <p className="plp-m-body-secondary">Memuat event…</p>
        <div className="plp-m-skeleton" />
      </main>
    );
  }
  if (data?.room) {
    return <Navigate to="/room/$roomCode" params={{ roomCode: data.room.roomCode }} replace />;
  }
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
