// Pre-mabar room sanity checker.
//
// Pure / deterministic / no I/O. Aggregates a small set of invariant
// probes the admin can eyeball before sharing the room link. Does NOT
// mutate, deploy, or auto-fix anything — only reports.
//
// Severity ladder:
//   ok      — no observable problem
//   warning — data smells (stale ref, undersize team, dup nickname,
//              over-capacity, excluded-with-team) — admin should look
//              but mabar can run
//   error   — hard invariant violation (>5 active per team) — should
//              be fixed before the mabar starts
//
// `overall` = max severity across all checks.
//
// See `room-health-check.test.ts` for the canonical contract (16
// specs).

import type { Player } from "./players";
import type { BracketMatchRow } from "./brackets";
import { isExcludedFromActive } from "./player-status";

export type HealthSeverity = "ok" | "warning" | "error";

export type HealthCheck = {
  id: HealthCheckId;
  severity: HealthSeverity;
  /** Short admin-facing copy (Indonesian). Always set. */
  message: string;
  /**
   * Optional list of specifics — team names, nicknames, etc. — that
   * triggered the warning/error. Empty when severity is ok.
   */
  details?: string[];
};

export type HealthCheckId =
  | "team-overflow"
  | "team-undersized"
  | "duplicate-nicknames"
  | "mvp-stale"
  | "over-capacity"
  | "excluded-with-team";

export type RoomHealth = {
  overall: HealthSeverity;
  checks: HealthCheck[];
};

export type HealthCheckInput = {
  room: { maxPlayers: number; status?: string };
  players: Player[];
  matches: BracketMatchRow[];
};

const ACTIVE_TEAM_MAX = 5;
const SEVERITY_RANK: Record<HealthSeverity, number> = {
  ok: 0,
  warning: 1,
  error: 2,
};

function maxSeverity(a: HealthSeverity, b: HealthSeverity): HealthSeverity {
  return SEVERITY_RANK[a] >= SEVERITY_RANK[b] ? a : b;
}

function normalizeNickname(s: string): string {
  return s.trim().toLowerCase();
}

function isActive(p: Player): boolean {
  return p.is_valid && !isExcludedFromActive(p.status);
}

// ---------------------------------------------------------------------------
// Individual checks
// ---------------------------------------------------------------------------

function checkTeamOverflow(players: Player[]): HealthCheck {
  const counts = new Map<string, number>();
  for (const p of players) {
    if (!p.team_name) continue;
    if (!isActive(p)) continue;
    counts.set(p.team_name, (counts.get(p.team_name) ?? 0) + 1);
  }
  const overflowing: string[] = [];
  for (const [team, n] of counts) {
    if (n > ACTIVE_TEAM_MAX) overflowing.push(`${team} (${n} player aktif)`);
  }
  if (overflowing.length === 0) {
    return {
      id: "team-overflow",
      severity: "ok",
      message: "Tidak ada team yang melebihi 5 player aktif.",
    };
  }
  return {
    id: "team-overflow",
    severity: "error",
    message: "Ada team dengan lebih dari 5 player aktif.",
    details: overflowing.sort(),
  };
}

function checkTeamUndersized(
  players: Player[],
  matches: BracketMatchRow[],
): HealthCheck {
  // Only flag a team that has been bracketed in a real (non-Bye)
  // match and currently has fewer than 5 active players.
  const scheduled = new Set<string>();
  for (const m of matches) {
    if (m.status === "Bye") continue;
    if (m.teamAName) scheduled.add(m.teamAName);
    if (m.teamBName) scheduled.add(m.teamBName);
  }
  if (scheduled.size === 0) {
    return {
      id: "team-undersized",
      severity: "ok",
      message: "Tidak ada team yang kekurangan player aktif.",
    };
  }
  const counts = new Map<string, number>();
  for (const t of scheduled) counts.set(t, 0);
  for (const p of players) {
    if (!p.team_name || !scheduled.has(p.team_name)) continue;
    if (!isActive(p)) continue;
    counts.set(p.team_name, (counts.get(p.team_name) ?? 0) + 1);
  }
  const undersized: string[] = [];
  for (const [team, n] of counts) {
    if (n < ACTIVE_TEAM_MAX) {
      undersized.push(`${team} (${n}/5 player aktif)`);
    }
  }
  if (undersized.length === 0) {
    return {
      id: "team-undersized",
      severity: "ok",
      message: "Semua team yang dijadwalkan match sudah 5 player aktif.",
    };
  }
  return {
    id: "team-undersized",
    severity: "warning",
    message: "Ada team yang dijadwalkan match tapi kurang dari 5 player aktif.",
    details: undersized.sort(),
  };
}

