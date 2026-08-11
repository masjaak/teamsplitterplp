import {
  CORE_ROLES,
  type CoreRole,
  type Player,
  rankWeight,
} from "./players";
import { getBrandedTeam } from "./branded-teams";

export type TeamSlot = {
  role: CoreRole;
  player: Player | null;
  forced: boolean; // true if player's main/secondary doesn't match
};

export type Team = {
  index: number;
  slots: TeamSlot[];
  note: string;
};

export type SplitResult = {
  teams: Team[];
  waitingList: Player[];
};

// rankWeight is now imported from `./players` (safe: returns the
// middle of the ladder for unknown / legacy values so a stray
// invalid rank can't skew the team-balance averaging into NaN
// territory).

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Sort priority: Ready > Tentative > Cadangan.
 * Within same status, shuffle if reshuffle=true.
 */
function buildPool(players: Player[], reshuffle: boolean): Player[] {
  const valid = players.filter((p) => p.is_valid);
  const buckets: Record<string, Player[]> = { Ready: [], Tentative: [], Cadangan: [] };
  valid.forEach((p) => buckets[p.status]?.push(p));
  const order = ["Ready", "Tentative", "Cadangan"] as const;
  return order.flatMap((s) => (reshuffle ? shuffle(buckets[s]) : buckets[s]));
}

function pickForSlot(
  role: CoreRole,
  pool: Player[],
  teamAvgRank: number | null,
): { idx: number; forced: boolean } | null {
  // 1. main role match
  let candidates = pool.map((p, idx) => ({ p, idx })).filter(({ p }) => p.main_role === role);
  let forced = false;
  // 2. secondary role match
  if (candidates.length === 0) {
    candidates = pool.map((p, idx) => ({ p, idx })).filter(({ p }) => p.secondary_role === role);
  }
  // 3. flex
  if (candidates.length === 0) {
    candidates = pool
      .map((p, idx) => ({ p, idx }))
      .filter(({ p }) => p.main_role === "Flex" || p.secondary_role === "Flex");
  }
  // 4. any (forced)
  if (candidates.length === 0) {
    candidates = pool.map((p, idx) => ({ p, idx }));
    forced = true;
  }
  if (candidates.length === 0) return null;

  // Rank balancing: pick the candidate whose rank brings team closest to global avg
  if (teamAvgRank !== null && candidates.length > 1) {
    candidates.sort((a, b) => {
      const da = Math.abs(rankWeight(a.p.rank) - teamAvgRank);
      const db = Math.abs(rankWeight(b.p.rank) - teamAvgRank);
      return da - db;
    });
  }
  return { idx: candidates[0].idx, forced };
}

function computeNote(slots: TeamSlot[]): string {
  const filled = slots.filter((s) => s.player);
  if (filled.length < 5) {
    const missing = slots.filter((s) => !s.player).map((s) => s.role);
    if (missing.length === 1) return `Kurang ${missing[0]}.`;
    return `Kurang ${missing.join(", ")}.`;
  }
  const anyForced = slots.some((s) => s.forced);
  if (anyForced) {
    // Detect duplicate main_role concentration
    const roleCounts: Record<string, number> = {};
    slots.forEach((s) => {
      if (s.player) roleCounts[s.player.main_role] = (roleCounts[s.player.main_role] ?? 0) + 1;
    });
    if (Object.values(roleCounts).some((c) => c >= 3)) return "Terlalu banyak role yang sama.";
    return "Role belum ideal, tapi masih bisa jalan.";
  }
  return "Tim cukup balance.";
}

export type SplitOptions = {
  /**
   * When true, players who registered as a squad (registered_team_name set)
   * stay together as intact teams; only solo players are balanced into the
   * remaining slots. Default false → original "break all" behavior.
   */
  preserveRegisteredTeams?: boolean;
};

export function splitTeams(
  players: Player[],
  reshuffle = false,
  opts: SplitOptions = {},
): SplitResult {
  if (opts.preserveRegisteredTeams) {
    return splitTeamsPreserve(players, reshuffle);
  }
  const pool = buildPool(players, reshuffle);
  const teams: Team[] = [];

  if (pool.length < 5) return { teams: [], waitingList: pool };

  const teamCount = Math.floor(pool.length / 5);
  const remaining = [...pool];
  const globalAvg = remaining.reduce((s, p) => s + rankWeight(p.rank), 0) / remaining.length;

  for (let t = 0; t < teamCount; t++) {
    const slots: TeamSlot[] = CORE_ROLES.map((role) => ({ role, player: null, forced: false }));
    for (const slot of slots) {
      const filledCount = slots.filter((s) => s.player).length;
      const teamAvg =
        filledCount === 0
          ? globalAvg
          : slots.reduce((s, x) => s + (x.player ? rankWeight(x.player.rank) : 0), 0) / filledCount;
      // Target rank that balances toward global avg
      const target = globalAvg * (filledCount + 1) - teamAvg * filledCount;
      const pick = pickForSlot(slot.role, remaining, target);
      if (!pick) break;
      slot.player = remaining[pick.idx];
      slot.forced = pick.forced;
      remaining.splice(pick.idx, 1);
    }
    teams.push({ index: t + 1, slots, note: computeNote(slots) });
  }

  return { teams, waitingList: remaining };
}

