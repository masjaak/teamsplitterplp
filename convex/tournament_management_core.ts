import { buildDoubleEliminationStructure } from "./double_elim_builder";
import { buildRoundRobinStructure } from "./round_robin_builder";
import { distributeTeamsIntoGroups, resolveBalancedGroupSizes } from "./round_robin_grouped";
import { buildSingleEliminationStructure } from "./single_elim_builder";
import { nextPow2, seedPositions } from "./seed_positions";

export const PARTICIPANT_MODES = ["individual", "team"] as const;
export type ParticipantMode = (typeof PARTICIPANT_MODES)[number];

export const TOURNAMENT_STATUSES = [
  "draft",
  "registration_open",
  "registration_closed",
  "ready",
  "ongoing",
  "completed",
  "archived",
] as const;
export type TournamentStatus = (typeof TOURNAMENT_STATUSES)[number];

export const STAGE_STATUSES = [
  "draft",
  "configured",
  "generated",
  "ready",
  "published",
  "active",
  "completed",
  "locked",
] as const;
export type StageStatus = (typeof STAGE_STATUSES)[number];

export const STAGE_TYPES = ["round_robin", "single_elimination", "double_elimination"] as const;
export type StageType = (typeof STAGE_TYPES)[number];

export const FORMAT_PRESETS = [
  "single_elimination",
  "double_elimination",
  "round_robin",
  "round_robin_balanced",
  "round_robin_to_single",
  "round_robin_to_double",
  "group_to_single",
  "group_to_double",
  "custom",
] as const;
export type FormatPreset = (typeof FORMAT_PRESETS)[number];

export type SeedingMethod = "standings" | "snake" | "manual";
export type AdvancementMode = "overall" | "per_group";

export type StageConfig = {
  groupCount: number;
  bestOf: number;
  pointsWin: number;
  pointsLoss: number;
  advancement?: {
    mode: AdvancementMode;
    topN: number;
    finalStageSize?: number;
  };
  seedingMethod?: SeedingMethod;
  thirdPlace?: boolean;
  finalBestOf?: number;
  grandFinalReset?: false;
  /** When true, use balanced group distribution (maxTeamsPerGroup) instead of fixed groupCount. */
  balanced?: boolean;
  /** Max teams per group for balanced format. Default: 8. */
  maxTeamsPerGroup?: number;
};

export type TournamentStagePlan = {
  order: number;
  type: StageType;
  name: string;
  status: StageStatus;
  source: "tournament" | "previous_stage";
  config: StageConfig;
};

export type TournamentParticipantInput = {
  id: string;
  displayName: string;
  sourcePlayerId?: string;
  sourceTeamName?: string;
  seed?: number;
  group?: string;
};

