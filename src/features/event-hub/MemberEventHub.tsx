// Member Event Hub sections on the room page: My Squad / My Team, own matches,
// champion and published rosters. Standings and the bracket board stay in
// TournamentMemberBracketSection, which the page renders right after this.
import "@/styles/member/event-hub.css";
import type { MySquad } from "@/features/tournament-participation/SquadRegistrationForm";
import type {
  MemberTournamentBracket,
  TournamentParticipationView,
} from "@/features/tournament-participation/types";
import { formatMatchSchedule } from "@/lib/match-schedule";
import type { TournamentParticipantProjection } from "@/lib/tournament-bridge";
import { MatchCard } from "./cards/MatchCard";
import { PlayerCard } from "./cards/PlayerCard";
import { SquadCard } from "./cards/SquadCard";
import { SquadLogo } from "@/features/tournament-participation/SquadRegistrationForm";
import type { EventHubContext, EventHubRecord } from "./eventHubContext";
import {
  PARTICIPATION_LABEL,
  participantProgress,
  type ParticipantProgress,
} from "./eventHubViewModel";

const SQUAD_APPROVAL = {
  draft: "Menunggu konfirmasi pemain",
  pending: "Menunggu persetujuan Admin",
  held: "Ditahan",
  approved: "Disetujui",
  rejected: "Ditolak",
} as const;

const PLAYER_STATUS: Record<string, string> = {
  approved_participant: "Peserta resmi",
  assigned_team: "Masuk team",
  ongoing: "Bertanding",
  completed: "Selesai",
};

export type MemberEventHubProps = {
  context: EventHubContext;
  hub: EventHubRecord | null | undefined;
  /** Published bracket only; null while unpublished or unavailable. */
  bracket: MemberTournamentBracket | null;
  squad?: MySquad;
  solo?: TournamentParticipationView;
};

