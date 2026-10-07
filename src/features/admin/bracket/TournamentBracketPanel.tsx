import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Trophy, Swords, AlertCircle, RefreshCw, FileCheck, Play } from "lucide-react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getAdminToken } from "@/lib/admin-auth";
import { extractErrorMessage } from "@/lib/errors";
import {
  previewTournamentStage,
  applyTournamentStage,
  publishTournamentStage,
  startTournamentStage,
} from "@/lib/tournaments";
import { renderActiveBoard, renderRoundRobinWarning } from "./TournamentBracketBoard";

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

  // Builder state
  const [preview, setPreview] = useState<any>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [activating, setActivating] = useState(false);
  const [confirmGenerateOpen, setConfirmGenerateOpen] = useState(false);
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false);
  const [publishMode, setPublishMode] = useState<"activate" | "publishOnly">("activate");
  const [builderError, setBuilderError] = useState<string | null>(null);

  // Full tournament detail for builder
  const detail = useQuery(
    anyApi.tournaments.getAdmin,
    selectedId ? { adminToken, tournamentId: selectedId } : "skip",
  ) as any;

  const allStages = detail?.stages ?? [];
  const allParticipants = detail?.participants ?? [];
  const detailRevision = detail?.tournament?.revision ?? 0;

  const stageOptions = allStages.filter((s: any) =>
    ["draft", "configured", "ready", "published", "active", "completed"].includes(s.status),
  );
  const activeStage =
    stageOptions.find((s: any) => s._id === selectedStageId) ?? stageOptions[0] ?? null;
  const activeStageId = activeStage?._id ?? null;

  // Sync selectedStageId to first available stage on tournament change
  useEffect(() => {
    if (selectedId && activeStage && !selectedStageId) {
      onSelectStage(activeStage._id);
    }
  }, [selectedId, activeStage?._id]);

  const stageConfig = useMemo(() => {
    if (!activeStage?.config) return null;
    try {
      return JSON.parse(activeStage.config);
    } catch {
      return null;
    }
  }, [activeStage?.config]);

  // Derived lifecycle states
  const isStageDraft = activeStage && ["draft", "configured"].includes(activeStage.status);

  const isStageReady = activeStage?.status === "ready";

  const isStagePublished = activeStage?.status === "published";

  const isStageActive = activeStage && ["active", "completed"].includes(activeStage.status);

  // Hybrid lock check
  const hasHybridLock = useMemo(() => {
    if (!activeStage || activeStage.order <= 1) return false;
    const previousStage = allStages.find((s: any) => s.order === activeStage.order - 1);
    return previousStage && previousStage.status !== "completed";
  }, [activeStage, allStages]);

  const isPreviewValid = preview && !preview.error;

  // Automatic preview — runs debounced whenever a draft/configured stage is
  // selected. Non-mutating; keeps Preview out of the mandatory path.
  useEffect(() => {
    if (!isStageDraft || hasHybridLock || !selectedId || !activeStageId || detail === undefined) {
      setPreviewLoading(false);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    const timer = setTimeout(async () => {
      try {
        const result = await previewTournamentStage({
          tournamentId: selectedId,
          stageId: activeStageId,
          expectedRevision: detailRevision,
        });
        if (!cancelled) {
          setPreview(result);
          setBuilderError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setPreview(null);
          setBuilderError(extractErrorMessage(err, "Preview sementara gagal dimuat."));
        }
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    selectedId,
    activeStageId,
    detailRevision,
    isStageDraft,
    hasHybridLock,
    detail === undefined,
  ]);

  // ── Builder actions ──

  async function handlePreview() {
    if (!selectedId || !activeStageId) return;
    setPreviewLoading(true);
    setBuilderError(null);
    try {
      const result = await previewTournamentStage({
        tournamentId: selectedId,
        stageId: activeStageId,
        expectedRevision: detailRevision,
      });
      setPreview(result);
    } catch (err) {
      setBuilderError(extractErrorMessage(err, "Gagal membuat preview."));
    } finally {
      setPreviewLoading(false);
    }
  }

  async function generateCurrentStage() {
    if (!selectedId || !activeStageId || !isPreviewValid) return;
    setGenerating(true);
    setBuilderError(null);
    try {
      await applyTournamentStage({
        tournamentId: selectedId,
        stageId: activeStageId,
        expectedRevision: preview.revision,
        previewToken: preview.previewToken,
      });
      setPreview(null);
      setConfirmGenerateOpen(false);
      toast.success("Stage berhasil digenerate.");
    } catch (err) {
      setBuilderError(extractErrorMessage(err, "Gagal generate stage."));
    } finally {
      setGenerating(false);
    }
  }

  async function handlePublish(mode: "activate" | "publishOnly") {
    if (!selectedId || !activeStageId) return;
    setPublishing(true);
    setBuilderError(null);
    try {
      await publishTournamentStage(selectedId, activeStageId, detailRevision);
      setConfirmPublishOpen(false);
      if (mode === "activate") {
        try {
          await startTournamentStage(selectedId, activeStageId);
          toast.success("Stage berhasil dipublikasikan dan diaktifkan.");
        } catch {
          toast.success(
            "Stage berhasil dipublikasikan. Aktifkan Stage untuk memulai pertandingan.",
          );
        }
      } else {
        toast.success("Stage berhasil dipublikasikan.");
      }
    } catch (err) {
      setBuilderError(extractErrorMessage(err, "Gagal publish stage."));
    } finally {
      setPublishing(false);
    }
  }

  async function handleActivateStage() {
    if (!selectedId || !activeStageId) return;
    setActivating(true);
    setBuilderError(null);
    try {
      await startTournamentStage(selectedId, activeStageId);
      toast.success("Stage berhasil diaktifkan.");
    } catch (err) {
      setBuilderError(extractErrorMessage(err, "Gagal mengaktifkan stage."));
    } finally {
      setActivating(false);
    }
  }

  function handleStageSwitch(stageId: string) {
    onSelectStage(stageId);
    setPreview(null);
    setBuilderError(null);
  }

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

  const boardContext = { bracket, detail, activeStage, activeStageId, selectedTournament, stageConfig };

  // ── Inline sub-renderers ──

  function renderConfigSummary() {
    if (!stageConfig) return null;
    const formatMap: Record<string, string> = {
      round_robin: "Round Robin",
      single_elimination: "Single Elimination",
      double_elimination: "Double Elimination",
    };
    return (
      <div className="rounded-lg border border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm space-y-1">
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
        {stageConfig.groupCount > 1 && (
          <p>
            <span className="font-medium">Group:</span> {stageConfig.groupCount}
          </p>
        )}
        {stageConfig.topN != null && stageConfig.topN > 0 && (
          <p>
            <span className="font-medium">Top N:</span> {stageConfig.topN}
          </p>
        )}
      </div>
    );
  }

  function previewErrorNode() {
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
    if (!isPreviewValid) return null;
    const matchCount = preview.matches?.length ?? 0;
    const byeCount = preview.byeCount ?? 0;
    const participantCount = preview.participantCount ?? 0;
    return (
      <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-4 text-sm space-y-2">
        <p>
          <span className="font-medium">Preview valid.</span> Stage siap digenerate.
        </p>
        <p>Peserta: {participantCount}</p>
        <p>Pertandingan: {matchCount}</p>
        {byeCount > 0 && <p>BYE: {byeCount}</p>}
        {preview.warnings?.length > 0 && (
          <div className="mt-2 text-[var(--warning)]">
            {preview.warnings.map((w: string) => (
              <p key={w}>⚠ {w}</p>
            ))}
          </div>
        )}
      </div>
    );
  }

  function renderBuilderContent() {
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

    // Hybrid lock
    if (hasHybridLock) {
      return (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-[var(--ink-muted)]">
            Stage ini menunggu hasil dan qualifier dari stage sebelumnya.
          </p>
        </div>
      );
    }

    // Draft/configured — builder mode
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

          {previewErrorNode()}

          {isPreviewValid && (
            <>
              {renderRoundRobinWarning(boardContext, preview.matches?.length ?? 0)}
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

    // Ready — show generated board + Publish & Aktifkan
    if (isStageReady) {
      return (
        <div className="mt-4 space-y-4">
          {bracket === undefined ? (
            <p className="text-sm text-[var(--ink-muted)]">Memuat bracket…</p>
          ) : (
            <>
              {renderRoundRobinWarning(boardContext, bracket.matches?.length ?? 0)}
              {renderActiveBoard(boardContext)}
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
                      Stage {activeStage.order}: {activeStage.name} ·{" "}
                      {bracket?.matches?.length ?? 0} match · {bracket?.participants?.length ?? 0}{" "}
                      participant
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

    // Published — board + activation recovery
    if (isStagePublished) {
      return (
        <div className="mt-4 space-y-4">
          {renderActiveBoard(boardContext)}
          <div className="flex gap-2">
            <Button onClick={handleActivateStage} disabled={activating}>
              <Play /> Aktifkan Stage
            </Button>
          </div>
        </div>
      );
    }

    // Active/completed — show board
    if (isStageActive) {
      return <div className="mt-4">{renderActiveBoard(boardContext)}</div>;
    }

    return null;
  }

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
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold">{selectedTournament.name}</span>
              <Badge variant="outline" className="shrink-0">
                {selectedTournament.participantMode}
              </Badge>
              <Badge variant="outline" className="shrink-0">
                {selectedTournament.status}
              </Badge>
              {stageOptions.length > 1 && (
                <div className="flex gap-1">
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
            <div className="flex gap-2">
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
          {detail !== undefined && <div className="mt-4">{renderBuilderContent()}</div>}
        </section>
      )}
    </div>
  );
}