function checkDuplicateNicknames(players: Player[]): HealthCheck {
  const seen = new Map<string, string[]>(); // normalized → original nicknames
  for (const p of players) {
    if (!p.is_valid) continue;
    const key = normalizeNickname(p.nickname);
    if (!key) continue;
    const arr = seen.get(key) ?? [];
    arr.push(p.nickname);
    seen.set(key, arr);
  }
  const dups: string[] = [];
  for (const [, originals] of seen) {
    if (originals.length > 1) {
      dups.push(`${originals[0]} (${originals.length}x)`);
    }
  }
  if (dups.length === 0) {
    return {
      id: "duplicate-nicknames",
      severity: "ok",
      message: "Tidak ada nickname duplikat.",
    };
  }
  return {
    id: "duplicate-nicknames",
    severity: "warning",
    message: "Ada nickname duplikat (case + spasi diabaikan).",
    details: dups.sort(),
  };
}

function checkMvpStale(
  players: Player[],
  matches: BracketMatchRow[],
): HealthCheck {
  const stale: string[] = [];
  const playerById = new Map(players.map((p) => [p.id, p]));
  for (const m of matches) {
    if (!m.mvpPlayerId) continue;
    const player = playerById.get(m.mvpPlayerId);
    const label = `Match ${m.matchNumber} (R${m.round})`;
    if (!player) {
      stale.push(`${label}: MVP tidak ditemukan`);
      continue;
    }
    const matchTeams = [m.teamAName, m.teamBName].filter(
      (t): t is string => Boolean(t),
    );
    if (matchTeams.length > 0 && !matchTeams.includes(player.team_name)) {
      stale.push(`${label}: MVP bukan dari team ${matchTeams.join(" / ")}`);
    }
  }
  if (stale.length === 0) {
    return {
      id: "mvp-stale",
      severity: "ok",
      message: "Semua MVP terhubung ke player yang valid.",
    };
  }
  return {
    id: "mvp-stale",
    severity: "warning",
    message: "MVP merujuk ke player yang sudah dihapus atau bukan peserta match.",
    details: stale.sort(),
  };
}

function checkOverCapacity(input: HealthCheckInput): HealthCheck {
  const valid = input.players.filter((p) => p.is_valid).length;
  if (valid <= input.room.maxPlayers) {
    return {
      id: "over-capacity",
      severity: "ok",
      message: `Total player valid (${valid}) masih dalam kapasitas room.`,
    };
  }
  return {
    id: "over-capacity",
    severity: "warning",
    message: `Player valid (${valid}) melebihi maxPlayers (${input.room.maxPlayers}).`,
  };
}

function checkExcludedWithTeam(players: Player[]): HealthCheck {
  // Splitter clears team_name on regenerate, but a player flipped to
  // Batal/No-show AFTER split keeps their stale team_name. Render-time
  // clamp + isExcludedFromActive hide them, but the data is smelly.
  const ghosts: string[] = [];
  for (const p of players) {
    if (!p.is_valid) continue;
    if (!p.team_name) continue;
    if (isExcludedFromActive(p.status)) {
      ghosts.push(`${p.nickname} (${p.status} di team ${p.team_name})`);
    }
  }
  if (ghosts.length === 0) {
    return {
      id: "excluded-with-team",
      severity: "ok",
      message: "Tidak ada player Batal/No-show yang masih nempel ke team.",
    };
  }
  return {
    id: "excluded-with-team",
    severity: "warning",
    message:
      "Ada player Batal/No-show yang masih punya team_name. Aman secara render, tapi sebaiknya promote/restore atau Acak Ulang.",
    details: ghosts.sort(),
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function getRoomHealthCheck(input: HealthCheckInput): RoomHealth {
  const checks: HealthCheck[] = [
    checkTeamOverflow(input.players),
    checkTeamUndersized(input.players, input.matches),
    checkDuplicateNicknames(input.players),
    checkMvpStale(input.players, input.matches),
    checkOverCapacity(input),
    checkExcludedWithTeam(input.players),
  ];
  let overall: HealthSeverity = "ok";
  for (const c of checks) overall = maxSeverity(overall, c.severity);
  return { overall, checks };
}
