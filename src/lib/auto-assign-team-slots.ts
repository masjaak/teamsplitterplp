import { CORE_ROLES, type CoreRole, type Player } from "./players";
import { isExcludedFromActive } from "./player-status";
import type { SplitResult } from "./team-splitter";

export type AutoSlotAssignment = {
  playerId: string;
  teamName: string;
  assignedRole: CoreRole;
};

export type AutoSlotPlan = {
  assignments: AutoSlotAssignment[];
  message: string;
};

const STATUS_PRIORITY: Record<string, number> = {
  Ready: 0,
  Tentative: 1,
  Cadangan: 2,
};

function roleMatches(player: Player, role: CoreRole): boolean {
  return player.main_role === role || player.secondary_role === role;
}

function candidateScore(player: Player, role: CoreRole): number {
  const status = STATUS_PRIORITY[player.status] ?? 3;
  const rolePenalty = roleMatches(player, role) ? 0 : 10;
  return status + rolePenalty;
}

function compareCandidates(role: CoreRole) {
  return (a: Player, b: Player) => {
    const score = candidateScore(a, role) - candidateScore(b, role);
    if (score !== 0) return score;
    const created = a.created_at.localeCompare(b.created_at);
    if (created !== 0) return created;
    return a.nickname.localeCompare(b.nickname);
  };
}

/**
 * State machine: AdminAutoAssignSlots
 * States:
 * - NoSlots: no visible split/team-slot structure exists.
 * - NoEligiblePlayers: slots exist, but every room player is invalid,
 *   excluded, or already assigned.
 * - Assignable: eligible players are placed into the first empty visible
 *   team slots without moving current players or overwriting occupied slots.
 */
export function planAutoAssignRoomPlayersToTeamSlots(input: {
  result: SplitResult | null;
  teamNames: string[];
  players: Player[];
}): AutoSlotPlan {
  if (!input.result || input.result.teams.length === 0) {
    return {
      assignments: [],
      message: "Buat struktur bracket dulu sebelum auto assign.",
    };
  }

  const emptySlots: Array<{ teamName: string; role: CoreRole }> = [];
  input.result.teams.forEach((team, index) => {
    const teamName = (input.teamNames[index] ?? "").trim();
    if (!teamName) return;
    for (const slot of team.slots) {
      if (slot.player) continue;
      if (!(CORE_ROLES as readonly string[]).includes(slot.role)) continue;
      emptySlots.push({ teamName, role: slot.role });
    }
  });

  if (emptySlots.length === 0) {
    return {
      assignments: [],
      message: "Belum ada slot team yang bisa diisi.",
    };
  }

  const remaining = input.players.filter(
    (p) => p.is_valid && !isExcludedFromActive(p.status) && !(p.team_name ?? "").trim(),
  );
  if (remaining.length === 0) {
    return {
      assignments: [],
      message: "Tidak ada player valid yang bisa di-auto assign.",
    };
  }

  const assignments: AutoSlotAssignment[] = [];
  for (const slot of emptySlots) {
    if (remaining.length === 0) break;
    remaining.sort(compareCandidates(slot.role));
    const [picked] = remaining.splice(0, 1);
    assignments.push({
      playerId: picked.id,
      teamName: slot.teamName,
      assignedRole: slot.role,
    });
  }

  return {
    assignments,
    message:
      assignments.length > 0
        ? `${assignments.length} player di-auto assign ke slot kosong.`
        : "Tidak ada player valid yang bisa di-auto assign.",
  };
}