export type TournamentStartReadiness = {
  canStart: boolean;
  blockers: string[];
  warnings: string[];
  tournamentState: string;
  firstStageState: string;
  activeRevision?: number;
  participantCount: number;
  matchCount: number;
  playableMatchCount: number;
  requiresConfirmation: boolean;
};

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
  const firstRound = input.matches.filter(
    (match) => match.round === Math.min(...input.matches.map((candidate) => candidate.round)),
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

export type StagePreviewMatch = {
  key: string;
  group?: string;
  section?: "winner" | "loser" | "grand_final" | "round_robin" | "third_place";
  round: number;
  matchNumber: number;
  participantAId?: string;
  participantBId?: string;
  status: "scheduled" | "bye";
  winnerParticipantId?: string;
  nextMatchKey?: string;
  nextSlot?: "A" | "B";
  loserNextMatchKey?: string;
  loserNextSlot?: "A" | "B";
};

export type StagePreview = {
  matches: StagePreviewMatch[];
  participantCount: number;
  requiredMinimum: number;
  bracketSize?: number;
  byeCount: number;
  groups: Array<{ name: string; participantIds: string[] }>;
};

const defaultConfig = (): StageConfig => ({
  groupCount: 1,
  bestOf: 1,
  pointsWin: 3,
  pointsLoss: 0,
});

export function normalizeStageConfig(value: unknown): StageConfig {
  if (!value || typeof value !== "object" || Array.isArray(value)) return defaultConfig();
  return { ...defaultConfig(), ...(value as Partial<StageConfig>) };
}

function stage(
  order: number,
  type: StageType,
  source: TournamentStagePlan["source"],
  config: StageConfig,
): TournamentStagePlan {
  const label =
    type === "round_robin"
      ? config.groupCount > 1 || config.balanced
        ? "Group Stage"
        : "Round Robin"
      : type === "single_elimination"
        ? "Single Elimination"
        : "Double Elimination";
  return { order, type, name: label, status: "configured", source, config };
}

export function createPresetStages(
  preset: FormatPreset,
  options: {
    groupCount?: number;
    topN?: number;
    bestOf?: number;
    advancementMode?: AdvancementMode;
    finalStageSize?: number;
    balanced?: boolean;
    maxTeamsPerGroup?: number;
  } = {},
): TournamentStagePlan[] {
  const balanced =
    options.balanced ??
    (options.groupCount === undefined &&
      ["round_robin", "round_robin_to_single", "round_robin_to_double"].includes(preset));
  const groupCount =
    options.groupCount ??
    (balanced || preset === "round_robin_balanced"
      ? 1
      : preset === "group_to_single" || preset === "group_to_double"
        ? 2
        : 1);
  const topN = options.topN ?? (preset === "round_robin_to_double" ? 4 : 2);
  const resolvedAdvancementMode =
    options.advancementMode ?? (groupCount > 1 || balanced ? "per_group" : "overall");
  const bestOf = options.bestOf ?? 1;
  const elimination = (order: number, type: "single_elimination" | "double_elimination") =>
    stage(order, type, order === 1 ? "tournament" : "previous_stage", {
      ...defaultConfig(),
      bestOf,
      seedingMethod: order === 1 ? "manual" : "standings",
      grandFinalReset: type === "double_elimination" ? false : undefined,
    });
  const roundRobin = (followedByElimination: boolean) =>
    stage(1, "round_robin", "tournament", {
      ...defaultConfig(),
      groupCount,
      bestOf,
      balanced: balanced || undefined,
      maxTeamsPerGroup: balanced ? (options.maxTeamsPerGroup ?? 8) : undefined,
      advancement: followedByElimination
        ? {
            mode: groupCount > 1 || balanced ? resolvedAdvancementMode : "overall",
            topN,
            finalStageSize: options.finalStageSize,
          }
        : undefined,
    });

  switch (preset) {
    case "single_elimination":
      return [elimination(1, "single_elimination")];
    case "double_elimination":
      return [elimination(1, "double_elimination")];
    case "round_robin":
      return [roundRobin(false)];
    case "round_robin_balanced":
      return [
        stage(1, "round_robin", "tournament", {
          ...defaultConfig(),
          balanced: true,
          maxTeamsPerGroup: options.maxTeamsPerGroup ?? 8,
          bestOf,
        }),
      ];
    case "round_robin_to_single":
      return [roundRobin(true), elimination(2, "single_elimination")];
    case "round_robin_to_double":
      return [roundRobin(true), elimination(2, "double_elimination")];
    case "group_to_single":
      return [roundRobin(true), elimination(2, "single_elimination")];
    case "group_to_double":
      return [roundRobin(true), elimination(2, "double_elimination")];
    case "custom":
      return [roundRobin(false)];
  }
}

export function validateParticipantSources(
  mode: ParticipantMode,
  participants: TournamentParticipantInput[],
): { ok: true } | { ok: false; reason: string } {
  const seen = new Set<string>();
  for (const participant of participants) {
    const source = mode === "individual" ? participant.sourcePlayerId : participant.sourceTeamName;
    if (!source?.trim()) {
      return {
        ok: false,
        reason:
          mode === "individual" ? "Player source wajib dipilih." : "Team source wajib dipilih.",
      };
    }
    const normalized = source.trim().toLowerCase();
    if (seen.has(normalized)) {
      return { ok: false, reason: "Participant source tidak boleh duplikat." };
    }
    seen.add(normalized);
  }
  return { ok: true };
}

export type TournamentTeamRosterPlayer = {
  id: string;
  identityKey?: string;
  isValid: boolean;
  status: string;
  teamName?: string;
  registeredTeamName?: string;
};

export type TournamentTeamReadiness = {
  canGenerateBracket: boolean;
  blockers: string[];
  warnings: string[];
  selectedTeamIds: string[];
  selectedTeamCount: number;
  requiredTeamSize: number;
  expectedCompleteTeamCount: number;
  completeTeamCount: number;
  incompleteTeamCount: number;
  eligibleParticipantCount: number;
  assignedUniqueParticipantCount: number;
  unassignedEligibleCount: number;
  staleAssignmentCount: number;
  rosterMemberTotal: number;
  completeRosterMemberCount: number;
  incompleteRosterMemberCount: number;
  invalidMemberCount: number;
  remainderParticipantCount: number;
  missingMemberSlots: number;
  duplicateAssignmentCount: number;
  duplicateIdentityCount: number;
  rosterFingerprint: string;
};

const normalizeTeamKey = (value?: string) => value?.trim().toLowerCase() ?? "";

export type RoomTournamentEntrant = {
  id: string;
  canonicalId: string;
  name: string;
  nickname: string;
  mainRole?: string;
  secondaryRole?: string;
  rank?: string;
  status?: string;
  isValid: boolean;
  createdAt?: number;
  teamName?: string;
  registeredTeamName?: string;
  registered: true;
  valid: boolean;
  eligible: boolean;
  selected: boolean;
  reserve: boolean;
  unresolved: boolean;
  duplicate: boolean;
  exclusionReason?: string;
};

/**
 * Canonical room -> tournament entrant projection. Persisted tournament
 * selection is layered onto the room registration rows without hiding rows
 * when registration is closed.
 */
export function resolveRoomTournamentEntrants(input: {
  participantMode: ParticipantMode;
  roomPlayers: Array<{
    id: string;
    name: string;
    nickname: string;
    mainRole?: string;
    secondaryRole?: string;
    rank?: string;
    status?: string;
    isValid?: boolean;
    createdAt?: number;
    canonicalId?: string;
    teamName?: string;
    registeredTeamName?: string;
  }>;
  participants: Array<{
    sourcePlayerId?: string;
    sourceTeamName?: string;
    status: string;
  }>;
}): RoomTournamentEntrant[] {
  const selectedPlayers = new Map(
    input.participants
      .filter((participant) => participant.status === "selected" && participant.sourcePlayerId)
      .map((participant) => [String(participant.sourcePlayerId), participant]),
  );
  const selectedTeams = new Set(
    input.participants
      .filter((participant) => participant.status === "selected")
      .map((participant) => normalizeTeamKey(participant.sourceTeamName)),
  );
  const identityCounts = new Map<string, number>();
  for (const player of input.roomPlayers) {
    const canonicalId = player.canonicalId?.trim() || `player:${player.id}`;
    identityCounts.set(canonicalId, (identityCounts.get(canonicalId) ?? 0) + 1);
  }
  return [...input.roomPlayers]
    .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0) || a.id.localeCompare(b.id))
    .map((player) => {
      const canonicalId = player.canonicalId?.trim() || `player:${player.id}`;
      const valid = player.isValid !== false && !["Batal", "No-show"].includes(player.status ?? "");
      const eligible = valid && player.status !== "Cadangan";
      const teamKey =
        normalizeTeamKey(player.teamName) || normalizeTeamKey(player.registeredTeamName);
      const selected =
        input.participantMode === "individual"
          ? selectedPlayers.get(player.id)?.status === "selected"
          : selectedTeams.has(teamKey);
      const duplicate = (identityCounts.get(canonicalId) ?? 0) > 1;
      return {
        ...player,
        id: player.id,
        canonicalId,
        isValid: player.isValid !== false,
        registered: true as const,
        valid,
        eligible,
        selected,
        reserve: eligible && !selected,
        unresolved: false,
        duplicate,
        exclusionReason: !valid
          ? "not_eligible"
          : player.status === "Cadangan"
            ? "reserve_only"
            : duplicate
              ? "duplicate_identity"
              : undefined,
      };
    });
}

