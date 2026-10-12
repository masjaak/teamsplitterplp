import { validateParticipantSources } from "./tournament_management_participants";
import type {
  AdvancementMode,
  MatchScheduleVerdict,
  ParticipantMode,
  StageConfig,
  StagePreview,
  StageStatus,
  TournamentEvent,
  TournamentParticipantInput,
  TournamentStartReadiness,
  TournamentStagePlan,
  TournamentStatus,
} from "./tournament_management_types";

export function hasCompetitiveResult(match: any): boolean {
  return (
    ["finished", "Finished", "completed", "Completed"].includes(match.status) ||
    match.scoreA !== undefined ||
    match.scoreB !== undefined ||
    match.teamAScore !== undefined ||
    match.teamBScore !== undefined ||
    match.winnerParticipantId !== undefined ||
    match.winnerTeamName !== undefined
  );
}

export function resolveTournamentStartReadiness(input: {
  tournamentState: string;
  registrationState: string;
  participantMode: ParticipantMode;
  matchAt?: string;
  now?: number;
  firstStage?: {
    id: string;
    status: string;
    participantIds?: string[];
    appliedRevision?: number;
  };
  participants: Array<{
    id: string;
    sourcePlayerId?: string;
    sourceTeamName?: string;
    status: string;
  }>;
  matches: Array<{
    id: string;
    matchKey?: string;
    nextMatchKey?: string;
    loserNextMatchKey?: string;
    round: number;
    status: string;
    participantAId?: string;
    participantBId?: string;
    winnerParticipantId?: string;
    revision: number;
  }>;
}): TournamentStartReadiness {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const selected = input.participants.filter((participant) => participant.status === "selected");
  const stageParticipantIds = input.firstStage?.participantIds ?? [];
  // DE numbers each section's rounds independently. Opening Lower/GF slots
  // depend on Upper results, so only graph roots are admission checkpoints.
  const fedKeys = new Set(
    input.matches.flatMap((match) => [match.nextMatchKey, match.loserNextMatchKey].filter(Boolean)),
  );
  const firstRound = input.matches.filter(
    (match) =>
      match.round === Math.min(...input.matches.map((candidate) => candidate.round)) &&
      (!match.matchKey || !fedKeys.has(match.matchKey)),
  );
  const playableMatchCount = firstRound.filter(
    (match) => match.status === "scheduled" && match.participantAId && match.participantBId,
  ).length;

  if (input.tournamentState !== "ready") {
    blockers.push(
      input.tournamentState === "ongoing"
        ? "Tournament sudah berjalan."
        : "Tournament belum berstatus Ready.",
    );
  }
  if (input.registrationState !== "closed") blockers.push("Registration harus ditutup.");
  if (selected.length < 2) blockers.push("Minimal 2 participant terpilih.");
  if (!input.firstStage) {
    blockers.push("Stage pertama belum tersedia.");
  } else {
    if (input.firstStage.status !== "published") {
      blockers.push("Bracket stage pertama belum dipublikasikan.");
    }
    if (input.firstStage.appliedRevision === undefined) {
      blockers.push("Revision bracket aktif belum tersedia.");
    } else if (
      input.matches.some((match) => match.revision !== input.firstStage?.appliedRevision)
    ) {
      blockers.push("Revision bracket dan match tidak konsisten.");
    }
    const uniqueStageParticipants = new Set(stageParticipantIds);
    const selectedIds = new Set(selected.map((participant) => participant.id));
    if (
      uniqueStageParticipants.size !== stageParticipantIds.length ||
      stageParticipantIds.length !== selectedIds.size ||
      stageParticipantIds.some((id) => !selectedIds.has(id))
    ) {
      blockers.push("Entrant stage pertama tidak konsisten dengan participant terpilih.");
    }
  }
  const sourceValidation = validateParticipantSources(
    input.participantMode,
    selected.map((participant) => ({
      id: participant.id,
      displayName: participant.id,
      sourcePlayerId: participant.sourcePlayerId,
      sourceTeamName: participant.sourceTeamName,
    })),
  );
  if (!sourceValidation.ok) blockers.push(sourceValidation.reason);
  if (input.matches.length === 0) blockers.push("First round match belum tersedia.");
  if (
    firstRound.some(
      (match) =>
        (match.status === "scheduled" && (!match.participantAId || !match.participantBId)) ||
        (match.status === "bye" && Boolean(match.participantAId) === Boolean(match.participantBId)),
    )
  ) {
    blockers.push("First round memiliki entrant yang belum resolved.");
  }
  const firstRoundEntrants = firstRound.flatMap((match) =>
    [match.participantAId, match.participantBId].filter((id): id is string => Boolean(id)),
  );
  if (new Set(firstRoundEntrants).size !== firstRoundEntrants.length) {
    blockers.push("First round memiliki entrant duplikat.");
  }
  if (input.matches.some((match) => match.status === "finished")) {
    blockers.push("Bracket memiliki result sebelum tournament dimulai.");
  }

  const matchTime = input.matchAt ? new Date(input.matchAt).getTime() : Number.NaN;
  if (!Number.isNaN(matchTime) && matchTime > (input.now ?? Date.now())) {
    warnings.push("Jadwal tournament belum tiba. Tetap mulai sekarang?");
  }

  return {
    canStart: blockers.length === 0,
    blockers: [...new Set(blockers)],
    warnings,
    tournamentState: input.tournamentState,
    firstStageState: input.firstStage?.status ?? "missing",
    activeRevision: input.firstStage?.appliedRevision,
    participantCount: selected.length,
    matchCount: input.matches.length,
    playableMatchCount,
    requiresConfirmation: warnings.length > 0,
  };
}

