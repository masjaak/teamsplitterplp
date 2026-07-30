import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/tournament/$tournamentId")({
  head: () => ({
    meta: [
      { title: "Tournament — Pak Login Pak" },
      { name: "description", content: "Standings, bracket, dan match tournament Pak Login Pak." },
    ],
  }),
  component: PublicTournamentPage,
});

function PublicTournamentPage() {
  const { tournamentId } = Route.useParams();
  const data = useQuery(anyApi.tournaments.getPublic, { tournamentId }) as any;
  if (data === undefined) {
    return (
      <main className="page-shell calm">
        <p>Memuat tournament…</p>
      </main>
    );
  }
  if (!data) {
    return (
      <main className="page-shell calm">
        <div className="soft-card mx-auto max-w-2xl p-6">
          <h1 className="text-xl font-bold">Tournament belum tersedia</h1>
          <p className="mt-2 text-sm text-[var(--ink-muted)]">
            Draft dan archived tournament tidak ditampilkan ke publik.
          </p>
        </div>
      </main>
    );
  }
  const participants = new Map<string, { displayName: string }>(
    data.participants.map((participant: any) => [participant._id, participant]),
  );
  return (
    <main className="page-shell calm">
      <div className="mx-auto max-w-6xl space-y-5">
        <header className="soft-card p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <Badge variant="outline">{String(data.tournament.status).replaceAll("_", " ")}</Badge>
              <h1 className="mt-3 text-2xl font-bold">{data.tournament.name}</h1>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">
                {data.room?.title} · {data.participants.length} participant
              </p>
            </div>
            {data.room && (
              <Button asChild variant="outline">
                <Link to="/room/$roomCode" params={{ roomCode: data.room.roomCode }}>
                  Registration
                </Link>
              </Button>
            )}
          </div>
        </header>

        {data.stages.map((stage: any) => {
          const matches = data.matches.filter((match: any) => match.stageId === stage._id);
          const standings = data.standings.filter((row: any) => row.stageId === stage._id);
          return (
            <section key={stage._id} className="soft-card p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-[var(--ink-muted)]">Stage {stage.order}</p>
                  <h2 className="font-semibold">{stage.name}</h2>
                </div>
                <Badge variant="outline">{stage.status}</Badge>
              </div>
              {standings.length > 0 && (
                <div className="mt-4 overflow-x-auto">
                  <h3 className="mb-2 text-sm font-semibold">Standings</h3>
                  <table className="w-full min-w-[600px] text-left text-sm">
                    <thead>
                      <tr>
                        {["Rank", "Participant", "Group", "P", "W", "L", "Points", "Diff"].map(
                          (heading) => (
                            <th
                              key={heading}
                              className="border-b border-[var(--line)] px-3 py-2 text-xs"
                            >
                              {heading}
                            </th>
                          ),
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {standings.map((row: any) => (
                        <tr key={`${row.group}-${row.participantId}`}>
                          <td className="px-3 py-2">{row.rank}</td>
                          <td className="px-3 py-2 font-semibold">{row.displayName}</td>
                          <td className="px-3 py-2">{row.group ?? "—"}</td>
                          <td className="px-3 py-2">{row.played}</td>
                          <td className="px-3 py-2">{row.wins}</td>
                          <td className="px-3 py-2">{row.losses}</td>
                          <td className="px-3 py-2">{row.points}</td>
                          <td className="px-3 py-2">{row.scoreDiff}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="mt-4 overflow-x-auto">
                <div className="grid min-w-[640px] grid-cols-2 gap-3 lg:grid-cols-3">
                  {matches.map((match: any) => (
                    <article
                      key={match._id}
                      className="rounded-xl border border-[var(--line)] p-3 text-sm"
                    >
                      <p className="text-xs text-[var(--ink-muted)]">
                        {match.group ? `Group ${match.group} · ` : ""}
                        {match.bracketSection ? `${match.bracketSection} · ` : ""}R{match.round} M
                        {match.matchNumber}
                      </p>
                      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_32px] gap-2">
                        <span className="truncate">
                          {participants.get(match.participantAId)?.displayName ?? "TBD / BYE"}
                        </span>
                        <strong className="text-right">{match.scoreA ?? "—"}</strong>
                        <span className="truncate">
                          {participants.get(match.participantBId)?.displayName ?? "TBD / BYE"}
                        </span>
                        <strong className="text-right">{match.scoreB ?? "—"}</strong>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
              {matches.length === 0 && (
                <p className="mt-4 text-sm text-[var(--ink-muted)]">Match belum diterapkan.</p>
              )}
            </section>
          );
        })}
      </div>
    </main>
  );
}
