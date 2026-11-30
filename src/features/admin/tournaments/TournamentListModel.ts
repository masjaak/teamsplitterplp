import type { TournamentTab } from "./TournamentWorkspaceNavigation";

export type TournamentListRow = {
  _id: string;
  roomId: string;
  name: string;
  participantMode: "individual" | "team";
  formatPreset: string;
  status: string;
  registrationPolicy?: "solo_v2" | "squad_v1";
  squadCapacity?: number;
  approvedSquads?: number;
  pendingSquads?: number;
  rosterStatus?: "pending" | "review" | "locked";
  participantCount: number;
  targetPlayers?: number;
  mainRegistrationCount?: number;
  eligibleMainCount?: number;
  waitlistCount?: number;
  countsLimited?: boolean;
  updatedAt?: number;
  deletedAt?: number;
  room: {
    roomCode: string;
    title: string;
    status: string;
    matchAt?: string;
    matchTime?: string;
    registrationDeadlineAt?: string;
    timezoneLabel?: "WIB" | "WITA" | "WIT";
    isTestEvent?: boolean;
  } | null;
  registration: { state: "open" | "closed"; reason?: string; autoCloseAt?: string } | null;
  currentStage?: { name: string; status: string };
};

export const ALL = "all";
/** Default list filter: everything except archived events. */
export const ACTIVE = "active";
/** Soft-deleted events; hidden from every other filter. */
export const TRASH = "trash";

export function matchesStatusFilter(row: { status: string; deletedAt?: number }, filter: string) {
  if (filter === TRASH || row.deletedAt) return filter === TRASH && Boolean(row.deletedAt);
  return filter === ALL || (filter === ACTIVE ? row.status !== "archived" : row.status === filter);
}

/** A room without a tournament only needs attention while it is still live. */
export const roomNeedsAttention = (room: { status: string }, linked: boolean) =>
  !linked && room.status !== "Finished" && room.status !== "Archived";
export const STATUS_OPTIONS = [
  ["draft", "Draft"],
  ["registration_open", "Pendaftaran dibuka"],
  ["registration_closed", "Pendaftaran ditutup"],
  ["ready", "Siap dimulai"],
  ["ongoing", "Berlangsung"],
  ["completed", "Selesai"],
  ["archived", "Diarsipkan"],
] as const;
export const FORMAT_OPTIONS = [
  "single_elimination",
  "double_elimination",
  "round_robin",
  "round_robin_to_single",
  "round_robin_to_double",
  "group_to_single",
  "group_to_double",
  "custom",
] as const;
const TIME_ZONES = { WIB: "Asia/Jakarta", WITA: "Asia/Makassar", WIT: "Asia/Jayapura" } as const;
export type TimezoneLabel = keyof typeof TIME_ZONES;

export const statusLabel = (value: string) =>
  STATUS_OPTIONS.find(([key]) => key === value)?.[1] ?? value.replaceAll("_", " ");

export const formatLabel = (value: string) =>
  value
    .replaceAll("_to_", " → ")
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

export function formatEventTime(value?: string, timezone: TimezoneLabel = "WIB") {
  if (!value) return "Tanggal belum ditentukan";
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return value;
  const local = new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TIME_ZONES[timezone],
  }).format(timestamp);
  return `${local} ${timezone}`;
}

export function updatedAtLabel(timestamp?: number) {
  if (typeof timestamp !== "number" || !Number.isFinite(timestamp)) return "—";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    timeZone: TIME_ZONES.WIB,
  }).format(timestamp);
}

export type EventAction = { label: string; tab: TournamentTab };

export function nextEventAction(row: TournamentListRow): EventAction {
  if (row.status === "completed" || row.status === "archived") {
    return { label: "Lihat riwayat", tab: "activity" };
  }
  if (row.registrationPolicy === "squad_v1" && (row.pendingSquads ?? 0) > 0) {
    return { label: `Review ${row.pendingSquads} squad`, tab: "participants" };
  }
  if (row.registration?.state === "open") {
    return { label: "Pantau peserta", tab: "participants" };
  }
  if (row.registrationPolicy === "solo_v2" && row.rosterStatus !== "locked") {
    const quotaMet =
      row.targetPlayers !== undefined &&
      row.eligibleMainCount === row.targetPlayers &&
      !row.countsLimited;
    return {
      label:
        row.rosterStatus === "review"
          ? "Tinjau roster"
          : quotaMet
            ? "Pratinjau roster"
            : "Lengkapi kuota",
      tab: "participants",
    };
  }
  if (
    row.status === "ongoing" ||
    ["published", "active", "completed"].includes(row.currentStage?.status ?? "")
  ) {
    return { label: "Buka Bracket Match", tab: "matches" };
  }
  if (!row.currentStage || ["draft", "configured", "ready"].includes(row.currentStage.status)) {
    return { label: "Atur format", tab: "format" };
  }
  return { label: "Buka ringkasan", tab: "overview" };
}

export function quotaSummary(row: TournamentListRow) {
  if (row.registrationPolicy === "squad_v1" && row.squadCapacity !== undefined) {
    const approved = row.approvedSquads ?? 0;
    const left = Math.max(0, row.squadCapacity - approved);
    return {
      title: `${approved} / ${row.squadCapacity} squad disetujui`,
      detail: `${row.pendingSquads ?? 0} menunggu review · ${left} slot tersisa`,
    };
  }
  if (row.registrationPolicy !== "solo_v2" || row.targetPlayers === undefined) {
    const noun = row.participantMode === "team" ? "entrant terpilih" : "peserta terpilih";
    return { title: `${row.participantCount} ${noun}`, detail: "Data historis" };
  }
  const mainLimited = (row.mainRegistrationCount ?? 0) > 256;
  const eligible =
    row.eligibleMainCount === undefined
      ? "Belum tersedia"
      : `${mainLimited ? "≥" : ""}${row.eligibleMainCount} / ${row.targetPlayers} layak`;
  const registered =
    row.mainRegistrationCount === undefined
      ? ""
      : `${mainLimited ? "≥" : ""}${row.mainRegistrationCount} pendaftar utama`;
  return {
    title: eligible,
    detail:
      registered ||
      `${row.targetPlayers} target ${row.participantMode === "team" ? "pemain" : "entrant"}`,
  };
}

export function waitingListLabel(row: TournamentListRow) {
  if (row.registrationPolicy !== "solo_v2") return "—";
  if (row.waitlistCount !== undefined) return String(row.waitlistCount);
  return row.countsLimited ? "4.096+" : "0";
}

export function eventActionHref(row: TournamentListRow, action: EventAction) {
  if (action.tab === "matches") return { to: "/admin/bracket-match" as const };
  return {
    to: "/admin/tournaments/$tournamentId" as const,
    params: { tournamentId: row._id },
    search: { tab: action.tab },
  };
}

export function typeLabel(row: TournamentListRow) {
  return row.participantMode === "team" ? "5v5" : "1vs1";
}
