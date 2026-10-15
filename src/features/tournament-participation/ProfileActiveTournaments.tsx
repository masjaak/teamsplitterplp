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

  return (
    <section aria-labelledby="profile-active-tournaments" className="mt-5 space-y-3">
      <h2 id="profile-active-tournaments" className="text-lg font-bold text-[var(--ink)]">
        Turnamen Aktif
      </h2>
      {tournaments.length === 0 ? (
        <div className="soft-card p-4 text-sm text-[var(--ink-muted)]">
          Belum ada turnamen aktif.
        </div>
      ) : (
        tournaments.map((tournament) => (
          <article key={tournament.tournamentId} className="soft-card space-y-3 p-4 sm:p-5">
            <div className="min-w-0">
              <h3 className="break-words font-semibold text-[var(--ink)]">
                {tournament.tournamentName}
              </h3>
              <p className="mt-1 break-words text-sm text-[var(--ink-muted)]">
                {tournament.roomTitle} ·{" "}
                {tournament.participantMode === "team" ? "Team" : "Individual"}
              </p>
            </div>

            <div className="space-y-1 text-sm text-[var(--ink-muted)]">
              <p>Status: {TOURNAMENT_STATUS_LABEL[tournament.tournamentStatus]}</p>
              <p>Pendaftaran: {tournament.registrationStatus === "open" ? "Dibuka" : "Ditutup"}</p>
              {tournament.registrationStatus === "open" && tournament.registrationDeadline ? (
                <p>Batas pendaftaran: {formatDeadline(tournament.registrationDeadline)}</p>
              ) : null}
            </div>

            {tournament.status === "waitlisted" ? (
              <p className="rounded-lg bg-black/5 p-3 text-sm text-[var(--ink-muted)]">
                Waiting list · antrean {tournament.queueOrder ?? "—"}. Menunggu promosi dari admin.
              </p>
            ) : tournament.participantMode === "team" ? (
              tournament.team ? (
                <div className="flex min-w-0 items-center gap-3 rounded-lg bg-black/5 p-3">
                  {tournament.team.catalogIdentity ? (
                    <TeamLogo team={tournament.team.catalogIdentity} size="md" />
                  ) : null}
                  <div className="min-w-0">
                    <p className="break-words font-semibold text-[var(--ink)]">
                      {tournament.team.teamName}
                    </p>
                    <p className="text-sm text-[var(--ink-muted)]">
                      Role: {tournament.team.assignedRole ?? "Belum tersedia"}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="rounded-lg bg-black/5 p-3 text-sm text-[var(--ink-muted)]">
                  Menunggu pembagian tim
                </p>
              )
            ) : null}

            <Link
              to="/room/$roomCode"
              params={{ roomCode: tournament.roomCode }}
              className="soft-button-secondary inline-flex min-h-10 items-center justify-center px-4 text-sm"
            >
              Lihat Turnamen
            </Link>
          </article>
        ))
      )}
    </section>
  );
}
