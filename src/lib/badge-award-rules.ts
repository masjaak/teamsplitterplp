// Phase 9 — Badge award rules (pure).
//
// Given a finished bracket + the player roster, derive who deserves
// which badge tier. Caller (admin action) persists the resulting
// awards; this module just decides.
//
// Rules implemented:
//   1. Champion tier — every player whose teamName matches the
//      bracket's championTeamName when the bracket is Finished.
//   2. Finalist tier (optional follow-on) — every player on the
//      runner-up team in the grand final. Off by default; rule kept
//      pure so tests document intent.
//
// MVP tier remains MANUAL via `setMatchMvp` per match — the per-match
// MVP decision is qualitative and not derivable from scores alone.

export type PlayerLite = {
  _id: string;
  nickname: string;
  teamName?: string | null;
};

export type BracketLite = {
  status: string; // "Draft" | "Active" | "Finished"
  championTeamName?: string | null;
  runnerUpTeamName?: string | null;
};

export type BadgeAward = {
  nicknameNorm: string;
  displayName?: string;
  tier: "champion" | "finalist" | "mvp";
  label: string;
  season?: number;
};

/** Normalise nickname for case-insensitive match against playerBadges. */
export function normaliseNickname(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, "");
}

/**
 * Pure derivation. Returns the list of badge awards that SHOULD
 * exist after this bracket finishes. Does NOT dedupe against
 * existing awards — caller filters with the live DB before insert.
 *
 * Defensive on edge cases:
 *   - Bracket not Finished → returns []
 *   - championTeamName missing → returns []
 *   - Player roster empty → returns []
 */
export function deriveBracketBadgeAwards(input: {
  bracket: BracketLite;
  players: PlayerLite[];
  season?: number;
  includeFinalists?: boolean;
}): BadgeAward[] {
  const { bracket, players, season, includeFinalists } = input;

  if (bracket.status !== "Finished") return [];
  if (!bracket.championTeamName) return [];
  if (players.length === 0) return [];

  const awards: BadgeAward[] = [];
  const championTeam = bracket.championTeamName;
  const seasonLabel = season ? `S${season}` : "";

  // 1. Champion badge per champion-team player.
  for (const p of players) {
    if (!p.teamName) continue;
    if (p.teamName === championTeam) {
      awards.push({
        nicknameNorm: normaliseNickname(p.nickname),
        displayName: p.nickname,
        tier: "champion",
        label: seasonLabel
          ? `Juara ${seasonLabel}`
          : `Juara — ${championTeam}`,
        season,
      });
    }
  }

  // 2. Finalist badge — opt-in.
  if (
    includeFinalists &&
    bracket.runnerUpTeamName &&
    bracket.runnerUpTeamName !== championTeam
  ) {
    for (const p of players) {
      if (!p.teamName) continue;
      if (p.teamName === bracket.runnerUpTeamName) {
        awards.push({
          nicknameNorm: normaliseNickname(p.nickname),
          displayName: p.nickname,
          tier: "finalist",
          label: seasonLabel
            ? `Finalist ${seasonLabel}`
            : `Finalist — ${bracket.runnerUpTeamName}`,
          season,
        });
      }
    }
  }

  return awards;
}

/**
 * Filter a freshly-derived award list against existing badge rows so
 * we never insert duplicates. Existing rows are matched on
 * (nicknameNorm, tier, season). Pure — caller passes both.
 */
export function dedupeAgainstExisting(
  derived: BadgeAward[],
  existing: Array<{
    nicknameNorm: string;
    tier: string;
    season?: number | null;
  }>,
): BadgeAward[] {
  const key = (n: string, t: string, s?: number | null) =>
    `${n}|${t}|${s ?? ""}`;
  const existingKeys = new Set(
    existing.map((e) => key(e.nicknameNorm, e.tier, e.season)),
  );
  return derived.filter(
    (a) => !existingKeys.has(key(a.nicknameNorm, a.tier, a.season)),
  );
}