export type TeamParticipantProjectionInput = {
  id: string;
  sourceTeamName?: string;
  displayName: string;
  status: string;
  seed?: number;
  rosterPlayerIds?: string[];
};

export type TeamParticipantProjectionRow = TeamParticipantProjectionInput & {
  rosterPlayerIds: string[];
  rosterCount: number;
  readiness: "complete" | "incomplete";
};

/**
 * Project tournament-owned team participants first. Room player assignments
 * are only a compatibility fallback for older snapshots that have no saved
 * team roster snapshot.
 */
export function projectTeamParticipantRows(input: {
  requiredTeamSize: number;
  participants: TeamParticipantProjectionInput[];
  roomPlayers: Array<{
    id: string;
    isValid: boolean;
    status: string;
    teamName?: string;
    registeredTeamName?: string;
  }>;
  snapshots: Array<{
    teams: Array<{ teamName: string; players: Array<{ playerId: string }> }>;
  }>;
}): TeamParticipantProjectionRow[] {
  const snapshotTeams = new Map<string, string[]>();
  for (const snapshot of input.snapshots) {
    for (const team of snapshot.teams) {
      const key = normalizeTeamKey(team.teamName);
      if (!key || snapshotTeams.has(key)) continue;
      snapshotTeams.set(key, [...new Set(team.players.map((player) => String(player.playerId)))]);
    }
  }
  const roomPlayersByTeam = new Map<string, string[]>();
  const invalidPlayerIds = new Set(
    input.roomPlayers
      .filter(
        (player) => !player.isValid || ["Batal", "No-show", "Cadangan"].includes(player.status),
      )
      .map((player) => player.id),
  );
  for (const player of input.roomPlayers) {
    if (!player.isValid || ["Batal", "No-show", "Cadangan"].includes(player.status)) continue;
    const key = normalizeTeamKey(player.teamName) || normalizeTeamKey(player.registeredTeamName);
    if (!key) continue;
    const ids = roomPlayersByTeam.get(key) ?? [];
    ids.push(player.id);
    roomPlayersByTeam.set(key, ids);
  }
  return input.participants
    .filter((participant) => Boolean(normalizeTeamKey(participant.sourceTeamName)))
    .map((participant) => {
      const sourceKey = normalizeTeamKey(participant.sourceTeamName);
      const displayKey = normalizeTeamKey(participant.displayName);
      const rosterPlayerIds =
        participant.rosterPlayerIds ??
        snapshotTeams.get(sourceKey) ??
        snapshotTeams.get(displayKey) ??
        roomPlayersByTeam.get(sourceKey) ??
        roomPlayersByTeam.get(displayKey) ??
        [];
      return {
        ...participant,
        rosterPlayerIds,
        rosterCount: rosterPlayerIds.length,
        readiness:
          rosterPlayerIds.length === input.requiredTeamSize &&
          rosterPlayerIds.every((id) => !invalidPlayerIds.has(id))
            ? "complete"
            : "incomplete",
      };
    });
}

const activeTeamKey = (player: TournamentTeamRosterPlayer) =>
  normalizeTeamKey(player.teamName) || normalizeTeamKey(player.registeredTeamName);

