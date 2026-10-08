import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useState } from "react";
import { toast } from "sonner";
import { extractErrorMessage } from "@/lib/errors";
import type { Room } from "@/lib/rooms";
import type {
  BalancedCompetitiveTeamGeneration,
  CompetitiveApplyPreview,
  CompetitiveSelectionPreviewRow,
  CompetitiveSelectionStatus,
} from "./types";

export function useCompetitiveRoomWorkflow(selectedRoom: Room | null, sessionToken: string | null) {
  const [competitiveTopN, setCompetitiveTopN] = useState(3);
  const [competitivePreviewRequested, setCompetitivePreviewRequested] = useState(false);
  const [competitiveSaving, setCompetitiveSaving] = useState(false);
  const [competitiveTeamCount, setCompetitiveTeamCount] = useState(2);
  const [competitiveTeamSize, setCompetitiveTeamSize] = useState(5);
  const [competitiveIncludeFlex, setCompetitiveIncludeFlex] = useState(true);
  const [competitiveIncludeWaitlist, setCompetitiveIncludeWaitlist] = useState(false);
  const [competitiveTeamSaving, setCompetitiveTeamSaving] = useState(false);
  const [competitiveApplySaving, setCompetitiveApplySaving] = useState(false);

  const competitivePreview = useQuery(
    anyApi.competitive_selection.previewByRoom,
    selectedRoom && sessionToken && competitivePreviewRequested
      ? {
          adminToken: sessionToken,
          roomCode: selectedRoom.roomCode,
          topNPerRole: competitiveTopN,
        }
      : "skip",
  ) as CompetitiveSelectionPreviewRow[] | undefined;
  const competitiveSaved = useQuery(
    anyApi.competitive_selection.getSavedSelectionByRoom,
    selectedRoom && sessionToken
      ? {
          adminToken: sessionToken,
          roomCode: selectedRoom.roomCode,
        }
      : "skip",
  ) as CompetitiveSelectionPreviewRow[] | undefined;
  const runCompetitiveSelection = useMutation(anyApi.competitive_selection.runSelectionByRoom);
  const resetCompetitiveSelection = useMutation(anyApi.competitive_selection.resetSelectionByRoom);
  const overrideCompetitiveSelection = useMutation(
    anyApi.competitive_selection.overridePlayerSelection,
  );
  const competitiveTeamGeneration = useQuery(
    anyApi.competitive_selection.getBalancedTeamsByRoom,
    selectedRoom && sessionToken
      ? {
          adminToken: sessionToken,
          roomCode: selectedRoom.roomCode,
        }
      : "skip",
  ) as BalancedCompetitiveTeamGeneration | null | undefined;
  const competitiveApplyPreview = useQuery(
    anyApi.competitive_selection.getApplyPreviewByRoom,
    selectedRoom && sessionToken
      ? {
          adminToken: sessionToken,
          roomCode: selectedRoom.roomCode,
        }
      : "skip",
  ) as CompetitiveApplyPreview | undefined;
  const generateCompetitiveTeams = useMutation(
    anyApi.competitive_selection.generateBalancedTeamsByRoom,
  );
  const resetCompetitiveTeams = useMutation(anyApi.competitive_selection.resetBalancedTeamsByRoom);
  const applyCompetitiveTeams = useMutation(anyApi.competitive_selection.applyBalancedTeamsToSplit);

  async function runSavedCompetitiveSelection() {
    if (!selectedRoom || !sessionToken) return;
    setCompetitiveSaving(true);
    try {
      await runCompetitiveSelection({
        adminToken: sessionToken,
        roomCode: selectedRoom.roomCode,
        topNPerRole: competitiveTopN,
      });
      setCompetitivePreviewRequested(true);
      toast.success("Seleksi kompetitif tersimpan.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal menyimpan seleksi."));
    } finally {
      setCompetitiveSaving(false);
    }
  }

  async function resetSavedCompetitiveSelection() {
    if (!selectedRoom || !sessionToken) return;
    setCompetitiveSaving(true);
    try {
      await resetCompetitiveSelection({
        adminToken: sessionToken,
        roomCode: selectedRoom.roomCode,
      });
      toast.success("Seleksi kompetitif direset.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal reset seleksi."));
    } finally {
      setCompetitiveSaving(false);
    }
  }

  async function overrideSavedCompetitiveSelection(
    playerId: string,
    selectionStatus: CompetitiveSelectionStatus,
    resetOverride = false,
  ) {
    if (!selectedRoom || !sessionToken) return;
    try {
      await overrideCompetitiveSelection({
        adminToken: sessionToken,
        roomCode: selectedRoom.roomCode,
        playerId,
        selectionStatus,
        resetOverride,
      });
      toast.success(resetOverride ? "Override direset." : "Status seleksi diubah.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal override seleksi."));
    }
  }

  async function generateSavedCompetitiveTeams() {
    if (!selectedRoom || !sessionToken) return;
    setCompetitiveTeamSaving(true);
    try {
      await generateCompetitiveTeams({
        adminToken: sessionToken,
        roomCode: selectedRoom.roomCode,
        teamCount: competitiveTeamCount,
        teamSize: competitiveTeamSize,
        includeFlex: competitiveIncludeFlex,
        includeWaitlist: competitiveIncludeWaitlist,
      });
      toast.success("Team kompetitif tersimpan.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal generate team kompetitif."));
    } finally {
      setCompetitiveTeamSaving(false);
    }
  }

  async function resetSavedCompetitiveTeams() {
    if (!selectedRoom || !sessionToken) return;
    setCompetitiveTeamSaving(true);
    try {
      await resetCompetitiveTeams({
        adminToken: sessionToken,
        roomCode: selectedRoom.roomCode,
      });
      toast.success("Team kompetitif direset.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal reset team kompetitif."));
    } finally {
      setCompetitiveTeamSaving(false);
    }
  }

  async function applySavedCompetitiveTeamsToSplit() {
    if (!selectedRoom || !sessionToken) return;
    const confirmed = window.confirm(
      "Tindakan ini akan mengganti Hasil Split Team utama untuk room ini dengan Team Kompetitif yang sedang aktif.",
    );
    if (!confirmed) return;

    setCompetitiveApplySaving(true);
    try {
      const result = (await applyCompetitiveTeams({
        adminToken: sessionToken,
        roomCode: selectedRoom.roomCode,
        confirmReplaceExisting: true,
      })) as {
        appliedPlayerCount: number;
        clearedPreviousAssignmentCount: number;
        teamCount: number;
        warnings: string[];
        appliedAt: number;
      };
      toast.success(
        `Team kompetitif diterapkan: ${result.appliedPlayerCount} player, ${result.teamCount} team.`,
      );
      if (result.warnings.length > 0) {
        toast.warning(result.warnings.join(" "));
      }
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal menerapkan team kompetitif."));
    } finally {
      setCompetitiveApplySaving(false);
    }
  }

  return {
    competitiveTopN,
    setCompetitiveTopN,
    competitivePreviewRequested,
    setCompetitivePreviewRequested,
    competitiveSaving,
    competitiveTeamCount,
    setCompetitiveTeamCount,
    competitiveTeamSize,
    setCompetitiveTeamSize,
    competitiveIncludeFlex,
    setCompetitiveIncludeFlex,
    competitiveIncludeWaitlist,
    setCompetitiveIncludeWaitlist,
    competitiveTeamSaving,
    competitiveApplySaving,
    competitivePreview,
    competitiveSaved,
    competitiveTeamGeneration,
    competitiveApplyPreview,
    runSavedCompetitiveSelection,
    resetSavedCompetitiveSelection,
    overrideSavedCompetitiveSelection,
    generateSavedCompetitiveTeams,
    resetSavedCompetitiveTeams,
    applySavedCompetitiveTeamsToSplit,
  };
}
