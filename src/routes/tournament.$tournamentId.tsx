import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { getSupabasePublicTournamentDetailEnv } from "@/lib/plp-supabase-public-tournament-detail";
import { useSupabasePublicTournamentDetail } from "@/lib/use-supabase-public-tournament-detail";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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

function PublicTournamentPage() {
  const { tournamentId } = Route.useParams();
  const supabaseEnv = getSupabasePublicTournamentDetailEnv();
  const supabaseDetail = useSupabasePublicTournamentDetail(tournamentId, supabaseEnv);
  const convexData = useQuery(
    anyApi.tournaments.getPublic,
    supabaseDetail.enabled ? "skip" : { tournamentId },
  ) as any;
  const data = supabaseDetail.enabled ? supabaseDetail.data : convexData;
  const [activeStageId, setActiveStageId] = useState<string | null>(null);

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
  const sortedStages = [...data.stages].sort((a: any, b: any) => a.order - b.order);
  const currentStageId = activeStageId ?? data.tournament.activeStageId ?? sortedStages[0]?._id;
  const stageSelector = sortedStages.length > 1 ? currentStageId : null;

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

        <div className="flex flex-wrap items-center gap-2">
          {sortedStages.map((stage: any) => (
            <Button
              key={stage._id}
              variant={stage._id === currentStageId ? "default" : "outline"}
              size="sm"
              onClick={() => setActiveStageId(stage._id)}
            >
              {stage.name}
            </Button>
          ))}
          {!stageSelector && sortedStages.length === 1 && (
            <span className="stageSelector text-xs text-[var(--ink-muted)]">
              {sortedStages[0].status.replaceAll("_", " ")}
            </span>
          )}
        </div>

        {sortedStages
          .filter((stage: any) => !stageSelector || stage._id === currentStageId)
          .map((stage: any) => {
            const matches = data.matches.filter((match: any) => match.stageId === stage._id);
            const standings = data.standings.filter((row: any) => row.stageId === stage._id);
            const isElimination =
              stage.type === "single_elimination" || stage.type === "double_elimination";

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
                            <td className="px-3 py-2 font-semibold">
                              <Link
                                to="/tournament/$tournamentId/player/$participantId"
                                params={{ tournamentId, participantId: row.participantId }}
                                className="hover:underline"
                              >
                                {row.displayName}
                              </Link>
                            </td>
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

                {isElimination && matches.length > 0 ? (
                  <div className="mt-4">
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
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <div className="grid min-w-[640px] grid-cols-2 gap-3 lg:grid-cols-3 round-robin">
                      {matches.map((match: any) => (
                        <article
                          key={match._id}
                          className="rounded-xl border border-[var(--line)] p-3 text-sm"
                        >
                          <p className="text-xs text-[var(--ink-muted)]">
                            {match.group ? `Group ${match.group} · ` : ""}
                            {match.bracketSection ? `${match.bracketSection} · ` : ""}R{match.round}{" "}
                            M{match.matchNumber}
                          </p>
                          <div className="mt-3 grid grid-cols-[minmax(0,1fr)_32px] gap-2">
                            <span className="truncate">
                              <Link
                                to="/tournament/$tournamentId/player/$participantId"
                                params={{ tournamentId, participantId: match.participantAId }}
                                className="hover:underline"
                              >
                                {participants.get(match.participantAId)?.displayName ?? "TBD / BYE"}
                              </Link>
                            </span>
                            <strong className="text-right">{match.scoreA ?? "—"}</strong>
                            <span className="truncate">
                              <Link
                                to="/tournament/$tournamentId/player/$participantId"
                                params={{ tournamentId, participantId: match.participantBId }}
                                className="hover:underline"
                              >
                                {participants.get(match.participantBId)?.displayName ?? "TBD / BYE"}
                              </Link>
                            </span>
                            <strong className="text-right">{match.scoreB ?? "—"}</strong>
                          </div>
                        </article>
                      ))}
                    </div>
                  </div>
                )}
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