export function resolveTournamentTeamReadiness(input: {
  requiredTeamSize: number;
  selectedTeams: Array<{ id: string; sourceTeamName?: string }>;
  roomPlayers: TournamentTeamRosterPlayer[];
}): TournamentTeamReadiness {
  const blockers: string[] = [];
  const selectedTeamIds: string[] = [];
  const selectedTeams = new Map<string, { id: string; name: string }>();
  for (const team of input.selectedTeams) {
    const name = team.sourceTeamName?.trim() ?? "";
    const key = normalizeTeamKey(name);
    selectedTeamIds.push(team.id);
    if (!key) {
      blockers.push("Team source wajib dipilih.");
      continue;
    }
    if (selectedTeams.has(key)) {
      blockers.push("Team source tidak boleh duplikat.");
      continue;
    }
    selectedTeams.set(key, { id: team.id, name });
  }

  if (!Number.isInteger(input.requiredTeamSize) || input.requiredTeamSize < 1) {
    blockers.push("Team size tournament tidak valid.");
  }
  if (selectedTeams.size < 2) blockers.push("Minimal 2 team terpilih.");

  const teamRows = new Map<
    string,
    { activeIds: Set<string>; eligibleIds: Set<string>; invalidIds: Set<string> }
  >();
  for (const key of selectedTeams.keys()) {
    teamRows.set(key, { activeIds: new Set(), eligibleIds: new Set(), invalidIds: new Set() });
  }

  const eligibleIds = new Set<string>();
  const eligibleRowsByIdentity = new Map<string, number>();
  const selectedAssignmentsByIdentity = new Map<string, Set<string>>();
  const activeRowsByIdentity = new Map<string, number>();
  const invalidMemberIds = new Set<string>();
  const staleAssignmentIds = new Set<string>();
  const fingerprintRows = input.roomPlayers.map((player) => {
    const identity = player.identityKey?.trim() || player.id;
    const team = activeTeamKey(player);
    const eligible = player.isValid && !["Batal", "No-show", "Cadangan"].includes(player.status);
    if (eligible) {
      eligibleIds.add(identity);
      eligibleRowsByIdentity.set(identity, (eligibleRowsByIdentity.get(identity) ?? 0) + 1);
    }
    if (team && player.status !== "Cadangan") {
      const row = teamRows.get(team);
      if (row) {
        row.activeIds.add(identity);
        activeRowsByIdentity.set(identity, (activeRowsByIdentity.get(identity) ?? 0) + 1);
        if (eligible) {
          row.eligibleIds.add(identity);
          const assignments = selectedAssignmentsByIdentity.get(identity) ?? new Set<string>();
          assignments.add(team);
          selectedAssignmentsByIdentity.set(identity, assignments);
        } else {
          row.invalidIds.add(identity);
          invalidMemberIds.add(identity);
        }
      } else if (eligible) {
        staleAssignmentIds.add(identity);
      }
    }
    return { id: player.id, identity, eligible, team };
  });

  const duplicateAssignmentCount = [...selectedAssignmentsByIdentity.values()].filter(
    (assignments) => assignments.size > 1,
  ).length;
  const duplicateIdentityCount = [...eligibleRowsByIdentity.values()].filter(
    (count) => count > 1,
  ).length;
  if (duplicateAssignmentCount > 0) {
    blockers.push("Satu participant tidak boleh berada di lebih dari satu team.");
  }
  if (duplicateIdentityCount > 0) {
    blockers.push("Identitas canonical participant duplikat pada roster team.");
  }

  let completeTeamCount = 0;
  let incompleteTeamCount = 0;
  let completeRosterMemberCount = 0;
  let incompleteRosterMemberCount = 0;
  let missingMemberSlots = 0;
  const assignedUniqueIds = new Set<string>();
  for (const [key, team] of selectedTeams) {
    const row = teamRows.get(key)!;
    const memberCount = row.eligibleIds.size;
    const complete =
      memberCount === input.requiredTeamSize &&
      row.invalidIds.size === 0 &&
      ![...row.activeIds].some((identity) => (activeRowsByIdentity.get(identity) ?? 0) > 1);
    if (complete) {
      completeTeamCount++;
      completeRosterMemberCount += memberCount;
    } else {
      incompleteTeamCount++;
      incompleteRosterMemberCount += memberCount;
      missingMemberSlots += Math.max(0, input.requiredTeamSize - memberCount);
      if (memberCount !== input.requiredTeamSize) {
        blockers.push(`Team ${team.name} berisi ${memberCount}/${input.requiredTeamSize} member.`);
      }
      if (row.invalidIds.size > 0) {
        blockers.push(`Team ${team.name} memiliki member yang tidak eligible.`);
      }
    }
    row.eligibleIds.forEach((identity) => assignedUniqueIds.add(identity));
  }

  const unassignedEligibleCount = [...eligibleIds].filter(
    (identity) => !assignedUniqueIds.has(identity),
  ).length;
  const staleAssignmentCount = staleAssignmentIds.size;
  if (staleAssignmentCount > 0) {
    blockers.push(`${staleAssignmentCount} peserta eligible terhubung ke team yang tidak dipilih.`);
  }
  if (selectedTeams.size > 0 && unassignedEligibleCount > 0) {
    blockers.push(`${unassignedEligibleCount} peserta eligible belum memiliki team.`);
  }

  const validTeamSize = Number.isInteger(input.requiredTeamSize) && input.requiredTeamSize > 0;
  const expectedCompleteTeamCount = validTeamSize
    ? Math.floor(eligibleIds.size / input.requiredTeamSize)
    : 0;
  const remainderParticipantCount = validTeamSize
    ? eligibleIds.size % input.requiredTeamSize
    : eligibleIds.size;
  const warnings =
    remainderParticipantCount > 0
      ? [`${remainderParticipantCount} peserta eligible tersisa dari pembagian team penuh.`]
      : [];
  const rosterFingerprint = stablePreviewToken({
    selectedTeamIds: [...selectedTeamIds].sort(),
    roomPlayers: fingerprintRows.sort((a, b) => a.id.localeCompare(b.id)),
  });
  return {
    canGenerateBracket: blockers.length === 0,
    blockers: [...new Set(blockers)],
    warnings,
    selectedTeamIds,
    selectedTeamCount: selectedTeamIds.length,
    requiredTeamSize: input.requiredTeamSize,
    expectedCompleteTeamCount,
    completeTeamCount,
    incompleteTeamCount,
    eligibleParticipantCount: eligibleIds.size,
    assignedUniqueParticipantCount: assignedUniqueIds.size,
    unassignedEligibleCount,
    staleAssignmentCount,
    rosterMemberTotal: assignedUniqueIds.size,
    completeRosterMemberCount,
    incompleteRosterMemberCount,
    invalidMemberCount: invalidMemberIds.size,
    remainderParticipantCount,
    missingMemberSlots,
    duplicateAssignmentCount,
    duplicateIdentityCount,
    rosterFingerprint,
  };
}