export function resolveMatchScoreCapability(
  tournamentState: string,
  stageState: string,
  match: {
    status: string;
    participantAId?: string;
    participantBId?: string;
  },
) {
  let reason: string | undefined;
  if (tournamentState !== "ongoing") {
    reason = "Mulai tournament terlebih dahulu untuk mengisi score.";
  } else if (stageState !== "active") {
    reason = "Score hanya dapat diisi pada stage aktif.";
  } else if (match.status === "conditional") {
    reason = "Grand Final Reset belum diaktifkan.";
  } else if (match.status === "not_required") {
    reason = "Grand Final Reset tidak diperlukan.";
  } else if (match.status === "bye") {
    reason = "Match BYE tidak memerlukan score.";
  } else if (match.status === "finished") {
    reason = "Match selesai hanya dapat diubah melalui koreksi hasil.";
  } else if (!match.participantAId || !match.participantBId) {
    reason = "Participant match belum lengkap.";
  }
  const canCorrectScore =
    ["ongoing", "completed"].includes(tournamentState) &&
    ["active", "completed"].includes(stageState) &&
    match.status === "finished" &&
    Boolean(match.participantAId && match.participantBId);
  return {
    canEditScore: reason === undefined,
    canCorrectScore,
    reason,
    matchState: match.status,
    tournamentState,
    stageState,
  };
}

const TOURNAMENT_TRANSITIONS: Record<
  TournamentStatus,
  Partial<Record<TournamentEvent, TournamentStatus>>
> = {
  draft: {
    open_registration: "registration_open",
    close_registration: "registration_closed",
    archive: "archived",
  },
  registration_open: { close_registration: "registration_closed", archive: "archived" },
  registration_closed: {
    open_registration: "registration_open",
    mark_ready: "ready",
    archive: "archived",
  },
  ready: { start: "ongoing", archive: "archived" },
  ongoing: { complete: "completed" },
  completed: { archive: "archived" },
  archived: { restore: "registration_closed" },
};

export function tournamentTransition(
  state: TournamentStatus,
  event: TournamentEvent,
  restoreTo?: TournamentStatus,
): { ok: true; state: TournamentStatus } | { ok: false; reason: string } {
  if (state === "archived" && event === "restore") {
    if (
      !["draft", "registration_open", "registration_closed", "completed"].includes(restoreTo ?? "")
    ) {
      return {
        ok: false,
        reason: "Status asal sebelum archive tidak tersedia atau tidak dapat dipulihkan.",
      };
    }
    return { ok: true, state: restoreTo! };
  }
  const next = TOURNAMENT_TRANSITIONS[state][event];
  return next
    ? { ok: true, state: next }
    : { ok: false, reason: `Transition ${state} + ${event} tidak diizinkan.` };
}

export function isStageEditable(status: StageStatus, existingMatchCount: number): boolean {
  return (status === "draft" || status === "configured") && existingMatchCount === 0;
}

export function decideStageApply(input: {
  tournamentRevision: number;
  expectedRevision: number;
  stageStatus: StageStatus;
  appliedRevision?: number;
  storedPreviewToken?: string;
  inputPreviewToken: string;
  recomputedPreviewToken: string;
  existingMatchCount: number;
}): { action: "apply" } | { action: "idempotent" } | { action: "reject"; reason: string } {
  if (
    input.existingMatchCount > 0 &&
    input.appliedRevision === input.expectedRevision &&
    input.storedPreviewToken === input.inputPreviewToken
  ) {
    return { action: "idempotent" };
  }
  if (input.tournamentRevision !== input.expectedRevision) {
    return { action: "reject", reason: "Preview stale. Participant atau format sudah berubah." };
  }
  if (!isStageEditable(input.stageStatus, input.existingMatchCount)) {
    return {
      action: "reject",
      reason:
        input.existingMatchCount > 0
          ? "Stage sudah memiliki match dan tidak boleh ditimpa."
          : "Stage yang sudah dimulai tidak dapat di-regenerate.",
    };
  }
  if (input.inputPreviewToken !== input.recomputedPreviewToken) {
    return { action: "reject", reason: "Preview stale. Jalankan preview ulang." };
  }
  return { action: "apply" };
}

export function suggestParticipantMode(input: { detectedTeamCount: number }): ParticipantMode {
  return input.detectedTeamCount >= 2 ? "team" : "individual";
}

export function resolveMatchScheduleEditPolicy(input: {
  matchStatus: string;
  requestedScheduledAt: number | null;
  currentScheduledAt?: number;
  now: number;
}): MatchScheduleVerdict {
  if (input.matchStatus === "finished") {
    return { ok: false, reason: "Match sudah selesai. Jadwal sudah tidak bisa diubah." };
  }
  if (input.matchStatus !== "scheduled" && input.matchStatus !== "conditional") {
    return {
      ok: false,
      reason: `Status match '${input.matchStatus}' tidak mendukung penjadwalan.`,
    };
  }

  if (input.requestedScheduledAt === null || input.requestedScheduledAt === undefined) {
    return currentScheduledAtPresent(input.currentScheduledAt)
      ? { ok: true, action: "clear", requiresPastConfirmation: false }
      : { ok: true, action: "noop", requiresPastConfirmation: false };
  }

  if (input.requestedScheduledAt === input.currentScheduledAt) {
    return { ok: true, action: "noop", requiresPastConfirmation: false };
  }

  return {
    ok: true,
    action: "set",
    requiresPastConfirmation: input.requestedScheduledAt < input.now,
  };

  function currentScheduledAtPresent(value: number | undefined): boolean {
    return typeof value === "number" && Number.isFinite(value);
  }
}