// ---------------------------------------------------------------------------
// Preserve Registered Teams (Phase 7.2)
//
// Keeps self-registered squads intact and only balances solo players into
// the remaining teams using the EXISTING splitTeams() engine. Registered
// reserves (status "Cadangan") stay benched in the waiting list, available
// to the unchanged promote/substitute flow.
// ---------------------------------------------------------------------------

/** Fill CORE_ROLES from a squad's members, keeping the squad as-is (no cross-team rank target). */
function seedTeamFromMembers(members: Player[]): { slots: TeamSlot[]; overflow: Player[] } {
  const slots: TeamSlot[] = CORE_ROLES.map((role) => ({ role, player: null, forced: false }));
  const remaining = [...members];
  for (const slot of slots) {
    const pick = pickForSlot(slot.role, remaining, null);
    if (!pick) break;
    slot.player = remaining[pick.idx];
    slot.forced = pick.forced;
    remaining.splice(pick.idx, 1);
  }
  return { slots, overflow: remaining };
}

function splitTeamsPreserve(players: Player[], reshuffle: boolean): SplitResult {
  const valid = players.filter((p) => p.is_valid);
  const groups = new Map<string, Player[]>();
  const solo: Player[] = [];
  for (const p of valid) {
    const team = (p.registered_team_name ?? "").trim();
    if (team) {
      const arr = groups.get(team) ?? [];
      arr.push(p);
      groups.set(team, arr);
    } else {
      solo.push(p);
    }
  }

  const teams: Team[] = [];
  const waitingList: Player[] = [];

  for (const members of groups.values()) {
    const mains = members.filter((m) => m.status !== "Cadangan");
    const reserves = members.filter((m) => m.status === "Cadangan");
    if (mains.length === 0) {
      waitingList.push(...reserves);
      continue;
    }
    const { slots, overflow } = seedTeamFromMembers(mains);
    teams.push({ index: 0, slots, note: computeNote(slots) });
    waitingList.push(...overflow, ...reserves);
  }

  // Solo players go through the unchanged balancer.
  const soloResult = splitTeams(solo, reshuffle);
  teams.push(...soloResult.teams);
  waitingList.push(...soloResult.waitingList);

  // Sequential numbering across preserved + solo teams.
  teams.forEach((t, i) => {
    t.index = i + 1;
  });

  return { teams, waitingList };
}

/** Place a fixed set of members into CORE_ROLES slots by their assigned_role
 *  (fallback: first open slot). Reconstructs an already-formed team. */
function reconstructTeam(members: Player[]): Team {
  const slots: TeamSlot[] = CORE_ROLES.map((role) => ({ role, player: null, forced: false }));
  const roleMatch = (p: Player, role: CoreRole) =>
    p.main_role === role || p.secondary_role === role;
  const placed = new Set<string>();
  for (const m of members) {
    const r = (m.assigned_role ?? "") as CoreRole;
    const slot = slots.find((s) => s.role === r && !s.player);
    if (slot) {
      slot.player = m;
      slot.forced = !roleMatch(m, slot.role);
      placed.add(m.id);
    }
  }
  for (const m of members) {
    if (placed.has(m.id)) continue;
    const slot = slots.find((s) => !s.player);
    if (slot) {
      slot.player = m;
      slot.forced = !roleMatch(m, slot.role);
    }
  }
  return { index: 0, slots, note: computeNote(slots) };
}

/**
 * Incremental ("additive") Split Team. Players already on a team
 * (team_name set) stay put — clicking Split again NEVER reshuffles them.
 * Only un-teamed players are placed:
 *   1. fill empty slots in incomplete existing teams,
 *   2. registered squads form intact teams; solos balance into new teams,
 *   3. the final < 5 leftover becomes ONE partial team (visible in the list).
 * Reserves (Cadangan) stay benched in the waiting list.
 */