export function validateStagePlan(
  stages: TournamentStagePlan[],
  participantCount: number,
  options: { allowUnselectedParticipants?: boolean } = {},
): { ok: true } | { ok: false; reason: string } {
  const hasEnoughParticipants = Number.isInteger(participantCount) && participantCount >= 2;
  if (!hasEnoughParticipants && !options.allowUnselectedParticipants) {
    return { ok: false, reason: "Minimal 2 participant terpilih." };
  }
  if (stages.length < 1 || stages.length > 4) {
    return { ok: false, reason: "Gunakan 1 sampai 4 stage." };
  }
  for (let index = 0; index < stages.length; index++) {
    const current = stages[index];
    if (current.order !== index + 1) {
      return { ok: false, reason: "Urutan stage harus berurutan mulai dari 1." };
    }
    if (!STAGE_TYPES.includes(current.type)) {
      return { ok: false, reason: "Stage type belum didukung." };
    }
    if (index === 0 && current.source !== "tournament") {
      return { ok: false, reason: "Stage pertama harus memakai participant tournament." };
    }
    if (index > 0 && current.source !== "previous_stage") {
      return { ok: false, reason: "Stage lanjutan harus berasal dari stage sebelumnya." };
    }
    const config = current.config;
    const maxTeamsPerGroup = config.maxTeamsPerGroup ?? 8;
    if (config.balanced && (!Number.isInteger(maxTeamsPerGroup) || maxTeamsPerGroup < 2)) {
      return { ok: false, reason: "Maksimal team per group minimal 2." };
    }
    const balancedSizes =
      config.balanced && hasEnoughParticipants
        ? resolveBalancedGroupSizes(participantCount, maxTeamsPerGroup)
        : [];
    const effectiveGroupCount = balancedSizes.length || config.groupCount;
    if (!Number.isInteger(config.bestOf) || config.bestOf < 1 || config.bestOf % 2 === 0) {
      return { ok: false, reason: "Best-of harus bilangan ganjil positif." };
    }
    if (
      config.finalBestOf !== undefined &&
      (!Number.isInteger(config.finalBestOf) ||
        config.finalBestOf < 1 ||
        config.finalBestOf % 2 === 0)
    ) {
      return { ok: false, reason: "Final best-of harus bilangan ganjil positif." };
    }
    if (
      !Number.isInteger(config.groupCount) ||
      config.groupCount < 1 ||
      (hasEnoughParticipants &&
        (effectiveGroupCount > participantCount || participantCount < effectiveGroupCount * 2))
    ) {
      return { ok: false, reason: "Setiap group membutuhkan minimal 2 participant." };
    }
    if (current.type !== "round_robin" && config.groupCount !== 1) {
      return { ok: false, reason: "Group count hanya berlaku untuk Round Robin." };
    }
    if (config.advancement) {
      const { topN, mode } = config.advancement;
      if (!Number.isInteger(topN) || topN < 1) {
        return { ok: false, reason: "Jumlah qualifier harus bilangan positif." };
      }
      if (mode === "overall" && effectiveGroupCount > 1) {
        return { ok: false, reason: "Top N Overall hanya tersedia untuk satu group." };
      }
      const qualifierCount =
        config.advancement.finalStageSize ??
        (mode === "per_group" ? topN * effectiveGroupCount : topN);
      if (
        config.advancement.finalStageSize !== undefined &&
        (!Number.isInteger(config.advancement.finalStageSize) ||
          config.advancement.finalStageSize < 1 ||
          (hasEnoughParticipants && config.advancement.finalStageSize > participantCount))
      ) {
        return { ok: false, reason: "Ukuran Final Stage tidak valid." };
      }
      if (
        config.advancement.finalStageSize !== undefined &&
        stages[index + 1]?.type === "double_elimination" &&
        Math.log2(config.advancement.finalStageSize) % 1 !== 0
      ) {
        return { ok: false, reason: "Double Elimination membutuhkan ukuran bracket pangkat 2." };
      }
      if (
        hasEnoughParticipants &&
        config.advancement.finalStageSize === undefined &&
        qualifierCount >= participantCount
      ) {
        return { ok: false, reason: "Qualifier harus lebih sedikit dari participant stage." };
      }
      if (
        hasEnoughParticipants &&
        mode === "per_group" &&
        topN >
          Math.min(
            ...(balancedSizes.length
              ? balancedSizes
              : [
                  ...Array.from({ length: effectiveGroupCount }, () =>
                    Math.floor(participantCount / effectiveGroupCount),
                  ),
                ]),
          )
      ) {
        return { ok: false, reason: "Top N per group melebihi kapasitas group terkecil." };
      }
      if (
        hasEnoughParticipants &&
        stages[index + 1]?.type === "double_elimination" &&
        qualifierCount < 4
      ) {
        return {
          ok: false,
          reason: "Double Elimination membutuhkan minimal 4 qualifier.",
        };
      }
      if (index === stages.length - 1) {
        return { ok: false, reason: "Stage terakhir tidak memerlukan advancement rule." };
      }
    } else if (index < stages.length - 1) {
      return { ok: false, reason: "Stage sebelum stage lanjutan membutuhkan advancement rule." };
    }
  }
  return { ok: true };
}

