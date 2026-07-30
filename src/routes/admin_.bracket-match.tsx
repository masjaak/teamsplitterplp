import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Trophy, Swords, AlertCircle, RefreshCw, Eye, FileCheck } from "lucide-react";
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
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { BracketBoardView } from "@/components/bracket/BracketBoardView";
import { getAdminToken } from "@/lib/admin-auth";
import { extractErrorMessage } from "@/lib/errors";
import {
  previewTournamentStage,
  applyTournamentStage,
  publishTournamentStage,
} from "@/lib/tournaments";
import {
  tournamentMatchesToBracketRows,
  tournamentParticipantsToPlayers,
} from "@/lib/tournament-bridge";

type SourceMode = "tournament" | "legacy";

export const Route = createFileRoute("/admin_/bracket-match")({
  head: () => ({ meta: [{ title: "Bracket Match — Admin" }] }),
  component: AdminBracketMatchRoute,
});

function AdminBracketMatchRoute() {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return getAdminToken() !== null;
  });
  useEffect(() => {
    const recheck = () => setUnlocked(getAdminToken() !== null);
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, []);
  if (!unlocked)
    return <AdminLoginGate pageTitle="Bracket Match" onUnlock={() => setUnlocked(true)} />;
  return <BracketMatchContent />;
}

function BracketMatchContent() {
  const adminToken = getAdminToken() ?? "";
  const [source, setSource] = useState<SourceMode>("tournament");
  const rows = useQuery(anyApi.tournaments.list, { adminToken }) as any[] | undefined;
  const rooms = useQuery(anyApi.rooms.listRooms) as any[] | undefined;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedStageId, setSelectedStageId] = useState<string | null>(null);
  const [legacyRoomCode, setLegacyRoomCode] = useState<string | null>(null);

  const selectedTournament = useMemo(
    () => rows?.find((r: any) => r._id === selectedId) ?? null,
    [rows, selectedId],
  );

  const bracket = useQuery(
    anyApi.tournaments.getPublishedBracket,
    selectedTournament && selectedStageId
      ? { tournamentId: selectedTournament._id, stageId: selectedStageId }
      : "skip",
  ) as any;

  function handleSourceChange(newSource: string) {
    if (newSource === "legacy") {
      setSource("legacy");
      setSelectedId(null);
      setSelectedStageId(null);
    } else {
      setSource("tournament");
      setLegacyRoomCode(null);
    }
  }

  function handleTournamentSelect(id: string, stageId: string | null) {
    setSelectedId(id);
    setSelectedStageId(stageId);
  }

  return (
    <AdminShell currentPath="/admin/bracket-match">
      <div className="mx-auto max-w-6xl space-y-5">
        <section className="soft-card p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-semibold">Sumber Bracket</h2>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">
                Pilih sumber bracket yang akan dikelola.
              </p>
            </div>
            <SoftSelect
              value={source}
              onValueChange={handleSourceChange}
              className="min-w-[200px]"
            >
              <SoftSelectItem value="tournament">Tournament Management</SoftSelectItem>
              <SoftSelectItem value="legacy">Legacy Bracket</SoftSelectItem>
            </SoftSelect>
          </div>
        </section>

        {source === "tournament" && (
          <TournamentPanel
            rows={rows}
            selectedId={selectedId}
            selectedStageId={selectedStageId}
            selectedTournament={selectedTournament}
            bracket={bracket}
            onSelectTournament={handleTournamentSelect}
            onSelectStage={setSelectedStageId}
          />
        )}

        {source === "legacy" && (
          <LegacyPanel
            rooms={rooms}
            legacyRoomCode={legacyRoomCode}
            onSelectRoom={setLegacyRoomCode}
          />
        )}
      </div>
    </AdminShell>
  );
}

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

