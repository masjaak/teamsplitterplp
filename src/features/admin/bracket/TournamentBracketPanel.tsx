import { useTournamentBracketBuilder } from "./useTournamentBracketBuilder";
import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Trophy, Swords, AlertCircle, RefreshCw } from "lucide-react";
import { useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getAdminToken } from "@/lib/admin-auth";
import { renderActiveBoard, renderRoundRobinWarning } from "./TournamentBracketBoard";
import { TournamentSchedulePanel } from "./TournamentSchedulePanel";
import {
  TournamentTeamRosterDialog,
  type TournamentRosterTeam,
} from "@/components/bracket/TournamentTeamRosterDialog";
import { TournamentMatchResultEditor } from "./TournamentMatchResultEditor";
import { TournamentStageBuilder } from "./TournamentStageBuilder";
import type { ResultEditorMatch } from "./useTournamentMatchResult";

function ErrorBlock({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <section className="soft-card border-dashed p-6 text-center">
      <AlertCircle className="mx-auto h-10 w-10 text-[var(--danger)]" />
      <h2 className="mt-4 font-semibold">Data bracket sementara tidak dapat dimuat.</h2>
      <p className="mt-1 text-sm text-[var(--ink-muted)]">{message}</p>
      {onRetry && (
        <Button variant="outline" className="mt-4" onClick={onRetry}>
          <RefreshCw /> Coba Lagi
        </Button>
      )}
    </section>
  );
}

type BracketRosterMember = {
  playerId?: string;
  displayName: string;
  nickname: string;
  primaryRole: string;
  secondaryRole: string;
  rank: string;
  rankStars?: number;
  assignedRole?: string | null;
  fallbackUsed?: boolean;
};

type BracketTeamCandidate = {
  participantId?: string;
  name: string;
  teamIdentity?: TournamentRosterTeam["teamIdentity"];
  roster?: BracketRosterMember[];
};

