import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getSupabasePublicTournamentDetailEnv } from "@/lib/plp-supabase-public-tournament-detail";
import { useSupabasePublicTournamentDetail } from "@/lib/use-supabase-public-tournament-detail";

export const Route = createFileRoute("/tournament/$tournamentId/player/$participantId")({
  head: ({ params }) => ({
    meta: [
      { title: `Player — Tournament — Pak Login Pak` },
      { name: "description", content: "Player bracket path, next match, dan match history." },
    ],
  }),
  component: PlayerPage,
});

function PlayerPage() {
  const { tournamentId, participantId } = Route.useParams();
  const supabaseEnv = getSupabasePublicTournamentDetailEnv();
  const supabaseDetail = useSupabasePublicTournamentDetail(tournamentId, supabaseEnv);
  const convexData = useQuery(
    anyApi.tournaments.getPublic,
    supabaseDetail.enabled ? "skip" : { tournamentId },
  ) as any;
  const data = supabaseDetail.enabled ? supabaseDetail.data : convexData;

  if (supabaseDetail.enabled && supabaseDetail.error) {
    return (
      <main className="page-shell calm">
        <div role="alert" className="soft-card mx-auto max-w-2xl p-6 text-sm">
          Data tournament belum tersedia di staging Supabase.
        </div>
      </main>
    );
  }
  if (data === undefined) {
    return (
      <main className="page-shell calm">
        <p>Memuat data player…</p>
      </main>
    );
  }
  if (!data) {
    return (
      <main className="page-shell calm">
        <div className="soft-card mx-auto max-w-2xl p-6">
          <h1 className="text-xl font-bold">Tournament tidak tersedia</h1>
        </div>
      </main>
    );
  }

  const player = data.participants.find((p: any) => p._id === participantId);
  if (!player) {
    return (
      <main className="page-shell calm">
        <div className="soft-card mx-auto max-w-2xl p-6">
          <h1 className="text-xl font-bold">Player tidak ditemukan</h1>
          <p className="mt-2 text-sm text-[var(--ink-muted)]">
            Participant tidak terdaftar di tournament ini.
          </p>
          <Button asChild className="mt-4" variant="outline">
            <Link to="/tournament/$tournamentId" params={{ tournamentId }}>
              Kembali ke Tournament
            </Link>
          </Button>
        </div>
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
    <main className="page-shell calm">
      <div className="mx-auto max-w-4xl space-y-5">
        <header className="soft-card p-5 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-xs text-[var(--ink-muted)]">
                <Link
                  to="/tournament/$tournamentId"
                  params={{ tournamentId }}
                  className="hover:underline"
                >
                  {data.tournament.name}
                </Link>
              </p>
              <h1 className="mt-1 text-2xl font-bold">{player.displayName}</h1>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">
                {wins}W / {losses}L · Seed #{player.seed ?? "—"}
              </p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link to="/tournament/$tournamentId" params={{ tournamentId }}>
                Bracket Board
              </Link>
            </Button>
          </div>
        </header>

        {nextMatch && (
          <section className="soft-card p-5">
            <h2 className="text-sm font-semibold">Next Match</h2>
            <div className="mt-3 rounded-xl border border-[var(--line)] p-4">
              <p className="text-xs text-[var(--ink-muted)]">
                R{nextMatch.round} M{nextMatch.matchNumber}
                {nextMatch.group ? ` · Group ${nextMatch.group}` : ""}
              </p>
              <div className="mt-2 grid grid-cols-[minmax(0,1fr)_32px] gap-2">
                <span className="truncate font-semibold">
                  {participants.get(nextMatch.participantAId)?.displayName ?? "TBD"}
                </span>
                <strong className="text-right">{nextMatch.scoreA ?? "—"}</strong>
                <span className="truncate font-semibold">
                  {participants.get(nextMatch.participantBId)?.displayName ?? "TBD"}
                </span>
                <strong className="text-right">{nextMatch.scoreB ?? "—"}</strong>
              </div>
            </div>
          </section>
        )}

        <section className="soft-card p-5">
          <h2 className="text-sm font-semibold">Match History</h2>
          {matchHistory.length === 0 ? (
            <p className="mt-3 text-sm text-[var(--ink-muted)]">Belum ada match selesai.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {matchHistory
                .sort((a: any, b: any) => b.round - a.round)
                .map((match: any) => {
                  const won = match.winnerParticipantId === participantId;
                  const opponentId =
                    match.participantAId === participantId
                      ? match.participantBId
                      : match.participantAId;
                  return (
                    <div
                      key={match._id}
                      className="flex items-center justify-between rounded-xl border border-[var(--line)] p-3 text-sm"
                    >
                      <div>
                        <p className="text-xs text-[var(--ink-muted)]">
                          R{match.round} M{match.matchNumber}
                        </p>
                        <span className="font-semibold">
                          vs {participants.get(opponentId)?.displayName ?? "—"}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="tabular-nums">
                          {match.scoreA ?? "—"} – {match.scoreB ?? "—"}
                        </span>
                        <Badge variant={won ? "default" : "secondary"}>
                          {won ? "W" : "L"}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
