import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import {
  getPlayerBadges,
  mergeBadges,
  normalizeNickname,
  topBadgeOf,
  type PlayerBadge,
  type BadgeTier,
} from "@/lib/player-badges";

type BadgeMap = Map<string, PlayerBadge[]>;

const Ctx = createContext<BadgeMap>(new Map());

/** Feeds admin/DB badges into context. Wrap any subtree that renders players. */
export function PlayerBadgesProvider({ children }: { children: ReactNode }) {
  const rows = useQuery(anyApi.player_badges.listPlayerBadges, {}) as
    | Array<{ nicknameNorm: string; label: string; tier: string; season?: number }>
    | undefined;
  const map = useMemo(() => {
    const m: BadgeMap = new Map();
    for (const r of rows ?? []) {
      const arr = m.get(r.nicknameNorm) ?? [];
      arr.push({ label: r.label, tier: r.tier as BadgeTier, season: r.season });
      m.set(r.nicknameNorm, arr);
    }
    return m;
  }, [rows]);
  return <Ctx.Provider value={map}>{children}</Ctx.Provider>;
}

/** Resolved badges (code seed + DB), de-duped, for one nickname. */
export function usePlayerBadgesFor(nickname: string | undefined | null): PlayerBadge[] {
  const map = useContext(Ctx);
  if (!nickname) return [];
  return mergeBadges(getPlayerBadges(nickname), map.get(normalizeNickname(nickname)) ?? []);
}

/** The raw context map — use once per component, then `resolveBadges` per row. */
export function usePlayerBadgeMap(): BadgeMap {
  return useContext(Ctx);
}

export function resolveBadges(
  map: BadgeMap,
  nickname: string | undefined | null,
): PlayerBadge[] {
  if (!nickname) return [];
  return mergeBadges(getPlayerBadges(nickname), map.get(normalizeNickname(nickname)) ?? []);
}

export { topBadgeOf };
