import { useState } from "react";
import { BracketBoardView } from "@/components/bracket/BracketBoardView";
import { DoubleElimBoard } from "@/components/bracket/DoubleElimBoard";
import {
  TournamentTeamRosterDialog,
  type TournamentRosterTeam,
} from "@/components/bracket/TournamentTeamRosterDialog";
import { TeamLogo } from "@/components/ui/team-badge";
import { Radio } from "lucide-react";
import {
  tournamentMatchesToBracketRows,
  tournamentParticipantsToPlayers,
} from "@/lib/tournament-bridge";
import type { MemberTournamentBracket } from "./types";
import { formatMatchSchedule } from "@/lib/match-schedule";

export function TournamentMemberBracketSection({ data }: { data: MemberTournamentBracket }) {
  const stages = [...data.stages].sort((a, b) => a.order - b.order);
  const [selectedStageId, setSelectedStageId] = useState<string | null>(null);
  const [selectedParticipantId, setSelectedParticipantId] = useState<string | null>(null);
  const stage =
    stages.find((candidate) => candidate._id === selectedStageId) ??
    stages.find((candidate) => candidate._id === data.tournament.activeStageId) ??
    stages[0];
  if (!stage) {
    return (
      <section
        id="tournament-bracket"
        className="mt-6 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5"
      >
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
  const selectedParticipant = selectedParticipantId
    ? participantById.get(selectedParticipantId)
    : undefined;
  const selectedRosterTeam: TournamentRosterTeam | null = selectedParticipant
    ? {
        participantId: selectedParticipant._id,
        name: selectedParticipant.displayName,
        teamIdentity: selectedParticipant.teamIdentity,
        roster: selectedParticipant.roster,
      }
    : null;
  const participantLabel = (participantId?: string | null) => {
    const participant = participantId ? participantById.get(participantId) : undefined;
    const displayName = participant?.displayName ?? "TBD / BYE";
    if (data.tournament.participantMode !== "team" || !participant) {
      return <span className="truncate">{displayName}</span>;
    }
    return (
      <button
        type="button"
        onClick={() => setSelectedParticipantId(participant._id)}
        aria-label={`Lihat roster ${displayName}`}
        className="flex min-w-0 items-center gap-2 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)]"
      >
        <TeamLogo team={participant.teamIdentity ?? displayName} size="sm" />
        <span className="truncate">{displayName}</span>
      </button>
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
  const Board = stage.type === "double_elimination" ? DoubleElimBoard : BracketBoardView;

  return (
    <section
      id="tournament-bracket"
      className="mt-6 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5"
    >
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
      <StageStandings
        stageName={stage.name}
        rows={(data.standings ?? []).filter((row) => row.stageId === stage._id)}
      />
      {matches.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">Bracket tidak tersedia.</p>
      ) : elimination ? (
        <div className="mt-4">
          <Board
            matches={bracketRows}
            players={players}
            mode="public"
            entryType={data.tournament.participantMode}
            onParticipantClick={
              data.tournament.participantMode === "team" ? setSelectedParticipantId : undefined
            }
            scheduleTz={data.room?.timezoneLabel}
          />
        </div>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {bracketRows.map((match) => {
            const participantIds = participantIdsByMatchId.get(match._id);
            return (
              <article
                key={match._id}
                className={`relative rounded-xl border border-[var(--line)] p-3 text-sm ${match.broadcast === "live" && match.status !== "Finished" ? "ring-2 ring-inset ring-red-600" : ""}`}
              >
                {match.broadcast === "live" && match.status !== "Finished" && <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded bg-red-700 px-1.5 text-[10px] font-bold text-white" aria-label="Pertandingan pilihan siaran"><Radio aria-hidden="true" className="h-3 w-3" /> LIVE</span>}
                <p className="pr-16 text-xs text-[var(--ink-muted)]">
                  Round {match.round} · Match {match.matchNumber} · {match.status}
                </p>
                <div className="mt-2 grid grid-cols-[minmax(0,1fr)_32px] gap-2">
                  {participantLabel(participantIds?.a)}
                  <strong className="text-right">{match.teamAScore ?? "—"}</strong>
                  {participantLabel(participantIds?.b)}
                  <strong className="text-right">{match.teamBScore ?? "—"}</strong>
                </div>
                <p className="mt-2 text-xs text-[var(--ink-muted)]">
                  {formatMatchSchedule(match.matchTime, data.room?.timezoneLabel) ||
                    "Belum dijadwalkan"}
                  {match.scheduleSource === "manual" ? " · Manual" : ""}
                </p>
              </article>
            );
          })}
        </div>
      )}
      <TournamentTeamRosterDialog
        team={selectedRosterTeam}
        open={selectedParticipantId !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedParticipantId(null);
        }}
      />
    </section>
  );
}

function StageStandings({
  stageName,
  rows,
}: {
  stageName: string;
  rows: NonNullable<MemberTournamentBracket["standings"]>;
}) {
  if (rows.length === 0) return null;
  return (
    <div
      className="mt-4 overflow-x-auto"
      tabIndex={0}
      role="region"
      aria-label={`Klasemen ${stageName}`}
    >
      <table className="w-full min-w-[480px] text-left text-sm">
        <thead className="text-xs text-[var(--ink-muted)]">
          <tr>
            {["#", "Peserta", "Group", "Main", "M", "K", "Poin", "Selisih"].map((heading) => (
              <th key={heading} scope="col" className="px-2 py-2 font-semibold">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.group}-${row.participantId}`} className="border-t border-[var(--line)]">
              <td className="px-2 py-2 tabular-nums">{row.rank}</td>
              <td className="px-2 py-2 font-medium">{row.displayName}</td>
              <td className="px-2 py-2">{row.group ?? "—"}</td>
              <td className="px-2 py-2 tabular-nums">{row.played}</td>
              <td className="px-2 py-2 tabular-nums">{row.wins}</td>
              <td className="px-2 py-2 tabular-nums">{row.losses}</td>
              <td className="px-2 py-2 tabular-nums">{row.points}</td>
              <td className="px-2 py-2 tabular-nums">{row.scoreDiff}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