export function splitTeamsIncremental(players: Player[], reshuffle = false): SplitResult {
  const valid = players.filter((p) => p.is_valid);
  const frozenGroups = new Map<string, Player[]>();
  const unassigned: Player[] = [];
  for (const p of valid) {
    const tn = (p.team_name ?? "").trim();
    if (tn) {
      const arr = frozenGroups.get(tn) ?? [];
      arr.push(p);
      frozenGroups.set(tn, arr);
    } else {
      unassigned.push(p);
    }
  }

  const consumed = new Set<string>();
  const frozenTeams = [...frozenGroups].map(([name, members]) => ({
    name: name.trim().toLowerCase(),
    team: reconstructTeam(members),
  }));
  const registeredOrder = buildPool(
    unassigned.filter(
      (p) => (p.registered_team_name ?? "").trim() && p.status !== "Cadangan",
    ),
    reshuffle,
  );
  // Solos eligible to fill incomplete existing teams (no squad, not benched).
  const soloOrder = buildPool(
    unassigned.filter(
      (p) => !(p.registered_team_name ?? "").trim() && p.status !== "Cadangan",
    ),
    reshuffle,
  );
  for (const { name, team } of frozenTeams) {
    for (const slot of team.slots) {
      if (slot.player) continue;
      const registered = registeredOrder.filter(
        (p) =>
          !consumed.has(p.id) &&
          (p.registered_team_name ?? "").trim().toLowerCase() === name,
      );
      const avail =
        registered.length > 0
          ? registered
          : soloOrder.filter((p) => !consumed.has(p.id));
      const pick = pickForSlot(slot.role, avail, null);
      if (!pick) continue;
      const chosen = avail[pick.idx];
      slot.player = chosen;
      slot.forced = pick.forced;
      consumed.add(chosen.id);
    }
    team.note = computeNote(team.slots);
  }
  const teams = frozenTeams.map(({ team }) => team);

  // Remaining un-teamed (registered squads + leftover solos + reserves) → preserve engine.
  const remaining = unassigned.filter((p) => !consumed.has(p.id));
  const fresh = splitTeamsPreserve(remaining, reshuffle);
  teams.push(...fresh.teams);

  // Leftover non-reserve players → ONE partial team; reserves stay waiting.
  const leftoverMains = fresh.waitingList.filter((p) => p.status !== "Cadangan");
  const waitingList = fresh.waitingList.filter((p) => p.status === "Cadangan");
  if (leftoverMains.length > 0) {
    teams.push(reconstructTeam(leftoverMains.slice(0, 5)));
    waitingList.push(...leftoverMains.slice(5));
  }

  teams.forEach((t, i) => (t.index = i + 1));
  return { teams, waitingList };
}

export function formatWhatsApp(
  result: SplitResult,
  opts: {
    title?: string;
    mabarTime?: string;
    /**
     * If true, fall back to the canonical pool position when no
     * `teamNames` override is provided.
     */
    branded?: boolean;
    /**
     * Per-team display names indexed by team.index - 1. Pass the
     * actual shuffled selection so the WhatsApp text matches what the
     * UI shows / what's persisted on players. Takes precedence over
     * `branded`.
     */
    teamNames?: string[];
  } = {},
): string {
  const title = opts.title ?? "MABAR PAK LOGIN PAK";
  const mabarTime = opts.mabarTime ?? "21.00 WIB";
  const branded = opts.branded === true;
  const teamNames = opts.teamNames ?? [];
  const lines: string[] = [];
  lines.push(`${title.toUpperCase()} - JAM ${mabarTime}`);
  lines.push("");
  result.teams.forEach((team) => {
    const explicit = teamNames[team.index - 1];
    if (explicit) {
      lines.push(explicit.toUpperCase());
    } else if (branded) {
      lines.push(getBrandedTeam(team.index).name.toUpperCase());
    } else {
      lines.push(`TEAM ${team.index}`);
    }
    team.slots.forEach((slot) => {
      if (slot.player) {
        lines.push(`${slot.role}: ${slot.player.name} / ${slot.player.nickname}`);
      } else {
        lines.push(`${slot.role}: -`);
      }
    });
    lines.push("");
  });
  if (result.waitingList.length > 0) {
    lines.push("WAITING LIST");
    result.waitingList.forEach((p, i) => {
      lines.push(`${i + 1}. ${p.name} / ${p.nickname} / ${p.main_role}`);
    });
    lines.push("");
  }
  lines.push("CATATAN");
  lines.push("- Join sesuai team yang sudah dibagi.");
  lines.push("- Kalau belum masuk team, tunggu arahan admin.");
  lines.push("- Jangan rebutan role, sudah dibagi biar lebih rapi.");
  return lines.join("\n");
}

export function exportCsv(players: Player[]): string {
  const headers = [
    "name",
    "nickname",
    "main_role",
    "secondary_role",
    "rank",
    "status",
    "is_valid",
    "created_at",
  ];
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = players.map((p) =>
    [
      p.name,
      p.nickname,
      p.main_role,
      p.secondary_role ?? "",
      p.rank,
      p.status,
      p.is_valid,
      p.created_at,
    ]
      .map(esc)
      .join(","),
  );
  return [headers.join(","), ...rows].join("\n");
}