function sortedParticipants(
  participants: TournamentParticipantInput[],
): TournamentParticipantInput[] {
  return [...participants].sort(
    (a, b) =>
      (a.seed ?? Number.MAX_SAFE_INTEGER) - (b.seed ?? Number.MAX_SAFE_INTEGER) ||
      a.displayName.localeCompare(b.displayName) ||
      a.id.localeCompare(b.id),
  );
}

export function groupLabel(index: number): string {
  let value = index + 1;
  let label = "";
  while (value > 0) {
    value--;
    label = String.fromCharCode(65 + (value % 26)) + label;
    value = Math.floor(value / 26);
  }
  return label;
}

export function resolveQualifierSlots(groupSizes: number[], finalStageSize: number): number[] {
  if (
    groupSizes.length === 0 ||
    groupSizes.some((size) => !Number.isInteger(size) || size < 0) ||
    !Number.isInteger(finalStageSize) ||
    finalStageSize < 1 ||
    finalStageSize > groupSizes.reduce((sum, size) => sum + size, 0)
  ) {
    throw new Error("Ukuran qualifier group tidak valid.");
  }
  const slots = groupSizes.map(() => 0);
  for (let remaining = finalStageSize; remaining > 0; remaining--) {
    const candidate = slots
      .map((slot, index) => ({ index, slot, size: groupSizes[index] }))
      .filter(({ slot, size }) => slot < size)
      .sort((a, b) => a.slot - b.slot || b.size - a.size || a.index - b.index)[0];
    if (!candidate) throw new Error("Qualifier melebihi kapasitas group.");
    slots[candidate.index]++;
  }
  return slots;
}

function distributeGroups(participants: TournamentParticipantInput[], groupCount: number) {
  const groups = Array.from({ length: groupCount }, (_, index) => ({
    name: groupLabel(index),
    participantIds: [] as string[],
  }));
  const capacities = groups.map(
    (_, index) =>
      Math.floor(participants.length / groupCount) +
      (index < participants.length % groupCount ? 1 : 0),
  );
  const path =
    groupCount === 1
      ? [0]
      : [
          ...Array.from({ length: groupCount }, (_, index) => index),
          ...Array.from({ length: groupCount }, (_, index) => groupCount - index - 1),
        ];
  let index = 0;
  for (const participant of sortedParticipants(participants)) {
    while (capacities[path[index]] === 0) index = (index + 1) % path.length;
    const groupIndex = path[index];
    groups[groupIndex].participantIds.push(participant.id);
    capacities[groupIndex]--;
    index = (index + 1) % path.length;
  }
  return groups;
}

function persistedGroups(
  participants: TournamentParticipantInput[],
  groupCount: number,
): Array<{ name: string; participantIds: string[] }> | undefined {
  const groups = Array.from({ length: groupCount }, (_, index) => ({
    name: groupLabel(index),
    participantIds: [] as string[],
  }));
  const groupByName = new Map(groups.map((group) => [group.name, group]));
  if (
    participants.some((participant) => !participant.group || !groupByName.has(participant.group))
  ) {
    return undefined;
  }
  for (const participant of sortedParticipants(participants)) {
    groupByName.get(participant.group!)!.participantIds.push(participant.id);
  }
  if (groups.some((group) => group.participantIds.length < 2)) return undefined;
  return groups;
}

function resolveGroups(participants: TournamentParticipantInput[], groupCount: number) {
  return persistedGroups(participants, groupCount) ?? distributeGroups(participants, groupCount);
}