function TournamentPanel({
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
  const [confirmGenerateOpen, setConfirmGenerateOpen] = useState(false);
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false);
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
  const activeStage = stageOptions.find((s: any) => s._id === selectedStageId) ?? stageOptions[0] ?? null;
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
  const isStageActive = activeStage && ["published", "active", "completed"].includes(activeStage.status);

  // Hybrid lock check
  const hasHybridLock = useMemo(() => {
    if (!activeStage || activeStage.order <= 1) return false;
    const previousStage = allStages.find((s: any) => s.order === activeStage.order - 1);
    return previousStage && previousStage.status !== "completed";
  }, [activeStage, allStages]);

  const isPreviewValid = preview && !preview.error;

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

  async function handlePublish() {
    if (!selectedId || !activeStageId) return;
    setPublishing(true);
    setBuilderError(null);
    try {
      await publishTournamentStage(selectedId, activeStageId, detailRevision);
      setConfirmPublishOpen(false);
      toast.success("Stage berhasil dipublikasikan.");
    } catch (err) {
      setBuilderError(extractErrorMessage(err, "Gagal publish stage."));
    } finally {
      setPublishing(false);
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
          <span className="font-medium">Format:</span> {formatMap[activeStage.type] ?? activeStage.type}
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

  function renderActiveBoard() {
    const bracketMatches = bracket?.matches ?? [];
    const bracketParticipants = bracket?.participants ?? [];
    if (bracket === undefined) {
      return <p className="text-sm text-[var(--ink-muted)]">Memuat bracket…</p>;
    }
    return (
      <div className="mt-4">
        <div className="mb-3 flex items-center gap-3 text-xs text-[var(--ink-muted)]">
          <span>{bracketParticipants.length} participant</span>
          <span>·</span>
          <span>{bracketMatches.length} match</span>
          <span>·</span>
          <span>{selectedTournament.participantMode}</span>
        </div>
        <BracketBoardView
          matches={tournamentMatchesToBracketRows(
            bracketMatches,
            new Map(
              bracketParticipants.map((p: any) => [p.participantId, p.displayName]),
            ),
          )}
          players={tournamentParticipantsToPlayers(bracketParticipants)}
          mode="public"
        />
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
            {selectedTournament.participantCount} participant ·{" "}
            {selectedTournament.participantMode}
            {selectedTournament.participantMode === "individual" && (
              <span> · Individual player slot</span>
            )}
          </div>

          {!isPreviewValid && (
            <Button onClick={handlePreview} disabled={previewLoading}>
              <Eye /> Preview Struktur
            </Button>
          )}

          {isPreviewValid && (
            <>
              {renderPreviewResult()}
              <div className="flex gap-2">
                <Button
                  onClick={() => setConfirmGenerateOpen(true)}
                  disabled={generating}
                >
                  <FileCheck /> Generate Stage
                </Button>
                <Button variant="outline" onClick={handlePreview} disabled={previewLoading}>
                  <RefreshCw /> Preview Ulang
                </Button>
              </div>

              <AlertDialog open={confirmGenerateOpen} onOpenChange={setConfirmGenerateOpen}>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Generate Stage</AlertDialogTitle>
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

    // Ready — show generated board + Publish
    if (isStageReady) {
      return (
        <div className="mt-4 space-y-4">
          {bracket === undefined ? (
            <p className="text-sm text-[var(--ink-muted)]">Memuat bracket…</p>
          ) : (
            <>
              {renderActiveBoard()}
              <div className="flex gap-2">
                <Button
                  onClick={() => setConfirmPublishOpen(true)}
                  disabled={publishing}
                >
                  <FileCheck /> Publish{" "}
                  {activeStage.type === "round_robin" ? "Jadwal Stage" : "Bracket"}
                </Button>
              </div>

              <AlertDialog open={confirmPublishOpen} onOpenChange={setConfirmPublishOpen}>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Publish Stage</AlertDialogTitle>
                    <AlertDialogDescription>
                      Stage {activeStage.order}: {activeStage.name} ·{" "}
                      {bracket?.matches?.length ?? 0} match ·{" "}
                      {bracket?.participants?.length ?? 0} participant
                      <br />
                      Match akan terlihat oleh publik.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Batal</AlertDialogCancel>
                    <AlertDialogAction onClick={handlePublish} disabled={publishing}>
                      Ya, Publish
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </>
          )}
        </div>
      );
    }

    // Published/active/completed — show board
    if (isStageActive) {
      return <div className="mt-4">{renderActiveBoard()}</div>;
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
                  {row.room?.title ?? "—"} · {row.participantCount} participant ·{" "}
                  {row.participantMode}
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
              <button
                onClick={() => setBuilderError(null)}
                className="ml-2 underline"
              >
                Tutup
              </button>
            </div>
          )}

          {/* Builder content */}
          {detail !== undefined && (
            <div className="mt-4">{renderBuilderContent()}</div>
          )}
        </section>
      )}
    </div>
  );
}

function LegacyPanel({
  rooms,
  legacyRoomCode,
  onSelectRoom,
}: {
  rooms: any[] | undefined;
  legacyRoomCode: string | null;
  onSelectRoom: (code: string | null) => void;
}) {
  const availableRooms = useMemo(() => {
    if (!rooms) return [];
    return rooms
      .filter((r: any) => r.status !== "archived")
      .sort((a: any, b: any) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  }, [rooms]);

  if (rooms === undefined) {
    return (
      <div className="soft-card mx-auto max-w-2xl p-6 text-center text-sm text-[var(--ink-muted)]">
        Memuat room…
      </div>
    );
  }

  if (availableRooms.length === 0) {
    return (
      <section className="soft-card border-dashed p-6 text-center">
        <Trophy className="mx-auto h-10 w-10 text-[var(--ink-muted)]" />
        <h2 className="mt-4 font-semibold">Belum ada room yang tersedia.</h2>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          Legacy bracket membutuhkan room dengan pemain terdaftar.
        </p>
        <Button asChild className="mt-4">
          <Link to="/admin">Ke Admin Dashboard</Link>
        </Button>
      </section>
    );
  }

  return (
    <section className="soft-card p-4 sm:p-5">
      <h2 className="mb-3 font-semibold">Pilih room untuk membuka Legacy Bracket.</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {availableRooms.map((room: any) => {
          const isSelected = room.roomCode === legacyRoomCode;
          return (
            <button
              key={room._id}
              type="button"
              onClick={() => onSelectRoom(room.roomCode)}
              className={`rounded-xl border p-4 text-left text-sm transition-colors ${
                isSelected
                  ? "border-[var(--ink)] bg-[var(--surface-frame)]"
                  : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--ink-muted)]"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="truncate font-semibold">{room.title}</span>
                <Badge variant="outline" className="shrink-0">
                  {room.status}
                </Badge>
              </div>
              <p className="mt-2 text-xs text-[var(--ink-muted)]">
                {room.maxPlayers} player max · {room.roomCode}
              </p>
            </button>
          );
        })}
      </div>
      {legacyRoomCode && (
        <div className="mt-5 border-t border-[var(--line)] pt-5 text-center">
          <p className="mb-3 text-sm text-[var(--ink-muted)]">
            Buka halaman Legacy Bracket untuk mengelola bracket room <strong>{legacyRoomCode}</strong>.
          </p>
          <Button asChild>
            <Link to="/admin/bracket/$roomCode" params={{ roomCode: legacyRoomCode }}>
              <Trophy /> Buka Legacy Bracket
            </Link>
          </Button>
        </div>
      )}
    </section>
  );
}