export function TournamentPanel({
  rows,
  selectedId,
  selectedStageId,
  selectedTournament,
  bracket,
  onSelectTournament,
  onSelectStage,
}: {
  rows: any[] | undefined;
  selectedId: string | null;
  selectedStageId: string | null;
  selectedTournament: any;
  bracket: any;
  onSelectTournament: (id: string, stageId: string | null) => void;
  onSelectStage: (id: string | null) => void;
}) {
  const adminToken = getAdminToken() ?? "";
  const access = useQuery(api.auth.getCurrentAdminAccess, { adminToken });
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);

  // Full tournament detail for builder
  const detail = useQuery(
    api.tournaments.getAdmin,
    selectedId ? { adminToken, tournamentId: selectedId as Id<"tournaments"> } : "skip",
  );
  useEffect(() => {
    setSelectedTeamId(null);
    setSelectedMatchId(null);
  }, [selectedId]);

  const allStages = useMemo(() => detail?.stages ?? [], [detail?.stages]);
  const detailRevision = detail?.tournament?.revision ?? 0;

  const stageOptions = useMemo(
    () =>
      allStages.filter((stage) =>
        ["draft", "configured", "ready", "published", "active", "completed"].includes(stage.status),
      ),
    [allStages],
  );
  const activeStage = useMemo(
    () => stageOptions.find((stage) => stage._id === selectedStageId) ?? stageOptions[0] ?? null,
    [selectedStageId, stageOptions],
  );
  const activeStageId = activeStage?._id ?? null;

  // Sync selectedStageId to first available stage on tournament change
  useEffect(() => {
    if (selectedId && activeStage && !selectedStageId) {
      onSelectStage(activeStage._id);
    }
  }, [activeStage, onSelectStage, selectedId, selectedStageId]);

  const stageConfig = useMemo(() => {
    if (!activeStage?.config) return null;
    try {
      return typeof activeStage.config === "string"
        ? JSON.parse(activeStage.config)
        : activeStage.config;
    } catch {
      return null;
    }
  }, [activeStage?.config]);

  const canEditMatch = useCallback(
    (matchId: string) => {
      const match = detail?.matches?.find((candidate) => candidate._id === matchId);
      if (!match || ["conditional", "not_required", "bye"].includes(match.status)) return false;
      return match.status === "finished"
        ? Boolean(match.scoreCapability?.canCorrectScore)
        : Boolean(match.scoreCapability?.canEditScore);
    },
    [detail?.matches],
  );
  const selectedResultMatch = detail?.matches?.find(
    (candidate) => candidate._id === selectedMatchId,
  );
  useEffect(() => {
    if (selectedMatchId && detail !== undefined && !canEditMatch(selectedMatchId)) {
      setSelectedMatchId(null);
    }
  }, [canEditMatch, detail, selectedMatchId]);

  // Derived lifecycle states
  const isStageDraft = Boolean(activeStage && ["draft", "configured"].includes(activeStage.status));

  const isStageReady = activeStage?.status === "ready";

  const isStagePublished = activeStage?.status === "published";

  const isStageActive = Boolean(
    activeStage && ["active", "completed"].includes(activeStage.status),
  );

  // Hybrid lock check
  const hasHybridLock = useMemo(() => {
    if (!activeStage || activeStage.order <= 1) return false;
    const previousStage = allStages.find((s) => s.order === activeStage.order - 1);
    return Boolean(previousStage && previousStage.status !== "completed");
  }, [activeStage, allStages]);

  const builder = useTournamentBracketBuilder({
    selectedId,
    activeStageId,
    detailRevision,
    detailLoading: detail === undefined,
    isStageDraft,
    hasHybridLock,
    tournamentStatus: detail?.tournament?.status,
    firstStagePublished: allStages[0]?.status === "published" && allStages[0]?._id === activeStageId,
    startWarnings: detail?.startReadiness?.warnings,
    onSelectStage,
  });
  const { builderError, setBuilderError, handleStageSwitch } = builder;

  // ── Loading states ──

  if (rows === undefined) {
    return (
      <div className="soft-card mx-auto max-w-2xl p-6 text-center text-sm text-[var(--ink-muted)]">
        Memuat tournament…
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <section className="soft-card border-dashed p-6 text-center">
          <Trophy className="mx-auto h-10 w-10 text-[var(--ink-muted)]" />
          <h2 className="mt-4 font-semibold">Belum ada tournament.</h2>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Buat tournament melalui Tournament Management.
          </p>
          <Button asChild className="mt-4">
            <Link to="/admin/tournaments">Kelola Tournament</Link>
          </Button>
        </section>
      </div>
    );
  }

  const selectedTeam = ((detail?.teamCandidates ?? []) as BracketTeamCandidate[]).find(
    (candidate) => candidate.participantId === selectedTeamId,
  );
  const selectedRosterTeam: TournamentRosterTeam | null = selectedTeam?.participantId
    ? {
        participantId: selectedTeam.participantId,
        name: selectedTeam.name,
        teamIdentity: selectedTeam.teamIdentity,
        roster: selectedTeam.roster?.flatMap((member) => {
          if (!member.playerId || !member.assignedRole || member.rankStars === undefined) return [];
          return [
            {
              playerId: member.playerId,
              displayName: member.displayName,
              nickname: member.nickname,
              primaryRole: member.primaryRole,
              secondaryRole: member.secondaryRole,
              rank: member.rank,
              rankStars: member.rankStars,
              assignedRole: member.assignedRole,
              fallbackUsed: member.fallbackUsed ?? false,
            },
          ];
        }),
      }
    : null;
  const participantNames = new Map<string, string>(
    (detail?.participants ?? []).map(
      (participant) =>
        [String(participant._id), String(participant.displayName)] as [string, string],
    ),
  );
  const handleEditMatch = (matchId: string) => {
    if (canEditMatch(matchId)) setSelectedMatchId(matchId);
  };
  const boardContext = {
    bracket,
    detail,
    activeStage,
    activeStageId,
    selectedTournament,
    stageConfig,
    onParticipantClick:
      selectedTournament?.participantMode === "team" ? setSelectedTeamId : undefined,
    onEditMatch: handleEditMatch,
    canEditMatch,
  };

  // ── Main render ──

  return (
    <div className="space-y-5">
      {/* Tournament cards — all tournaments */}
      <section className="soft-card p-4 sm:p-5">
        <h2 className="mb-3 font-semibold">Pilih tournament untuk membuat atau melihat bracket.</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((row: any) => {
            const stage = row.currentStage;
            const isSelected = row._id === selectedId;
            return (
              <button
                key={row._id}
                type="button"
                onClick={() => onSelectTournament(row._id, stage?._id ?? null)}
                className={`rounded-xl border p-4 text-left text-sm transition-colors ${
                  isSelected
                    ? "border-[var(--ink)] bg-[var(--surface-frame)]"
                    : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--ink-muted)]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="truncate font-semibold">{row.name}</span>
                  <Badge variant="outline" className="shrink-0">
                    {row.status}
                  </Badge>
                </div>
                <p className="mt-2 text-xs text-[var(--ink-muted)]">
                  Tournament Aktif · {row.participantCount} participant · {row.participantMode}
                </p>
                {stage && (
                  <p className="mt-1 text-xs text-[var(--ink-muted)]">
                    Stage {stage.order}: {stage.name} ({stage.status})
                  </p>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Selected tournament — stage selector + builder / board */}
      {selectedTournament && (
        <section className="soft-card p-4 sm:p-5">
          {/* Header */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-2">
              <span className="min-w-0 text-sm font-semibold leading-snug">
                {selectedTournament.name}
              </span>
              <Badge variant="outline" className="shrink-0">
                {selectedTournament.participantMode}
              </Badge>
              <Badge variant="outline" className="shrink-0">
                {selectedTournament.status}
              </Badge>
              {stageOptions.length > 1 && (
                <div className="flex max-w-full flex-wrap gap-1">
                  {stageOptions.map((s: any) => (
                    <button
                      key={s._id}
                      type="button"
                      onClick={() => handleStageSwitch(s._id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                        s._id === activeStageId
                          ? "bg-[var(--ink)] text-[var(--surface)]"
                          : "bg-[var(--surface-frame)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                      }`}
                    >
                      Stage {s.order}: {s.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="flex gap-2 self-start sm:shrink-0 sm:self-auto">
              <Button asChild variant="outline" size="sm">
                <Link
                  to="/admin/tournaments/$tournamentId"
                  params={{ tournamentId: selectedTournament._id }}
                  search={{ tab: "format" }}
                >
                  <Swords /> Format & Bracket
                </Link>
              </Button>
            </div>
          </div>

          {/* Loading detail */}
          {detail === undefined && selectedId && (
            <p className="mt-4 text-sm text-[var(--ink-muted)]">Memuat detail tournament…</p>
          )}

          {/* Builder error banner */}
          {builderError && (
            <div className="mt-4 rounded-lg border border-[var(--danger)] bg-[var(--danger)]/5 p-3 text-sm text-[var(--danger)]">
              {builderError}
              <button onClick={() => setBuilderError(null)} className="ml-2 underline">
                Tutup
              </button>
            </div>
          )}

          {/* Builder content */}
          {detail !== undefined && (
            <TournamentStageBuilder
              activeStage={activeStage}
              selectedTournament={selectedTournament}
              stageConfig={stageConfig}
              isStageDraft={isStageDraft}
              isStageReady={isStageReady}
              isStagePublished={isStagePublished}
              canActivateStage={detail?.tournament?.status === "ongoing" || access?.role === "superadmin" || access?.permissions?.includes("tournament_management") === true}
              isStageActive={isStageActive}
              hasHybridLock={hasHybridLock}
              bracketLoading={bracket === undefined}
              bracketMatchCount={bracket?.matches?.length ?? 0}
              bracketParticipantCount={bracket?.participants?.length ?? 0}
              renderActiveBoard={() => renderActiveBoard(boardContext)}
              renderRoundRobinWarning={(matchCount) =>
                renderRoundRobinWarning(boardContext, matchCount)
              }
              builder={builder}
            />
          )}
          {detail && activeStageId && (
            <TournamentSchedulePanel
              key={`${detail.tournament._id}-${activeStageId}`}
              data={detail}
              stageId={activeStageId}
            />
          )}
        </section>
      )}
      <TournamentTeamRosterDialog
        team={selectedRosterTeam}
        open={selectedTeamId !== null && selectedRosterTeam !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedTeamId(null);
        }}
      />
      {selectedResultMatch && (
        <TournamentMatchResultEditor
          match={selectedResultMatch as ResultEditorMatch}
          names={{
            a: participantNames.get(String(selectedResultMatch.participantAId)) ?? "TBD / BYE",
            b: participantNames.get(String(selectedResultMatch.participantBId)) ?? "TBD / BYE",
          }}
          history={detail?.matchHistory ?? []}
          timezoneLabel={detail?.room?.timezoneLabel}
          open={canEditMatch(selectedResultMatch._id)}
          onOpenChange={(open) => {
            if (!open) setSelectedMatchId(null);
          }}
        />
      )}
    </div>
  );
}