export function buildStagePreview(
  stagePlan: TournamentStagePlan,
  participants: TournamentParticipantInput[],
): StagePreview {
  if (participants.length < 2) throw new Error("Minimal 2 participant terpilih.");
  const ordered = sortedParticipants(participants);
  if (stagePlan.type === "round_robin") {
    if (stagePlan.config.balanced) {
      const maxPerGroup = stagePlan.config.maxTeamsPerGroup ?? 8;
      const groupCount = resolveBalancedGroupSizes(ordered.length, maxPerGroup).length;
      const groups =
        persistedGroups(ordered, groupCount) ??
        distributeTeamsIntoGroups(
          ordered.map((participant) => participant.id),
          maxPerGroup,
        ).map((participantIds, index) => ({ name: groupLabel(index), participantIds }));
      const matches: StagePreviewMatch[] = [];
      let matchNumber = 1;
      for (const group of groups) {
        for (const match of buildRoundRobinStructure(group.participantIds).matches) {
          matches.push({
            key: `g${group.name}-m${match.matchNumber}`,
            group: group.name,
            section: "round_robin",
            round: match.round,
            matchNumber: matchNumber++,
            participantAId: match.teamA,
            participantBId: match.teamB,
            status: "scheduled",
          });
        }
      }
      const minGroupSize = Math.min(...groups.map((group) => group.participantIds.length));
      return {
        matches,
        participantCount: ordered.length,
        requiredMinimum: minGroupSize >= 2 ? ordered.length : minGroupSize * 2,
        byeCount: 0,
        groups,
      };
    }
    const groups = resolveGroups(ordered, stagePlan.config.groupCount);
    const matches: StagePreviewMatch[] = [];
    let matchNumber = 1;
    for (const group of groups) {
      const structure = buildRoundRobinStructure(group.participantIds);
      for (const match of structure.matches) {
        matches.push({
          key: `g${group.name}-m${match.matchNumber}`,
          group: group.name,
          section: "round_robin",
          round: match.round,
          matchNumber: matchNumber++,
          participantAId: match.teamA,
          participantBId: match.teamB,
          status: "scheduled",
        });
      }
    }
    return {
      matches,
      participantCount: ordered.length,
      requiredMinimum: stagePlan.config.groupCount * 2,
      byeCount: 0,
      groups,
    };
  }

  if (stagePlan.type === "single_elimination") {
    const structure = buildSingleEliminationStructure(ordered.map((participant) => participant.id));
    const keyByNumber = new Map(
      structure.matches.map((match) => [match.matchNumber, `se-m${match.matchNumber}`]),
    );
    const matches: StagePreviewMatch[] = structure.matches.map((match) => ({
      key: keyByNumber.get(match.matchNumber)!,
      round: match.round,
      matchNumber: match.matchNumber,
      participantAId: match.teamA,
      participantBId: match.teamB,
      status: "scheduled",
      nextMatchKey:
        match.nextMatchNumber === undefined ? undefined : keyByNumber.get(match.nextMatchNumber),
      nextSlot: match.nextSlot,
    }));
    if (stagePlan.config.thirdPlace && structure.totalRounds >= 2) {
      const key = "se-third-place";
      const semifinals = matches.filter((match) => match.round === structure.totalRounds - 1);
      semifinals.forEach((match, index) => {
        match.loserNextMatchKey = key;
        match.loserNextSlot = index === 0 ? "A" : "B";
      });
      matches.push({
        key,
        section: "third_place",
        round: structure.totalRounds,
        matchNumber: Math.max(...matches.map((match) => match.matchNumber)) + 1,
        status: "scheduled",
      });
    }
    return {
      matches,
      participantCount: ordered.length,
      requiredMinimum: 2,
      bracketSize: nextPow2(ordered.length),
      byeCount: nextPow2(ordered.length) - ordered.length,
      groups: [],
    };
  }

  if (ordered.length < 4) throw new Error("Double elimination membutuhkan minimal 4 participant.");
  const bracketSize = nextPow2(ordered.length);
  const positions = seedPositions(bracketSize);
  const seats = positions.map((seed) =>
    seed <= ordered.length ? ordered[seed - 1].id : `__bye_${seed}__`,
  );
  const structure = buildDoubleEliminationStructure(seats);
  const keyByNumber = new Map(
    structure.matches.map((match) => [match.matchNumber, `de-m${match.matchNumber}`]),
  );
  const participantId = (value: string | undefined) =>
    value?.startsWith("__bye_") ? undefined : value;
  return {
    matches: structure.matches.map((match) => {
      const participantAId = participantId(match.teamA);
      const participantBId = participantId(match.teamB);
      const openingBye =
        match.section === "winner" &&
        match.round === 1 &&
        Boolean(participantAId) !== Boolean(participantBId);
      return {
        key: keyByNumber.get(match.matchNumber)!,
        section: match.section,
        round: match.round,
        matchNumber: match.matchNumber,
        participantAId,
        participantBId,
        status: openingBye ? "bye" : "scheduled",
        winnerParticipantId: openingBye ? (participantAId ?? participantBId) : undefined,
        nextMatchKey:
          match.nextMatchNumber === undefined ? undefined : keyByNumber.get(match.nextMatchNumber),
        nextSlot: match.nextSlot,
        loserNextMatchKey:
          match.loserNextMatchNumber === undefined
            ? undefined
            : keyByNumber.get(match.loserNextMatchNumber),
        loserNextSlot: match.loserNextSlot,
      };
    }),
    participantCount: ordered.length,
    requiredMinimum: 4,
    bracketSize,
    byeCount: bracketSize - ordered.length,
    groups: [],
  };
}

export type RoundRobinStanding = {
  participantId: string;
  played: number;
  wins: number;
  losses: number;
  points: number;
  gameWins: number;
  gameLosses: number;
  scoreDiff: number;
  rank: number;
};

export function orderQualifierIds(
  qualifierIds: string[],
  standings: Array<{ participantId: string; group?: string; rank: number }>,
  method: Exclude<SeedingMethod, "manual">,
): string[] {
  const qualifiers = new Set(qualifierIds);
  const byRank = new Map<number, Array<{ participantId: string; group?: string }>>();
  for (const row of standings) {
    if (!qualifiers.has(row.participantId)) continue;
    const group = byRank.get(row.rank) ?? [];
    group.push(row);
    byRank.set(row.rank, group);
  }
  const ordered = [...byRank.entries()]
    .sort(([rankA], [rankB]) => rankA - rankB)
    .flatMap(([rank, rows]) => {
      const sorted = rows.sort(
        (a, b) =>
          (a.group ?? "").localeCompare(b.group ?? "") ||
          a.participantId.localeCompare(b.participantId),
      );
      return method === "snake" && rank % 2 === 0 ? sorted.reverse() : sorted;
    })
    .map((row) => row.participantId);
  return ordered.length === qualifierIds.length ? ordered : qualifierIds;
}

