import type { TournamentData } from "./model/types";
import type { TournamentTab } from "./TournamentWorkspaceNavigation";

export type NextTournamentAction = {
  tab: TournamentTab;
  label: string;
  description: string;
};

export function eligibleMainCount(data: TournamentData) {
  return data.playerCandidates.filter(
    (player) =>
      player.tournamentRegistrationState === "main" && player.isValid && player.eligible === true,
  ).length;
}

export function getNextTournamentAction(data: TournamentData): NextTournamentAction {
  const status = data.tournament.status;
  const isTerminal = status === "completed" || status === "archived";

  if (isTerminal) {
    return {
      tab: "activity",
      label: "Lihat riwayat event",
      description: "Hasil dan perubahan event tetap tersedia untuk ditinjau.",
    };
  }

  if (data.registration.state === "open") {
    return {
      tab: "participants",
      label: "Pantau pendaftaran",
      description: "Periksa kuota utama, kelayakan peserta, dan urutan waiting list.",
    };
  }

  if (
    data.tournament.registrationPolicy === "solo_v2" &&
    data.tournament.rosterStatus !== "locked"
  ) {
    if (data.tournament.rosterStatus === "review") {
      return {
        tab: "participants",
        label: "Tinjau roster",
        description: "Periksa susunan dan peringatan sebelum mengunci roster.",
      };
    }

    const eligible = eligibleMainCount(data);
    const target = data.room.maxPlayers;
    if (eligible !== target) {
      return {
        tab: "participants",
        label: "Lengkapi kuota utama",
        description: `${eligible} dari ${target} peserta utama layak. Waiting list tidak dihitung sebagai kuota.`,
      };
    }

    return {
      tab: "participants",
      label:
        data.tournament.participantMode === "team" ? "Pratinjau tim seimbang" : "Kunci roster 1vs1",
      description:
        data.tournament.participantMode === "team"
          ? "Kuota utama penuh. Tinjau preview tim dan peran sebelum mengunci roster."
          : "Kuota entrant terpenuhi. Tinjau peserta sebelum mengunci roster.",
    };
  }

  const currentStage =
    data.stages.find((stage) => stage._id === data.tournament.activeStageId) ?? data.stages[0];
  if (!currentStage || ["draft", "configured", "ready"].includes(currentStage.status)) {
    return {
      tab: "format",
      label: "Konfigurasi format",
      description: "Periksa stage, kualifikasi, dan preview sebelum bracket diterapkan.",
    };
  }

  if (
    ["ready", "ongoing"].includes(status) ||
    ["published", "active", "completed"].includes(currentStage.status)
  ) {
    return {
      tab: "matches",
      label: "Buka Bracket Match",
      description: "Jadwal, hasil, standings, dan advancement dikelola di Bracket Match.",
    };
  }

  return {
    tab: "activity",
    label: "Tinjau aktivitas event",
    description: "Periksa perubahan terakhir dan status event.",
  };
}
