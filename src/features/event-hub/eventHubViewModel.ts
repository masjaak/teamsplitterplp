// Pure display helpers for the Member Event Hub cards.
import type { MemberTournamentBracket } from "@/features/tournament-participation/types";
import type {
  TournamentMatchProjection,
  TournamentParticipantProjection,
} from "@/lib/tournament-bridge";

type Standing = NonNullable<MemberTournamentBracket["standings"]>[number];

export type ParticipantProgress = {
  participant: TournamentParticipantProjection | null;
  matches: TournamentMatchProjection[];
  nextMatch: TournamentMatchProjection | null;
  played: number;
  wins: number;
  losses: number;
  group: string | null;
  standing: Standing | null;
  qualified: boolean;
  finalResult: "champion" | "finished" | null;
};

const DONE = ["finished", "bye", "not_required"];

export function participantProgress(
  data: MemberTournamentBracket,
  participantId: string | null,
  championParticipantId: string | null,
): ParticipantProgress {
  const participant = data.participants.find((row) => row._id === participantId) ?? null;
  if (!participant) {
    return {
      participant: null,
      matches: [],
      nextMatch: null,
      played: 0,
      wins: 0,
      losses: 0,
      group: null,
      standing: null,
      qualified: false,
      finalResult: null,
    };
  }
  const stageOrder = new Map(data.stages.map((stage) => [stage._id, stage.order]));
  const matches = data.matches
    .filter((m) => m.participantAId === participant._id || m.participantBId === participant._id)
    .sort(
      (a, b) =>
        (stageOrder.get(a.stageId) ?? 0) - (stageOrder.get(b.stageId) ?? 0) ||
        a.round - b.round ||
        (a.scheduledAt ?? Infinity) - (b.scheduledAt ?? Infinity) ||
        a.matchNumber - b.matchNumber,
    );
  const decided = matches.filter((m) => m.status === "finished" && m.winnerParticipantId);
  const wins = decided.filter((m) => m.winnerParticipantId === participant._id).length;
  // Latest stage with a standings row for this participant.
  const standing =
    (data.standings ?? [])
      .filter((row) => row.participantId === participant._id)
      .sort((a, b) => (stageOrder.get(b.stageId) ?? 0) - (stageOrder.get(a.stageId) ?? 0))[0] ??
    null;
  const completed = data.tournament.status === "completed";
  return {
    participant,
    matches,
    nextMatch: matches.find((m) => !DONE.includes(m.status)) ?? null,
    played: decided.length,
    wins,
    losses: decided.length - wins,
    group: participant.group ?? standing?.group ?? null,
    standing,
    qualified: participant.qualifyingRank !== undefined && participant.qualifyingRank !== null,
    finalResult: completed
      ? championParticipantId === participant._id
        ? "champion"
        : "finished"
      : null,
  };
}

type CapacitySource = {
  registrationPolicy?: string;
  squadCapacity?: number;
  approvedSquads?: number;
} | null;

export function capacityLabel(summary: CapacitySource | undefined, players: number, max: number) {
  if (summary?.registrationPolicy === "squad_v1" && summary.squadCapacity !== undefined) {
    return `${summary.approvedSquads ?? 0} dari ${summary.squadCapacity} squad disetujui`;
  }
  return `${players} dari ${max} slot terisi`;
}

export function registrationModeLabel(
  summary: { registrationPolicy?: string; participantMode: string } | null | undefined,
) {
  if (!summary) return "Mabar";
  if (summary.registrationPolicy === "squad_v1") return "Squad";
  if (summary.participantMode === "team") return "Solo, dibagi ke team";
  return "Individual";
}

const MATCH_STATUS: Record<string, string> = {
  finished: "Selesai",
  bye: "Bye",
  not_required: "Tidak diperlukan",
  conditional: "Menunggu hasil",
  live: "Berlangsung",
  ongoing: "Berlangsung",
  scheduled: "Akan datang",
  ready: "Akan datang",
  pending: "Akan datang",
};

export function matchStatusLabel(status: string) {
  return MATCH_STATUS[status] ?? status;
}

export const PARTICIPATION_LABEL = {
  pic: "PIC squad",
  main_player: "Pemain Utama",
  substitute: "Pemain Cadangan",
  individual: "Peserta individual",
  team_member: "Anggota team",
} as const;

export const HUB_STATUS_LABEL: Record<string, string> = {
  non_participant: "Kamu bukan peserta event ini.",
  unregistered: "Pendaftaran dibuka. Kamu belum terdaftar.",
  ineligible: "Pendaftaran khusus member PLP terverifikasi dan aktif.",
  individual_applicant: "Pendaftaran kamu masuk. Tunggu konfirmasi admin.",
  squad_pic: "Squad kamu menunggu konfirmasi pemain.",
  invited_main_player: "Kamu Pemain Utama. Squad menunggu konfirmasi roster.",
  invited_substitute: "Kamu Pemain Cadangan. Squad menunggu konfirmasi roster.",
  pending_invitation: "Kamu punya undangan squad yang belum dijawab.",
  pending_admin_review: "Menunggu persetujuan Admin.",
  squad_held: "Squad ditahan Admin.",
  squad_rejected: "Squad ditolak admin.",
  approved_participant: "Kamu peserta resmi event ini.",
  assigned_team: "Kamu sudah masuk team.",
  ongoing: "Turnamen sedang berlangsung.",
  completed: "Turnamen selesai.",
  invalid: "Status kamu belum bisa dipastikan. Muat ulang halaman.",
};