export function rankRoundRobin(input: {
  participants: TournamentParticipantInput[];
  matches: Array<{
    participantAId: string;
    participantBId: string;
    scoreA: number;
    scoreB: number;
  }>;
  pointsWin: number;
  pointsLoss: number;
  topN: number;
}): {
  standings: RoundRobinStanding[];
  qualifierIds: string[];
  unresolvedParticipantIds: string[];
  canAdvance: boolean;
} {
  const rows = new Map<string, Omit<RoundRobinStanding, "rank">>();
  for (const participant of sortedParticipants(input.participants)) {
    rows.set(participant.id, {
      participantId: participant.id,
      played: 0,
      wins: 0,
      losses: 0,
      points: 0,
      gameWins: 0,
      gameLosses: 0,
      scoreDiff: 0,
    });
  }
  const headToHead = new Map<string, string>();
  for (const match of input.matches) {
    const a = rows.get(match.participantAId);
    const b = rows.get(match.participantBId);
    if (!a || !b || match.scoreA === match.scoreB) continue;
    a.played++;
    b.played++;
    a.gameWins += match.scoreA;
    a.gameLosses += match.scoreB;
    b.gameWins += match.scoreB;
    b.gameLosses += match.scoreA;
    a.scoreDiff += match.scoreA - match.scoreB;
    b.scoreDiff += match.scoreB - match.scoreA;
    const winner = match.scoreA > match.scoreB ? a : b;
    const loser = winner === a ? b : a;
    winner.wins++;
    winner.points += input.pointsWin;
    loser.losses++;
    loser.points += input.pointsLoss;
    headToHead.set([a.participantId, b.participantId].sort().join(":"), winner.participantId);
  }
  const primaryCompare = (
    a: Omit<RoundRobinStanding, "rank">,
    b: Omit<RoundRobinStanding, "rank">,
  ) => b.points - a.points || b.wins - a.wins;
  const scoreCompare = (a: Omit<RoundRobinStanding, "rank">, b: Omit<RoundRobinStanding, "rank">) =>
    b.scoreDiff - a.scoreDiff || b.gameWins - a.gameWins;
  const automaticTie = (a: Omit<RoundRobinStanding, "rank">, b: Omit<RoundRobinStanding, "rank">) =>
    primaryCompare(a, b) === 0 && scoreCompare(a, b) === 0;
  const ordered = [...rows.values()].sort((a, b) => {
    const primary = primaryCompare(a, b);
    if (primary !== 0) return primary;
    const direct = headToHead.get([a.participantId, b.participantId].sort().join(":"));
    if (direct === a.participantId) return -1;
    if (direct === b.participantId) return 1;
    return scoreCompare(a, b) || a.participantId.localeCompare(b.participantId);
  });
  const standings = ordered.map((row, index) => ({ ...row, rank: index + 1 }));
  const boundaryA = ordered[input.topN - 1];
  const boundaryB = ordered[input.topN];
  const unresolvedParticipantIds: string[] = [];
  if (boundaryA && boundaryB && automaticTie(boundaryA, boundaryB)) {
    const tied = ordered.filter((row) => automaticTie(row, boundaryA));
    const direct =
      tied.length === 2
        ? headToHead.get([tied[0].participantId, tied[1].participantId].sort().join(":"))
        : undefined;
    if (!direct) {
      unresolvedParticipantIds.push(...tied.map((row) => row.participantId));
    }
  }
  return {
    standings,
    qualifierIds:
      unresolvedParticipantIds.length === 0
        ? ordered.slice(0, input.topN).map((row) => row.participantId)
        : [],
    unresolvedParticipantIds,
    canAdvance: unresolvedParticipantIds.length === 0,
  };
}

export type TournamentEvent =
  | "open_registration"
  | "close_registration"
  | "mark_ready"
  | "start"
  | "complete"
  | "archive";

const TOURNAMENT_TRANSITIONS: Record<
  TournamentStatus,
  Partial<Record<TournamentEvent, TournamentStatus>>
> = {
  draft: { open_registration: "registration_open", archive: "archived" },
  registration_open: { close_registration: "registration_closed", archive: "archived" },
  registration_closed: {
    open_registration: "registration_open",
    mark_ready: "ready",
    archive: "archived",
  },
  ready: { start: "ongoing", archive: "archived" },
  ongoing: { complete: "completed" },
  completed: { archive: "archived" },
  archived: {},
};

export function tournamentTransition(
  state: TournamentStatus,
  event: TournamentEvent,
): { ok: true; state: TournamentStatus } | { ok: false; reason: string } {
  const next = TOURNAMENT_TRANSITIONS[state][event];
  return next
    ? { ok: true, state: next }
    : { ok: false, reason: `Transition ${state} + ${event} tidak diizinkan.` };
}

export function stablePreviewToken(input: unknown): string {
  const text = JSON.stringify(input);
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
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

// ---------------------------------------------------------------------------
// Per-match scheduling policy (pure).
//
// The canonical tournamentMatches.scheduledAt stores an optional ms epoch.
// Editing reuse is purely declarative here so the server mutation and any
// future consumer agree on one verdict, and so the rule table is testable:
//   A. unscheduled unfinished match  → may be scheduled
//   B. scheduled unfinished match    → may be rescheduled
//   C. scheduled unfinished match    → may be cleared (explicit null)
//   D. finished match                → schedule is historical; no edit
//   E. past timestamp (unfinished)   → allowed but requires confirmation
//   F. future timestamp              → allowed, no confirmation
//   G. no current schedule + clear   → noop (never stores undefined/0 as a value)
//   H. unknown/bye lifecycle         → denied (valid at match existence time)
// Results never touch the schedule; continuing a match resolves participants
// but leaves scheduledAt alone.
// ---------------------------------------------------------------------------

export type MatchScheduleVerdict =
  | { ok: true; action: "set" | "clear" | "noop"; requiresPastConfirmation: boolean }
  | { ok: false; reason: string };

export function resolveMatchScheduleEditPolicy(input: {
  matchStatus: string;
  requestedScheduledAt: number | null;
  currentScheduledAt?: number;
  now: number;
}): MatchScheduleVerdict {
  if (input.matchStatus === "finished") {
    return { ok: false, reason: "Match sudah selesai. Jadwal sudah tidak bisa diubah." };
  }
  if (input.matchStatus !== "scheduled") {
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
