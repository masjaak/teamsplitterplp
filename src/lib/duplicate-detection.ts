// Potential-duplicate detection for room players.
//
// Names repeat a lot in a community (e.g. 4 different "Reza"), so NAME is
// useless for dedup. The reliable identity is the NICKNAME (unique per room).
// The real duplicate case is one person registered twice with a slightly
// different nickname (solo as "BEDEBAH", then a friend adds them to a team as
// "Bedebah. Jr"). We flag NICKNAME look-alikes for admin review — never
// auto-delete, so genuinely-different people are never merged.

import type { Player } from "./players";

/** Letters only — drops case, spaces, dots, digits ("Bedebah. Jr" → "bedebahjr"). */
function normNick(s: string): string {
  return (s || "").toLowerCase().replace(/[^a-z]/g, "");
}

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 3) return 99;
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return dp[b.length];
}

export interface DuplicatePair {
  a: Player;
  b: Player;
  reason: string;
}

/** Why two normalized nicknames look like the same person, or null. */
export function nicknameSimilarity(rawA: string, rawB: string): string | null {
  const na = normNick(rawA);
  const nb = normNick(rawB);
  if (!na || !nb) return null;
  if (na === nb) return "nickname sama (beda huruf besar / tanda baca / angka)";
  const short = Math.min(na.length, nb.length);
  if (short >= 4 && (na.startsWith(nb) || nb.startsWith(na))) {
    return "nickname satu awalan dengan yang lain";
  }
  const d = editDistance(na, nb);
  if ((short >= 5 && d <= 2) || (short >= 4 && d <= 1)) {
    return "nickname mirip (beda sedikit)";
  }
  return null;
}

/**
 * Returns pairs of players whose NICKNAMES look alike — likely the same
 * person registered twice. Review-only; the caller decides what to remove.
 */
export function findPossibleDuplicates(players: Player[]): DuplicatePair[] {
  const ps = players.filter((p) => p.is_valid && (p.nickname || "").trim());
  const pairs: DuplicatePair[] = [];
  for (let i = 0; i < ps.length; i++) {
    for (let j = i + 1; j < ps.length; j++) {
      const reason = nicknameSimilarity(ps[i].nickname, ps[j].nickname);
      if (reason) pairs.push({ a: ps[i], b: ps[j], reason });
    }
  }
  return pairs;
}
