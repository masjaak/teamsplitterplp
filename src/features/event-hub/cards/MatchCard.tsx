import { TeamLogo } from "@/components/ui/team-badge";
import { Radio } from "lucide-react";
import { SquadLogo } from "@/features/tournament-participation/SquadRegistrationForm";
import { formatMatchSchedule } from "@/lib/match-schedule";
import type {
  TournamentMatchProjection,
  TournamentParticipantProjection,
} from "@/lib/tournament-bridge";
import { matchStatusLabel } from "../eventHubViewModel";

export type MatchCardProps = {
  match: TournamentMatchProjection;
  participants: Map<string, TournamentParticipantProjection>;
  stageName: string;
  timezoneLabel?: string;
  myParticipantId?: string | null;
};

export function MatchCard({
  match,
  participants,
  stageName,
  timezoneLabel,
  myParticipantId,
}: MatchCardProps) {
  // Scores are official only once the match is finished.
  const official = match.status === "finished";
  const winner = match.winnerParticipantId
    ? participants.get(match.winnerParticipantId)?.displayName
    : undefined;
  const schedule = Number.isFinite(match.scheduledAt)
    ? formatMatchSchedule(new Date(match.scheduledAt!).toISOString(), timezoneLabel)
    : "";
  const mine =
    myParticipantId &&
    (match.participantAId === myParticipantId || match.participantBId === myParticipantId);
  const heading = [
    stageName,
    match.group ? `Group ${match.group}` : null,
    `Round ${match.round}`,
    `Match ${match.matchNumber}`,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <article className={`plp-m-hub-card plp-m-hub-match ${match.broadcast === "live" && !official ? "plp-m-hub-broadcast" : ""}`} aria-label={heading}>
      <div className="plp-m-hub-card-head">
        <p className="plp-m-slide-meta">{heading}</p>
        {mine && <span className="plp-m-hub-mine">Tim Kamu</span>}
        {match.broadcast === "live" && !official && <span className="plp-m-hub-live" aria-label="Pertandingan pilihan siaran"><Radio aria-hidden="true" size={12} /> LIVE</span>}
      </div>
      {[match.participantAId, match.participantBId].map((id, index) => {
        const side = id ? participants.get(id) : undefined;
        const score = index === 0 ? match.scoreA : match.scoreB;
        return (
          <div className="plp-m-hub-side" key={index}>
            {side ? <SideLogo participant={side} /> : <span className="plp-m-hub-logo-gap" />}
            <span className="plp-m-hub-side-name">{side?.displayName ?? "TBD"}</span>
            {official && side && Number.isFinite(score) && (
              <strong className="plp-m-hub-score" aria-label={`Skor ${side.displayName}`}>
                {score}
              </strong>
            )}
          </div>
        );
      })}
      <p className="plp-m-slide-meta">
        {schedule || "Belum dijadwalkan"}
        {match.bestOf ? (
          <>
            {" · "}
            <span>BO{match.bestOf}</span>
          </>
        ) : null}
      </p>
      <p className="plp-m-hub-match-status">
        <span className="plp-m-chip">{matchStatusLabel(match.status)}</span>
        {match.broadcast && (
          <span className="plp-m-chip">
            {
              {
                live: "Livestream",
                off_stream: "Off-stream",
                unassigned: "Siaran belum ditentukan",
              }[match.broadcast]
            }
          </span>
        )}
        {official && winner && <span>Pemenang: {winner}</span>}
      </p>
    </article>
  );
}

function SideLogo({ participant }: { participant: TournamentParticipantProjection }) {
  if (participant.teamIdentity) return <TeamLogo team={participant.teamIdentity} size="sm" />;
  return (
    <span className="plp-m-hub-logo-sm">
      <SquadLogo url={participant.avatarUrl ?? null} name={participant.displayName} />
    </span>
  );
}
