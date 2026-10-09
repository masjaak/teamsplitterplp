import { ConvexError } from "convex/values";
import type { ManualPlayerInput } from "./playersHandlerTypes";

export const TEXT_MAX = {
  name: 80,
  nickname: 32,
  mlbbId: 32,
  note: 240,
};

const PLAYER_ROLES = ["Roamer", "Jungler", "Midlaner", "Goldlaner", "Explaner", "Flex"] as const;
const PLAYER_RANKS = [
  "Unranked / Classic Player",
  "Warrior",
  "Elite",
  "Master",
  "Grandmaster",
  "Epic",
  "Legend",
  "Mythic",
  "Mythical Honor",
  "Mythical Glory",
  "Mythical Immortal",
] as const;
const MYTHIC_PLAYER_RANKS = new Set([
  "Mythic",
  "Mythical Honor",
  "Mythical Glory",
  "Mythical Immortal",
]);

const PROFILE_TO_PLAYER_ROLE: Record<string, string> = {
  EXP: "Explaner",
  Mid: "Midlaner",
  Jungle: "Jungler",
  Gold: "Goldlaner",
  Roam: "Roamer",
};

export function normalizePlayerName(value: string) {
  return value.trim().toLowerCase();
}

function hasControlCharacter(value: string): boolean {
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code <= 31 || (code >= 127 && code <= 159)) return true;
  }
  return false;
}

export function cleanManualText(
  input: string | undefined,
  label: string,
  max: number,
): string | undefined {
  const value = String(input ?? "").trim();
  if (!value) return undefined;
  if (hasControlCharacter(value)) {
    throw new ConvexError(`${label} mengandung karakter tidak valid.`);
  }
  if (value.length > max) {
    throw new ConvexError(`${label} terlalu panjang (max ${max} karakter).`);
  }
  return value;
}

export function cleanRequiredManualText(
  input: string | undefined,
  label: string,
  max: number,
): string {
  const value = cleanManualText(input, label, max);
  if (!value) throw new ConvexError(`${label} wajib diisi.`);
  return value;
}

export function coercePlayerRole(value: string | undefined): string {
  const mapped = PROFILE_TO_PLAYER_ROLE[String(value ?? "").trim()] ?? String(value ?? "").trim();
  return (PLAYER_ROLES as readonly string[]).includes(mapped) ? mapped : "Flex";
}

export function coercePlayerRank(value: string | undefined): string {
  const rank = String(value ?? "").trim();
  return (PLAYER_RANKS as readonly string[]).includes(rank) ? rank : "Unranked / Classic Player";
}

function requireManualPlayerRole(value: string | undefined, label: string): string {
  const role = cleanRequiredManualText(value, label, TEXT_MAX.nickname);
  if (!(PLAYER_ROLES as readonly string[]).includes(role)) {
    throw new ConvexError(`${label} tidak valid.`);
  }
  return role;
}

function cleanOptionalManualPlayerRole(value: string | undefined, label: string): string {
  const role = cleanManualText(value, label, TEXT_MAX.nickname);
  if (!role) return "";
  if (!(PLAYER_ROLES as readonly string[]).includes(role)) {
    throw new ConvexError(`${label} tidak valid.`);
  }
  return role;
}

function requireManualPlayerRank(value: string | undefined): string {
  const rank = cleanRequiredManualText(value, "Rank", TEXT_MAX.nickname);
  if (!(PLAYER_RANKS as readonly string[]).includes(rank)) {
    throw new ConvexError("Rank tidak valid.");
  }
  return rank;
}

export function cleanRankStars(value: number | undefined, rank: string): number | undefined {
  if (!MYTHIC_PLAYER_RANKS.has(rank)) return undefined;
  if (value === undefined) return 0;
  if (!Number.isInteger(value) || value < 0 || value > 9999) {
    throw new ConvexError("Jumlah Bintang tidak valid.");
  }
  return value;
}

export function normalizeAdminManualPlayerInput(input: Partial<ManualPlayerInput>) {
  const name = cleanRequiredManualText(input.displayName, "Nama player", TEXT_MAX.name);
  const nickname = cleanRequiredManualText(input.nickname, "Nickname ML", TEXT_MAX.nickname);
  const mlbbId = cleanManualText(input.mlbbId, "MLBB ID", TEXT_MAX.mlbbId);
  const rank = requireManualPlayerRank(input.rank);
  const rankStars = cleanRankStars(input.rankStars, rank);
  const mainRole = requireManualPlayerRole(input.mainRole, "Role utama");
  const secondaryRole = cleanOptionalManualPlayerRole(input.secondaryRole, "Role cadangan");

  if (secondaryRole && secondaryRole === mainRole) {
    throw new ConvexError("Role cadangan tidak boleh sama dengan role utama.");
  }

  return {
    name,
    nickname,
    mlbbId,
    rank,
    rankStars,
    mainRole,
    secondaryRole,
  };
}
