import { useState } from "react";
import { BracketBoardView } from "@/components/bracket/BracketBoardView";
import { TeamLogo } from "@/components/ui/team-badge";
import {
  tournamentMatchesToBracketRows,
  tournamentParticipantsToPlayers,
} from "@/lib/tournament-bridge";
import type { MemberTournamentBracket } from "./types";

export function TournamentMemberBracketSection({ data }: { data: MemberTournamentBracket }) {
  const stages = [...data.stages].sort((a, b) => a.order - b.order);
  const [selectedStageId, setSelectedStageId] = useState<string | null>(null);
  const stage =
    stages.find((candidate) => candidate._id === selectedStageId) ??
    stages.find((candidate) => candidate._id === data.tournament.activeStageId) ??
    stages[0];
  if (!stage) {
    return (
      <section className="mt-6 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
        <h2 className="text-lg font-semibold">Bracket Tournament</h2>
        <p className="mt-2 text-sm text-[var(--ink-muted)]">Bracket tidak tersedia.</p>
      </section>
    );
  }
  const matches = data.matches.filter((match) => match.stageId === stage._id);
  const participantNames = new Map(
    data.participants.map((participant) => [participant._id, participant.displayName]),
  );
  const participantIdentities = new Map(
    data.participants.map((participant) => [participant._id, participant.teamIdentity]),
  );
  const participantById = new Map(
    data.participants.map((participant) => [participant._id, participant]),
  );
  const participantLabel = (participantId?: string | null) => {
    const participant = participantId ? participantById.get(participantId) : undefined;
    const displayName = participant?.displayName ?? "TBD / BYE";
    if (data.tournament.participantMode !== "team" || !participant) {
      return <span className="truncate">{displayName}</span>;
    }
    return (
      <span className="flex min-w-0 items-center gap-2">
        <TeamLogo team={participant.teamIdentity ?? displayName} size="sm" />
        <span className="truncate">{displayName}</span>
      </span>
    );
  };
  const bracketRows = tournamentMatchesToBracketRows(
    matches,
    participantNames,
    participantIdentities,
  );
  const participantIdsByMatchId = new Map(
    matches.map((match) => [match._id, { a: match.participantAId, b: match.participantBId }]),
  );
  const players = tournamentParticipantsToPlayers(data.participants);
  const elimination = stage.type === "single_elimination" || stage.type === "double_elimination";

  return (
    <section className="mt-6 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Bracket Tournament</h2>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            {data.tournament.name} · {stage.name} ·{" "}
            {stage.status === "published" ? "Upcoming" : stage.status}
          </p>
        </div>
        {stages.length > 1 && (
          <div className="flex flex-wrap gap-2" aria-label="Pilih stage bracket">
            {stages.map((candidate) => (
              <button
                key={candidate._id}
                type="button"
                className="soft-button-secondary px-3 py-2 text-xs"
                aria-pressed={candidate._id === stage._id}
                onClick={() => setSelectedStageId(candidate._id)}
              >
                {candidate.name}
              </button>
            ))}
          </div>
        )}
      </div>
      {matches.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">Bracket tidak tersedia.</p>
      ) : elimination ? (
        <div className="mt-4">
          <BracketBoardView
            matches={bracketRows}
            players={players}
            mode="public"
            entryType={data.tournament.participantMode}
          />
        </div>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {bracketRows.map((match) => {
            const participantIds = participantIdsByMatchId.get(match._id);
            return (
              <article
                key={match._id}
                className="rounded-xl border border-[var(--line)] p-3 text-sm"
              >
                <p className="text-xs text-[var(--ink-muted)]">
                  Round {match.round} · Match {match.matchNumber} · {match.status}
                </p>
                <div className="mt-2 grid grid-cols-[minmax(0,1fr)_32px] gap-2">
                  {participantLabel(participantIds?.a)}
                  <strong className="text-right">{match.teamAScore ?? "—"}</strong>
                  {participantLabel(participantIds?.b)}
                  <strong className="text-right">{match.teamBScore ?? "—"}</strong>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
