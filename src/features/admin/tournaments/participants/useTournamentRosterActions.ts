import { useEffect, useState } from "react";
import { shuffleWithinRoles } from "./random-teams";
import { toast } from "sonner";
import { extractErrorMessage } from "@/lib/errors";
import {
  generateTournamentTeams,
  lockTournamentRoster,
  previewTournamentTeamGeneration,
  promoteTournamentWaitlistEntry,
} from "@/lib/tournaments";
import type { TournamentData } from "../model/types";
import type { TeamGenerationPreview } from "./team-generation-types";

export function useTournamentRosterActions({
  data,
  isV2,
  hasGeneratedTeams,
  canRegenerateTeams,
  setSaving,
}: {
  data: TournamentData;
  isV2: boolean;
  hasGeneratedTeams: boolean;
  canRegenerateTeams: boolean;
  setSaving: (saving: boolean) => void;
}) {
  const participantMode = data.tournament.participantMode;
  const [generationPreview, setGenerationPreview] = useState<TeamGenerationPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  useEffect(() => {
    setGenerationPreview(null);
  }, [data.tournament._id]);
  async function generateTeams() {
    if (participantMode !== "team" || hasGeneratedTeams) return;
    if (isV2) {
      await showGenerationPreview(false);
      return;
    }
    setSaving(true);
    try {
      const result = (await generateTournamentTeams(data.tournament._id)) as { teamCount: number };
      toast.success(`${result.teamCount} team berhasil digenerate.`);
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal generate team."));
    } finally {
      setSaving(false);
    }
  }

  async function regenerateTeams() {
    if (!canRegenerateTeams) return;
    if (isV2) {
      await showGenerationPreview(true);
      return;
    }
    if (
      !window.confirm(
        "Regenerate Team? Assignment player dan team dapat berubah. Bracket draft belum boleh memiliki match.",
      )
    ) {
      return;
    }
    setSaving(true);
    try {
      const result = (await generateTournamentTeams(data.tournament._id, true)) as {
        teamCount: number;
      };
      toast.success(`${result.teamCount} team berhasil diregenerate.`);
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal regenerate team."));
    } finally {
      setSaving(false);
    }
  }

  async function showGenerationPreview(
    regenerate: boolean,
    teamAssignments?: Array<{ teamIndex: number; playerIds: string[] }>,
  ) {
    setPreviewLoading(true);
    setSaving(true);
    try {
      const result = await previewTournamentTeamGeneration(
        data.tournament._id,
        regenerate,
        teamAssignments,
      );
      setGenerationPreview({
        ...result,
        regenerate,
        ...(teamAssignments ? { teamAssignments } : {}),
      });
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal membuat preview team."));
    } finally {
      setPreviewLoading(false);
      setSaving(false);
    }
  }

  async function approveGeneration() {
    if (!generationPreview) return;
    setSaving(true);
    try {
      const result = (await generateTournamentTeams(
        data.tournament._id,
        generationPreview.regenerate,
        {
          expectedRevision: generationPreview.expectedRevision,
          fingerprint: generationPreview.fingerprint,
          teamAssignments: generationPreview.teamAssignments,
        },
      )) as { teamCount: number; assignedPlayerCount: number };
      setGenerationPreview(null);
      toast.success(`${result.teamCount} team tersimpan untuk review roster.`);
    } catch (error) {
      toast.error(
        extractErrorMessage(error, "Preview sudah berubah. Periksa ulang sebelum menyimpan."),
      );
    } finally {
      setSaving(false);
    }
  }

  async function swapPreviewPlayers(firstPlayerId: string, secondPlayerId: string) {
    if (!generationPreview || firstPlayerId === secondPlayerId) return;
    const assignments = generationPreview.teams.map((team) => ({
      teamIndex: team.teamIndex,
      playerIds: team.players.map((player) => player.playerId),
    }));
    const firstTeam = assignments.find((team) => team.playerIds.includes(firstPlayerId));
    const secondTeam = assignments.find((team) => team.playerIds.includes(secondPlayerId));
    if (!firstTeam || !secondTeam || firstTeam === secondTeam) {
      toast.error("Pilih dua pemain dari team yang berbeda.");
      return;
    }
    const firstIndex = firstTeam.playerIds.indexOf(firstPlayerId);
    const secondIndex = secondTeam.playerIds.indexOf(secondPlayerId);
    firstTeam.playerIds[firstIndex] = secondPlayerId;
    secondTeam.playerIds[secondIndex] = firstPlayerId;
    await showGenerationPreview(generationPreview.regenerate ?? false, assignments);
  }

  async function randomizePreviewTeams() {
    if (!generationPreview) return;
    await showGenerationPreview(
      generationPreview.regenerate ?? false,
      shuffleWithinRoles(generationPreview.teams),
    );
  }

  async function handleLockRoster() {
    setSaving(true);
    try {
      await lockTournamentRoster(data.tournament._id, data.tournament.revision);
      toast.success("Roster tournament dikunci.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal mengunci roster."));
    } finally {
      setSaving(false);
    }
  }

  async function promoteWaitlist(playerId: string, reason?: string) {
    setSaving(true);
    try {
      await promoteTournamentWaitlistEntry({
        tournamentId: data.tournament._id,
        playerId,
        expectedRevision: data.tournament.revision,
        reason,
      });
      toast.success("Peserta waitlist dipromosikan ke kuota utama.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal mempromosikan peserta waitlist."));
    } finally {
      setSaving(false);
    }
  }

  return {
    generationPreview,
    previewLoading,
    generateTeams,
    regenerateTeams,
    approveGeneration,
    swapPreviewPlayers,
    randomizePreviewTeams,
    handleLockRoster,
    promoteWaitlist,
    cancelGenerationPreview: () => setGenerationPreview(null),
  };
}
