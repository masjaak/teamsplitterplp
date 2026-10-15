import { ConvexError } from "convex/values";
import { COMPETITIVE_CORE_ROLES } from "./competitiveSelectionModel";
export type SubstitutionSnapshot = {
  playerId: string;
  displayName: string;
  nickname: string;
  primaryRole: string;
  secondaryRole: string;
  rank: string;
  rankStars: number;
  assignedRole: string;
  fallbackUsed: boolean;
};
export function assignSubstituteRoles(players: SubstitutionSnapshot[]): SubstitutionSnapshot[] {
  if (players.length !== 5 || new Set(players.map((p) => p.playerId)).size !== 5)
    throw new ConvexError("Substitusi harus menghasilkan lima pemain unik.");
  const roles = [...COMPETITIVE_CORE_ROLES];
  const candidates = roles.map((role) =>
    players
      .filter((p) => p.primaryRole === role || p.secondaryRole === role)
      .sort((a, b) => a.playerId.localeCompare(b.playerId)),
  );
  if (candidates.some((rows) => rows.length === 0))
    throw new ConvexError("Roster pengganti tidak dapat memenuhi lima role utama.");
  let best: SubstitutionSnapshot[] | undefined;
  let bestFallback = Infinity;
  let bestKey = "";
  const chosen: SubstitutionSnapshot[] = [];
  const used = new Set<string>();
  const visit = (index: number, fallbacks: number) => {
    if (fallbacks > bestFallback) return;
    if (index === roles.length) {
      const key = chosen.map((p) => p.playerId).join("|");
      if (fallbacks < bestFallback || (fallbacks === bestFallback && (!best || key < bestKey))) {
        bestFallback = fallbacks;
        bestKey = key;
        best = [...chosen];
      }
      return;
    }
    const role = roles[index];
    for (const player of candidates[index]) {
      if (used.has(player.playerId)) continue;
      const fallback = player.primaryRole !== role;
      used.add(player.playerId);
      chosen.push({ ...player, assignedRole: role, fallbackUsed: fallback });
      visit(index + 1, fallbacks + Number(fallback));
      chosen.pop();
      used.delete(player.playerId);
    }
  };
  visit(0, 0);
  if (!best) throw new ConvexError("Roster pengganti tidak dapat menyusun lima role utama.");
  return best;
}
