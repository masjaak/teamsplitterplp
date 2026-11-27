import { Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useUser } from "@clerk/tanstack-react-start";
import { TeamLogo } from "@/components/ui/team-badge";

type ActiveTournament = {
  tournamentId: string;
  tournamentName: string;
  tournamentStatus: "draft" | "registration_open" | "registration_closed" | "ready" | "ongoing";
  roomCode: string;
  roomTitle: string;
  participantMode: "individual" | "team";
  participationMode: "solo" | "party";
  registrationStatus: "open" | "closed";
  registrationDeadline: string | null;
  status: "joined" | "assigned" | "waitlisted";
  queueOrder?: number;
  teamAssignmentState: "not_applicable" | "waiting" | "assigned";
  team: {
    teamId: string;
    teamName: string;
    logoSrc: string | null;
    catalogIdentity: {
      key: string;
      name: string;
      code: string;
      accent: string;
      logoSrc: string;
    } | null;
    assignedRole: string | null;
    rosterCount: number;
    rosterReady: boolean;
  } | null;
};

const TOURNAMENT_STATUS_LABEL: Record<ActiveTournament["tournamentStatus"], string> = {
  draft: "Persiapan",
  registration_open: "Pendaftaran dibuka",
  registration_closed: "Pendaftaran ditutup",
  ready: "Siap dimulai",
  ongoing: "Sedang berlangsung",
};

function formatDeadline(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}

export function ProfileActiveTournaments() {
  const { user, isLoaded } = useUser();
  const tournaments = useQuery(
    anyApi.tournamentParticipation.listMyActiveTournamentParticipations,
    isLoaded && user ? {} : "skip",
  ) as ActiveTournament[] | undefined;

  if (!isLoaded || !user || tournaments === undefined) return null;

  // Pen DRND4 "Partisipasi turnamen": plain rows under the passport heading.
  return (
    <section
      aria-labelledby="profile-active-tournaments"
      className="plp-m-section plp-m-section--tight"
    >
      <h3 id="profile-active-tournaments" className="plp-m-list-meta">
        Turnamen Aktif
      </h3>
      {tournaments.length === 0 ? (
        <p className="plp-m-body-secondary">Belum ada turnamen aktif.</p>
      ) : (
        <ul className="plp-m-list">
          {tournaments.map((tournament) => (
            <li key={tournament.tournamentId} className="plp-m-list-row">
              <span className="plp-m-subheading">{tournament.tournamentName}</span>
              <span className="plp-m-body-secondary">
                {tournament.roomTitle} ·{" "}
                {tournament.participantMode === "team" ? "Team" : "Individual"} ·{" "}
                {TOURNAMENT_STATUS_LABEL[tournament.tournamentStatus]}
              </span>
              <span className="plp-m-slide-meta">
                Pendaftaran: {tournament.registrationStatus === "open" ? "Dibuka" : "Ditutup"}
                {tournament.registrationStatus === "open" && tournament.registrationDeadline
                  ? ` · Batas pendaftaran: ${formatDeadline(tournament.registrationDeadline)}`
                  : null}
              </span>
              {tournament.status === "waitlisted" ? (
                <span className="plp-m-slide-meta">
                  Waiting list · antrean {tournament.queueOrder ?? "—"}. Menunggu promosi dari
                  admin.
                </span>
              ) : tournament.participantMode === "team" ? (
                tournament.team ? (
                  <span className="plp-m-team-line">
                    {tournament.team.catalogIdentity ? (
                      <TeamLogo team={tournament.team.catalogIdentity} size="md" />
                    ) : null}
                    <span>
                      <span className="plp-m-feedback-title">{tournament.team.teamName}</span>
                      <span className="plp-m-slide-meta">
                        {" "}
                        · Role: {tournament.team.assignedRole ?? "Belum tersedia"}
                      </span>
                    </span>
                  </span>
                ) : (
                  <span className="plp-m-slide-meta">Menunggu pembagian tim</span>
                )
              ) : null}
              <Link
                to="/room/$roomCode"
                params={{ roomCode: tournament.roomCode }}
                className="plp-m-text-link"
              >
                Lihat Turnamen
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
