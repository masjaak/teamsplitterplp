import { AlertCircle, FileCheck, Play, RefreshCw } from "lucide-react";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { useTournamentBracketBuilder } from "./useTournamentBracketBuilder";

type Stage = { _id: string; order: number; name: string; type: string; status: string };
type TournamentSummary = {
  _id: string;
  name: string;
  participantCount: number;
  participantMode: string;
};
type StageConfigSummary = { bestOf?: number; groupCount?: number; topN?: number };
type Props = {
  activeStage: Stage | null;
  selectedTournament: TournamentSummary;
  stageConfig: StageConfigSummary | null;
  isStageDraft: boolean;
  isStageReady: boolean;
  isStagePublished: boolean;
  canActivateStage: boolean;
  isStageActive: boolean;
  hasHybridLock: boolean;
  bracketLoading: boolean;
  bracketMatchCount: number;
  bracketParticipantCount: number;
  renderActiveBoard: () => ReactNode;
  renderRoundRobinWarning: (matchCount: number) => ReactNode;
  builder: ReturnType<typeof useTournamentBracketBuilder>;
};

export function TournamentStageBuilder({
  activeStage,
  selectedTournament,
  stageConfig,
  isStageDraft,
  isStageReady,
  isStagePublished,
  canActivateStage,
  isStageActive,
  hasHybridLock,
  bracketLoading,
  bracketMatchCount,
  bracketParticipantCount,
  renderActiveBoard,
  renderRoundRobinWarning,
  builder,
}: Props) {
  const {
    preview,
    previewLoading,
    generating,
    publishing,
    activating,
    confirmGenerateOpen,
    setConfirmGenerateOpen,
    confirmPublishOpen,
    setConfirmPublishOpen,
    publishMode,
    setPublishMode,
    builderError,
    isPreviewValid,
    handlePreview,
    generateCurrentStage,
    handlePublish,
    handleActivateStage,
  } = builder;

  function renderConfigSummary() {
    if (!stageConfig || !activeStage) return null;
    const formatMap: Record<string, string> = {
      round_robin: "Round Robin",
      single_elimination: "Single Elimination",
      double_elimination: "Double Elimination",
    };
    return (
      <div className="space-y-1 rounded-lg border border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm">
        <p>
          <span className="font-medium">Format:</span>{" "}
          {formatMap[activeStage.type] ?? activeStage.type}
        </p>
        <p>
          <span className="font-medium">Stage:</span> {activeStage.order}. {activeStage.name}
        </p>
        <p>
          <span className="font-medium">Best of:</span> {stageConfig.bestOf ?? "—"}
        </p>
        {stageConfig.groupCount && stageConfig.groupCount > 1 && (
          <p>
            <span className="font-medium">Group:</span> {stageConfig.groupCount}
          </p>
        )}
        {stageConfig.topN && stageConfig.topN > 0 && (
          <p>
            <span className="font-medium">Top N:</span> {stageConfig.topN}
          </p>
        )}
      </div>
    );
  }

  function renderPreviewError() {
    if (isPreviewValid) return null;
    return (
      <div className="space-y-2">
        {preview?.error ? (
          <div className="flex items-start gap-2 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger)]/10 p-3 text-sm">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-medium">Preview tidak valid.</p>
              <p className="text-[var(--ink-muted)]">{preview.error}</p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3 text-sm">
            {builderError && <p className="text-[var(--danger)]">{builderError}</p>}
            {!builderError && (
              <p className="text-[var(--ink-muted)]">Preview otomatis sedang dimuat…</p>
            )}
            <Button variant="outline" size="sm" onClick={handlePreview} disabled={previewLoading}>
              <RefreshCw /> Refresh Preview
            </Button>
          </div>
        )}
      </div>
    );
  }

  function renderPreviewResult() {
    if (!preview || preview.error) return null;
    const matchCount = preview.matches?.length ?? 0;
    const byeCount = preview.byeCount ?? 0;
    const participantCount = preview.participantCount ?? 0;
    const warnings = preview.warnings ?? [];
    return (
      <div className="space-y-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] p-4 text-sm">
        <p>
          <span className="font-medium">Preview valid.</span> Stage siap digenerate.
        </p>
        <p>Peserta: {participantCount}</p>
        <p>Pertandingan: {matchCount}</p>
        {byeCount > 0 && <p>BYE: {byeCount}</p>}
        {warnings.length > 0 && (
          <div className="mt-2 text-[var(--warning)]">
            {warnings.map((warning) => (
              <p key={warning}>⚠ {warning}</p>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (!activeStage) {
    return (
      <div className="mt-4 space-y-3">
        <p className="text-sm text-[var(--ink-muted)]">
          Stage ini belum memiliki konfigurasi yang siap dibuat.
        </p>
        <Button asChild size="sm">
          <Link
            to="/admin/tournaments/$tournamentId"
            params={{ tournamentId: selectedTournament._id }}
            search={{ tab: "format" }}
          >
            Buka Format & Bracket
          </Link>
        </Button>
      </div>
    );
  }

  if (hasHybridLock) {
    return (
      <div className="mt-4 space-y-3">
        <p className="text-sm text-[var(--ink-muted)]">
          Stage ini menunggu hasil dan qualifier dari stage sebelumnya.
        </p>
      </div>
    );
  }

  if (isStageDraft) {
    return (
      <div className="mt-4 space-y-4">
        {renderConfigSummary()}
        <div className="text-sm text-[var(--ink-muted)]">
          {selectedTournament.participantCount} participant · {selectedTournament.participantMode}
          {selectedTournament.participantMode === "individual" && (
            <span> · Individual player slot</span>
          )}
        </div>
        {renderPreviewError()}
        {isPreviewValid && preview && (
          <>
            {renderRoundRobinWarning(preview.matches?.length ?? 0)}
            {renderPreviewResult()}
            <div className="flex gap-2">
              <Button onClick={() => setConfirmGenerateOpen(true)} disabled={generating}>
                <FileCheck /> Generate Struktur
              </Button>
              <Button variant="outline" onClick={handlePreview} disabled={previewLoading}>
                <RefreshCw /> Refresh Preview
              </Button>
            </div>
            <AlertDialog open={confirmGenerateOpen} onOpenChange={setConfirmGenerateOpen}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Generate Struktur</AlertDialogTitle>
                  <AlertDialogDescription>
                    Tournament: {selectedTournament.name} · Stage {activeStage.order}:{" "}
                    {activeStage.name}
                    <br />
                    Mode: {selectedTournament.participantMode} · Match:{" "}
                    {preview.matches?.length ?? 0} · BYE: {preview.byeCount ?? 0}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Batal</AlertDialogCancel>
                  <AlertDialogAction onClick={generateCurrentStage} disabled={generating}>
                    Ya, Generate
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </>
        )}
      </div>
    );
  }

  if (isStageReady) {
    return (
      <div className="mt-4 space-y-4">
        {bracketLoading ? (
          <p className="text-sm text-[var(--ink-muted)]">Memuat bracket…</p>
        ) : (
          <>
            {renderRoundRobinWarning(bracketMatchCount)}
            {renderActiveBoard()}
            <div className="flex gap-2">
              <Button
                onClick={() => {
                  setPublishMode("activate");
                  setConfirmPublishOpen(true);
                }}
                disabled={publishing}
              >
                <Play /> Publish & Aktifkan
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setPublishMode("publishOnly");
                  setConfirmPublishOpen(true);
                }}
                disabled={publishing}
              >
                <FileCheck /> Publish Saja
              </Button>
            </div>
            <AlertDialog open={confirmPublishOpen} onOpenChange={setConfirmPublishOpen}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    {publishMode === "activate" ? "Publish & Aktifkan Stage" : "Publish Stage"}
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    Stage {activeStage.order}: {activeStage.name} · {bracketMatchCount} match ·{" "}
                    {bracketParticipantCount} participant
                    <br />
                    {publishMode === "activate"
                      ? "Match akan terlihat oleh publik dan stage langsung aktif untuk pertandingan."
                      : "Match akan terlihat oleh publik. Aktifkan stage nanti untuk mulai pertandingan."}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Batal</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={() => handlePublish(publishMode)}
                    disabled={publishing}
                  >
                    {publishing ? "Memproses…" : "Ya, Lanjutkan"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </>
        )}
      </div>
    );
  }

  if (isStagePublished) {
    return (
      <div className="mt-4 space-y-4">
        {renderActiveBoard()}
        <div className="flex gap-2">
          <Button onClick={handleActivateStage} disabled={activating || !canActivateStage}>
            <Play /> Aktifkan Stage
          </Button>
        </div>
      </div>
    );
  }

  if (isStageActive) return <div className="mt-4">{renderActiveBoard()}</div>;
  return null;
}
