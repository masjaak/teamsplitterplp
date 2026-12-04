import { useEffect, useState } from "react";
import { toast } from "sonner";
import { extractErrorMessage } from "@/lib/errors";
import {
  previewTournamentStage,
  applyTournamentStage,
  publishTournamentStage,
  startTournamentStage,
  transitionTournament,
} from "@/lib/tournaments";

type TournamentStagePreview = Awaited<ReturnType<typeof previewTournamentStage>> & {
  error?: string;
  warnings?: string[];
};

export function useTournamentBracketBuilder({
  selectedId,
  activeStageId,
  detailRevision,
  detailLoading,
  isStageDraft,
  hasHybridLock,
  tournamentStatus,
  firstStagePublished,
  startWarnings,
  onSelectStage,
}: {
  selectedId: string | null;
  activeStageId: string | null;
  detailRevision: number;
  detailLoading: boolean;
  isStageDraft: boolean;
  hasHybridLock: boolean;
  tournamentStatus?: string;
  firstStagePublished?: boolean;
  startWarnings?: string[];
  onSelectStage: (id: string | null) => void;
}) {
  // Builder state
  const [preview, setPreview] = useState<TournamentStagePreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [activating, setActivating] = useState(false);
  const [confirmGenerateOpen, setConfirmGenerateOpen] = useState(false);
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false);
  const [publishMode, setPublishMode] = useState<"activate" | "publishOnly">("activate");
  const [builderError, setBuilderError] = useState<string | null>(null);

  const isPreviewValid = Boolean(preview && !preview.error);

  // Automatic preview — runs debounced whenever a draft/configured stage is
  // selected. Non-mutating; keeps Preview out of the mandatory path.
  useEffect(() => {
    if (!isStageDraft || hasHybridLock || !selectedId || !activeStageId || detailLoading) {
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
  }, [selectedId, activeStageId, detailRevision, isStageDraft, hasHybridLock, detailLoading]);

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
    if (!selectedId || !activeStageId || !preview || preview.error) return;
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
      if (tournamentStatus === "registration_closed" && firstStagePublished) {
        const confirmEarlyStart = Boolean(startWarnings?.length);
        if (confirmEarlyStart && !window.confirm(startWarnings![0])) return;
        await transitionTournament(selectedId, "mark_ready");
        await transitionTournament(selectedId, "start", confirmEarlyStart);
      } else if (tournamentStatus === "ready" && firstStagePublished) {
        const confirmEarlyStart = Boolean(startWarnings?.length);
        if (confirmEarlyStart && !window.confirm(startWarnings![0])) return;
        await transitionTournament(selectedId, "start", confirmEarlyStart);
      } else {
        await startTournamentStage(selectedId, activeStageId);
      }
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

  return {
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
    setBuilderError,
    isPreviewValid,
    handlePreview,
    generateCurrentStage,
    handlePublish,
    handleActivateStage,
    handleStageSwitch,
  };
}
