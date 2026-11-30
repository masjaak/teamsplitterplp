import { TournamentGenerationPreview } from "./TournamentGenerationPreview";
import { TeamDraftWorkspace } from "./TeamDraftWorkspace";
import { teamCountGuidance } from "./team-count-guidance";
import type { TeamGenerationPreview } from "./team-generation-types";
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
  isV2,
  rosterStatus,
  generationPreview,
  previewLoading,
  approveGeneration,
  cancelGenerationPreview,
  onSwapPlayers,
  onRandomize,
  onLockRoster,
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
  isV2: boolean;
  rosterStatus: "pending" | "review" | "locked";
  generationPreview: TeamGenerationPreview | null;
  previewLoading: boolean;
  approveGeneration: () => Promise<void>;
  cancelGenerationPreview: () => void;
  onSwapPlayers: (firstPlayerId: string, secondPlayerId: string) => Promise<void>;
  onRandomize?: () => void;
  onLockRoster: () => Promise<void>;
}) {
  // Team readiness includes selected-team checks, so it cannot gate the first
  // preview while there are no teams yet. The server preview still validates
  // eligibility and duplicate identities before it returns any assignments.
  const canPreviewV2Generation =
    isV2 &&
    !hasGeneratedTeams &&
    data.tournament.status === "registration_closed" &&
    data.registration.state === "closed" &&
    data.tournament.rosterStatus !== "locked" &&
    data.matches.length === 0 &&
    !data.stages.some((stage) =>
      ["ready", "active", "completed", "locked"].includes(stage.status),
    ) &&
    data.teamReadiness?.eligibleParticipantCount === data.room.maxPlayers &&
    data.teamReadiness.duplicateAssignmentCount === 0 &&
    data.teamReadiness.duplicateIdentityCount === 0;

  // One draft board replaces preview → save → edit → lock while the V2 roster is unpublished.
  const draftMode =
    isV2 &&
    rosterStatus !== "locked" &&
    data.tournament.status === "registration_closed" &&
    data.registration.state === "closed" &&
    data.matches.length === 0 &&
    teamCountGuidance(
      data.teamReadiness?.eligibleParticipantCount ?? 0,
      data.room.maxPlayers,
      data.tournament.teamSize,
    ) === null;

  return (
    <>
      {participantMode === "team" && (
        <section
          id="team-review"
          className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold">{hasGeneratedTeams ? "Team Review" : "Team Setup"}</h2>
              {!hasGeneratedTeams && <p className="mt-2 font-medium">Team belum dibuat.</p>}
            </div>
            {isV2 ? (
              <Badge variant={rosterStatus === "locked" ? "default" : "outline"}>
                {rosterStatus === "locked"
                  ? "Roster terkunci"
                  : rosterStatus === "review"
                    ? "Menunggu roster lock"
                    : "Belum dibuat"}
              </Badge>
            ) : hasGeneratedTeams && data.teamReadiness ? (
              <Badge variant={data.teamReadiness.canGenerateBracket ? "default" : "destructive"}>
                {data.teamReadiness.canGenerateBracket ? "Team Ready" : "Belum siap"}
              </Badge>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            {hasGeneratedTeams
              ? `${data.teamReadiness?.selectedTeamCount ?? selectedTeamCount} team · ${data.teamReadiness?.assignedUniqueParticipantCount ?? 0} member assigned.`
              : `${data.teamReadiness?.eligibleParticipantCount ?? rows.filter((row) => row.eligible).length} eligible member siap dibagi dengan team size ${data.tournament.teamSize}.`}
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
            <Metric label="Total Teams" value={data.teamReadiness?.selectedTeamCount ?? 0} />
            <Metric
              label="Assigned Participants"
              value={data.teamReadiness?.assignedUniqueParticipantCount ?? 0}
            />
            <Metric label="Complete Teams" value={data.teamReadiness?.completeTeamCount ?? 0} />
            <Metric label="Incomplete Teams" value={data.teamReadiness?.incompleteTeamCount ?? 0} />
            <Metric
              label="Unassigned Members"
              value={data.teamReadiness?.unassignedEligibleCount ?? 0}
            />
          </dl>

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

          {draftMode && <TeamDraftWorkspace data={data} />}

          {!draftMode && isV2 && generationPreview && (
            <TournamentGenerationPreview
              preview={generationPreview}
              loading={previewLoading}
              saving={saving}
              onSwapPlayers={onSwapPlayers}
              onRandomize={onRandomize}
              onApprove={() => void approveGeneration()}
              onCancel={cancelGenerationPreview}
            />
          )}

          {!draftMode && !generationPreview && hasGeneratedTeams && (
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <Button
                variant="outline"
                onClick={() =>
                  document
                    .getElementById("team-review-list")
                    ?.scrollIntoView({ behavior: "smooth" })
                }
              >
                {data.teamReadiness?.canGenerateBracket ? "Review Team" : "Review / Perbaiki Team"}
              </Button>
              {isV2 && rosterStatus === "review" && (
                <Button
                  onClick={() => void onLockRoster()}
                  disabled={saving || !data.teamReadiness?.canGenerateBracket}
                >
                  {saving ? "Memproses…" : "Publikasikan team"}
                </Button>
              )}
              {canRegenerateTeams && (
                <Button
                  variant="outline"
                  onClick={() => void regenerateTeams()}
                  disabled={saving || previewLoading}
                >
                  {isV2 ? "Preview ulang team" : "Regenerate Team"}
                </Button>
              )}
            </div>
          )}

          {!draftMode && !generationPreview && !hasGeneratedTeams && (
            <>
              {!isV2 && (
                <p className="mt-4 text-sm text-[var(--ink-muted)]">
                  Generate Team akan menyimpan assignment tournament secara canonical.
                </p>
              )}
              {isV2 &&
                (() => {
                  const guidance = teamCountGuidance(
                    data.teamReadiness?.eligibleParticipantCount ?? 0,
                    data.room.maxPlayers,
                    data.tournament.teamSize,
                  );
                  return guidance ? (
                    <p role="status" className="mt-4 text-sm text-amber-800">
                      {guidance}
                    </p>
                  ) : null;
                })()}
              <Button
                className="mt-4"
                onClick={() => void generateTeams()}
                disabled={saving || previewLoading || (isV2 && !canPreviewV2Generation)}
              >
                {previewLoading
                  ? "Membuat preview…"
                  : isV2
                    ? "Preview pembagian team"
                    : saving
                      ? "Memproses…"
                      : "Generate Team"}
              </Button>
            </>
          )}
        </section>
      )}
    </>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-[var(--ink-muted)]">{label}</dt>
      <dd className="mt-1 font-semibold">{value}</dd>
    </div>
  );
}
