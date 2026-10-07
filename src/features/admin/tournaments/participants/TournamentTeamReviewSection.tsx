import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { TournamentData } from "../model/types";
import type { TournamentParticipantRow } from "./types";

export function TournamentTeamReviewSection({
  data,
  participantMode,
  teamReview,
  hasGeneratedTeams,
  selectedTeamCount,
  rows,
  canRegenerateTeams,
  saving,
  regenerateTeams,
  generateTeams,
}: {
  data: TournamentData;
  participantMode: "individual" | "team";
  teamReview: boolean;
  hasGeneratedTeams: boolean;
  selectedTeamCount: number;
  rows: TournamentParticipantRow[];
  canRegenerateTeams: boolean;
  saving: boolean;
  regenerateTeams: () => Promise<void>;
  generateTeams: () => Promise<void>;
}) {
  return (
    <>
      {participantMode === "team" && (
        <section
          id="team-review"
          className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold">{teamReview ? "Team Review" : "Team Setup"}</h2>
              {!hasGeneratedTeams && <p className="mt-2 font-medium">Team belum dibuat.</p>}
            </div>
            {hasGeneratedTeams && data.teamReadiness && (
              <Badge variant={data.teamReadiness.canGenerateBracket ? "default" : "destructive"}>
                {data.teamReadiness.canGenerateBracket ? "Team Ready" : "Belum siap"}
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            {hasGeneratedTeams
              ? `${data.teamReadiness?.selectedTeamCount ?? selectedTeamCount} team · ${data.teamReadiness?.assignedUniqueParticipantCount ?? 0} member assigned.`
              : `${data.teamReadiness?.eligibleParticipantCount ?? rows.filter((row) => row.eligible).length} eligible member siap dibagi dengan team size ${data.tournament.teamSize}.`}
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
            <div>
              <dt className="text-[var(--ink-muted)]">Total Teams</dt>
              <dd className="mt-1 font-semibold">{data.teamReadiness?.selectedTeamCount ?? 0}</dd>
            </div>
            <div>
              <dt className="text-[var(--ink-muted)]">Assigned Participants</dt>
              <dd className="mt-1 font-semibold">
                {data.teamReadiness?.assignedUniqueParticipantCount ?? 0}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--ink-muted)]">Complete Teams</dt>
              <dd className="mt-1 font-semibold">{data.teamReadiness?.completeTeamCount ?? 0}</dd>
            </div>
            <div>
              <dt className="text-[var(--ink-muted)]">Incomplete Teams</dt>
              <dd className="mt-1 font-semibold">{data.teamReadiness?.incompleteTeamCount ?? 0}</dd>
            </div>
            <div>
              <dt className="text-[var(--ink-muted)]">Unassigned Members</dt>
              <dd className="mt-1 font-semibold">
                {data.teamReadiness?.unassignedEligibleCount ?? 0}
              </dd>
            </div>
          </dl>
          {!hasGeneratedTeams && (
            <p className="mt-4 text-sm text-[var(--ink-muted)]">
              Generate Team akan menyimpan assignment tournament secara canonical.
            </p>
          )}
          {data.teamReadiness?.blockers.length && hasGeneratedTeams ? (
            <ul className="mt-4 space-y-1 text-sm text-destructive">
              {data.teamReadiness.blockers.map((blocker) => (
                <li key={blocker}>{blocker}</li>
              ))}
            </ul>
          ) : null}
          {hasGeneratedTeams && (data.teamReadiness?.unassignedMembers?.length ?? 0) > 0 && (
            <section className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
              <h3 className="font-semibold">Belum Masuk Team</h3>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {data.teamReadiness?.unassignedMembers?.map((member, index) => (
                  <li key={`${member.displayName}-${index}`} className="text-sm">
                    <span className="font-medium">{member.displayName}</span>
                    {member.nickname && member.nickname !== member.displayName
                      ? ` (${member.nickname})`
                      : ""}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {hasGeneratedTeams ? (
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <Button
                variant="default"
                onClick={() =>
                  document
                    .getElementById("team-review-list")
                    ?.scrollIntoView({ behavior: "smooth" })
                }
              >
                {data.teamReadiness?.canGenerateBracket ? "Review Team" : "Review / Perbaiki Team"}
              </Button>
              {canRegenerateTeams && (
                <Button variant="outline" onClick={() => void regenerateTeams()} disabled={saving}>
                  Regenerate Team
                </Button>
              )}
            </div>
          ) : (
            <Button className="mt-4" onClick={() => void generateTeams()} disabled={saving}>
              {saving ? "Memproses…" : "Generate Team"}
            </Button>
          )}
        </section>
      )}
    </>
  );
}
