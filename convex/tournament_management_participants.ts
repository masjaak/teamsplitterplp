import type {
  ParticipantMode,
  RoomTournamentEntrant,
  TeamParticipantProjectionInput,
  TeamParticipantProjectionRow,
  TournamentParticipantInput,
  TournamentTeamReadiness,
  TournamentTeamRosterPlayer,
} from "./tournament_management_types";
import { stablePreviewToken } from "./tournament_management_preview_token";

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

const normalizeTeamKey = (value?: string) => value?.trim().toLowerCase() ?? "";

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
    const valid = player.isValid !== false && !["Batal", "No-show"].includes(player.status ?? "");
    const eligible = valid && player.status !== "Cadangan";
    if (!eligible) continue;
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
      const duplicate = eligible && (identityCounts.get(canonicalId) ?? 0) > 1;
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
    // Waitlisted registrants are not playing (like Cadangan) and must not block team readiness.
    const eligible =
      player.isValid && !["Batal", "No-show", "Cadangan", "Waitlist"].includes(player.status);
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