export function MemberEventHub({ context, hub, bracket, squad, solo }: MemberEventHubProps) {
  if (!bracket || !hub?.published) return null;
  const participants = new Map(bracket.participants.map((row) => [row._id, row]));
  const stageNames = new Map(bracket.stages.map((stage) => [stage._id, stage.name]));
  const tz = bracket.room?.timezoneLabel;
  const progress = participantProgress(bracket, context.myParticipantId, hub.championParticipantId);
  const nextMatch = nextMatchLabel(progress, participants, tz);
  const champion = hub.championParticipantId
    ? participants.get(hub.championParticipantId)
    : undefined;
  const rosters = publishedRosters(hub, bracket);

  return (
    <div className="plp-m-hub">
      {progress.participant && (
        <MyEntry
          context={context}
          progress={progress}
          nextMatch={nextMatch}
          squad={squad}
          solo={solo}
        />
      )}
      {progress.matches.length > 0 && (
        <section id="event-schedule" className="plp-m-hub-section" aria-label="Match Kamu">
          <h2 className="plp-m-section-title">Match Kamu</h2>
          <div className="plp-m-hub-grid">
            {progress.matches.map((match) => (
              <MatchCard
                key={match._id}
                match={match}
                participants={participants}
                stageName={stageNames.get(match.stageId) ?? "Stage"}
                timezoneLabel={tz}
                myParticipantId={context.myParticipantId}
              />
            ))}
          </div>
        </section>
      )}
      {bracket.tournament.status === "completed" && (
        <section id="event-result" className="plp-m-hub-section" aria-label="Juara">
          <h2 className="plp-m-section-title">Juara</h2>
          {champion ? (
            <div className="plp-m-hub-champion">
              <SquadLogo
                url={champion.avatarUrl ?? champion.teamIdentity?.logoSrc ?? null}
                name={champion.displayName}
              />
              <p className="plp-m-subheading">{champion.displayName}</p>
            </div>
          ) : (
            <p className="plp-m-body-secondary">Juara belum diumumkan.</p>
          )}
        </section>
      )}
      {rosters.length > 0 && (
        <section id="event-rosters" className="plp-m-hub-section" aria-label="Roster terbit">
          <h2 className="plp-m-section-title">Roster terbit</h2>
          <div className="plp-m-hub-grid">
            {rosters.map((roster) => (
              <SquadCard
                key={roster.participantId}
                {...roster}
                isMine={roster.participantId === context.myParticipantId}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function MyEntry({
  context,
  progress,
  nextMatch,
  squad,
  solo,
}: {
  context: EventHubContext;
  progress: ParticipantProgress;
  nextMatch: string;
  squad?: MySquad;
  solo?: TournamentParticipationView;
}) {
  const standing = progress.standing
    ? `Peringkat ${progress.standing.rank} · ${progress.standing.points} poin`
    : null;
  const finalResult =
    progress.finalResult === "champion"
      ? "Juara"
      : progress.finalResult === "finished"
        ? "Selesai"
        : null;
  const mySquad = squad?.eligible ? squad.squad : null;
  const adminConfirmed =
    mySquad?.invitations.filter((row) => row.confirmationSource === "admin").length ?? 0;

  if (mySquad) {
    return (
      <section className="plp-m-hub-section" aria-label="Squad Kamu">
        <h2 className="plp-m-section-title">Squad Kamu</h2>
        <SquadCard
          name={mySquad.name}
          logoUrl={mySquad.logoUrl}
          picName={mySquad.captain?.ingameNickname ?? "-"}
          players={mySquad.players.map((row) => row.ingameNickname)}
          substitutes={mySquad.substitutes.map((row) => row.ingameNickname)}
          invitationStatus={
            mySquad.consentModel === "invitation"
              ? `${mySquad.readiness.accepted} dari ${mySquad.readiness.total} terkonfirmasi${adminConfirmed ? ` · ${adminConfirmed} dikonfirmasi Admin` : ""}`
              : null
          }
          participation={
            context.participationType ? PARTICIPATION_LABEL[context.participationType] : null
          }
          approvalStatus={SQUAD_APPROVAL[mySquad.status]}
          group={progress.group}
          standing={standing}
          nextMatch={finalResult ? null : nextMatch}
          qualification={progress.qualified ? "Lolos ke babak berikutnya" : null}
          finalResult={finalResult}
          isMine
        />
      </section>
    );
  }

  const me = solo?.team?.roster.find((row) => row.isCurrentMember);
  const teamMode = context.participationType === "team_member";
  return (
    <section className="plp-m-hub-section" aria-label={teamMode ? "Team Kamu" : "Status Kamu"}>
      <h2 className="plp-m-section-title">{teamMode ? "Team Kamu" : "Status Kamu"}</h2>
      <PlayerCard
        name={
          me?.displayName ??
          solo?.memberProfile?.ingameNickname ??
          progress.participant!.displayName
        }
        status={PLAYER_STATUS[context.state] ?? "Peserta"}
        teamName={teamMode ? (solo?.team?.teamName ?? progress.participant!.displayName) : null}
        role={me?.assignedRole ?? null}
        captain={me?.isCaptain}
        nextMatch={finalResult ? null : nextMatch}
        progress={progress}
        finalResult={finalResult}
      />
    </section>
  );
}

function nextMatchLabel(
  progress: ParticipantProgress,
  participants: Map<string, TournamentParticipantProjection>,
  tz: string | undefined,
) {
  const match = progress.nextMatch;
  if (!match) return "Tidak ada match berikutnya";
  const opponentId =
    match.participantAId === progress.participant?._id
      ? match.participantBId
      : match.participantAId;
  const opponent = (opponentId && participants.get(opponentId)?.displayName) || "TBD";
  const when = Number.isFinite(match.scheduledAt)
    ? formatMatchSchedule(new Date(match.scheduledAt!).toISOString(), tz)
    : "Belum dijadwalkan";
  return `vs ${opponent} · ${when}`;
}

/** Squad rosters come from the hub read model; solo teams from the bracket projection. */
function publishedRosters(hub: EventHubRecord, bracket: MemberTournamentBracket) {
  if (hub.squadRosters.length > 0) return hub.squadRosters;
  return bracket.participants
    .filter((row) => row.roster && row.roster.length > 0)
    .map((row) => ({
      participantId: row._id,
      name: row.displayName,
      logoUrl: row.teamIdentity?.logoSrc ?? row.avatarUrl ?? null,
      players: row.roster!.map((member) => member.displayName),
      substitutes: [],
    }));
}
