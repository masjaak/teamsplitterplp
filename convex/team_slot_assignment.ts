export const CORE_TEAM_SLOT_ROLES = [
  "Roamer",
  "Jungler",
  "Midlaner",
  "Goldlaner",
  "Explaner",
] as const;

export type CoreTeamSlotRole = (typeof CORE_TEAM_SLOT_ROLES)[number];

type GuardResult = { allowed: true } | { allowed: false; reason: string };

const EXCLUDED_STATUSES = new Set(["Batal", "No-show"]);

export function isCoreTeamSlotRole(role: string): role is CoreTeamSlotRole {
  return (CORE_TEAM_SLOT_ROLES as readonly string[]).includes(role);
}

export function targetTeamExistsForSlotAssignment(input: {
  targetTeamName: string;
  playerTeamNames: string[];
  knownTeamNames?: string[];
}): boolean {
  const target = input.targetTeamName.trim().toLowerCase();
  if (!target) return false;
  return [...input.playerTeamNames, ...(input.knownTeamNames ?? [])].some(
    (name) => name.trim().toLowerCase() === target,
  );
}

export function canAssignRoomPlayerToTeamSlot(input: {
  player: {
    isValid: boolean;
    status?: string;
    teamName?: string;
    assignedRole?: string;
  };
  targetTeamName: string;
  targetRole: string;
  targetTeamExists: boolean;
  occupiedByOtherPlayer: boolean;
}): GuardResult {
  const teamName = input.targetTeamName.trim();
  const role = input.targetRole.trim();
  if (!input.player.isValid) {
    return { allowed: false, reason: "Player belum valid." };
  }
  if (EXCLUDED_STATUSES.has(input.player.status ?? "")) {
    return { allowed: false, reason: "Player Batal/No-show harus direstore dulu." };
  }
  if (!teamName) {
    return { allowed: false, reason: "Team tujuan belum dipilih." };
  }
  if (!input.targetTeamExists) {
    return {
      allowed: false,
      reason: "Generate/split team dulu sebelum assign slot.",
    };
  }
  if (!isCoreTeamSlotRole(role)) {
    return { allowed: false, reason: "Role slot tidak valid." };
  }
  if (input.occupiedByOtherPlayer) {
    return { allowed: false, reason: "Slot team sudah terisi." };
  }
  const currentTeam = input.player.teamName?.trim() ?? "";
  const currentRole = input.player.assignedRole?.trim() ?? "";
  if (currentTeam === teamName && currentRole === role) {
    return { allowed: false, reason: "Player sudah berada di slot ini." };
  }
  return { allowed: true };
}

export function canMoveRoomPlayerToReserve(input: {
  player: {
    isValid: boolean;
    teamName?: string;
    assignedRole?: string;
  };
}): GuardResult {
  if (!input.player.isValid) {
    return { allowed: false, reason: "Player belum valid." };
  }
  const hasTeam = Boolean(input.player.teamName?.trim());
  const hasRole = Boolean(input.player.assignedRole?.trim());
  if (!hasTeam && !hasRole) {
    return { allowed: false, reason: "Player sudah berada di Cadangan." };
  }
  return { allowed: true };
}
