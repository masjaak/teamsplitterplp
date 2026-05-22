// Player data layer. Backed by Convex.
// We keep the existing snake_case `Player` shape so the team-splitter and
// existing route code don't need to change beyond the call signatures.

import { getConvexClient } from "./convex";
// `anyApi` is Convex's untyped function-reference proxy. We use it instead of
// importing from `convex/_generated/api` so the build is decoupled from
// generated files (which only exist after `npx convex dev` has run).
import { anyApi } from "convex/server";
const api = anyApi;

export const ROLES = [
  "Roamer",
  "Jungler",
  "Midlaner",
  "Goldlaner",
  "Explaner",
  "Flex",
] as const;
export const CORE_ROLES = [
  "Roamer",
  "Jungler",
  "Midlaner",
  "Goldlaner",
  "Explaner",
] as const;
export const RANKS = [
  "Epic",
  "Legend",
  "Mythic",
  "Mythical Honor",
  "Mythical Glory",
  "Mythical Immortal",
] as const;
export const STATUSES = ["Ready", "Tentative", "Cadangan"] as const;

export type Role = (typeof ROLES)[number];
export type CoreRole = (typeof CORE_ROLES)[number];
export type Rank = (typeof RANKS)[number];
export type Status = (typeof STATUSES)[number];

export type Player = {
  id: string;
  name: string;
  nickname: string;
  main_role: Role;
  secondary_role: Role | null;
  rank: Rank;
  status: Status;
  is_valid: boolean;
  created_at: string;
  updated_at: string;
};

export type NewPlayer = Omit<
  Player,
  "id" | "created_at" | "updated_at" | "is_valid"
>;

// ---------------------------------------------------------------------------
// Convex row → snake_case Player adapter
// ---------------------------------------------------------------------------

type ConvexPlayerRow = {
  _id: string;
  name: string;
  nickname: string;
  mainRole: string;
  secondaryRole: string;
  rank: string;
  status: string;
  isValid: boolean;
  createdAt: number;
  updatedAt: number;
};

function rowToPlayer(row: ConvexPlayerRow): Player {
  return {
    id: row._id,
    name: row.name,
    nickname: row.nickname,
    main_role: row.mainRole as Role,
    secondary_role: (row.secondaryRole || null) as Role | null,
    rank: row.rank as Rank,
    status: row.status as Status,
    is_valid: row.isValid,
    created_at: new Date(row.createdAt).toISOString(),
    updated_at: new Date(row.updatedAt).toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function client() {
  const c = getConvexClient();
  if (!c) {
    throw new Error("Missing Convex environment variable: VITE_CONVEX_URL");
  }
  return c;
}

// ---------------------------------------------------------------------------
// Public API (same shape as before so routes keep working)
// ---------------------------------------------------------------------------

export async function fetchPlayers(): Promise<Player[]> {
  const rows = (await client().query(api.players.listPlayers, {})) as
    | ConvexPlayerRow[]
    | null;
  return (rows ?? []).map(rowToPlayer);
}

export async function fetchPlayersByRoom(roomCode: string): Promise<Player[]> {
  const rows = (await client().query(api.players.listPlayersByRoom, {
    roomCode,
  })) as ConvexPlayerRow[] | null;
  return (rows ?? []).map(rowToPlayer);
}

export async function insertPlayer(p: NewPlayer): Promise<void> {
  await client().mutation(api.players.submitPlayer, {
    name: p.name,
    nickname: p.nickname,
    mainRole: p.main_role,
    secondaryRole: p.secondary_role ?? "",
    rank: p.rank,
    status: p.status,
  });
}

export async function insertPlayerToRoom(
  roomCode: string,
  p: NewPlayer,
): Promise<void> {
  await client().mutation(api.players.submitPlayerToRoom, {
    roomCode,
    name: p.name,
    nickname: p.nickname,
    mainRole: p.main_role,
    secondaryRole: p.secondary_role ?? "",
    rank: p.rank,
    status: p.status,
  });
}

export async function countValidPlayersByRoom(
  roomCode: string,
): Promise<number> {
  const n = (await client().query(api.players.getValidPlayerCountByRoom, {
    roomCode,
  })) as number | null;
  return n ?? 0;
}

export async function updatePlayer(
  id: string,
  patch: Partial<Player>,
): Promise<void> {
  // Map snake_case → camelCase, drop anything not whitelisted server-side.
  const next: Record<string, unknown> = {};
  if (patch.name !== undefined) next.name = patch.name;
  if (patch.nickname !== undefined) next.nickname = patch.nickname;
  if (patch.main_role !== undefined) next.mainRole = patch.main_role;
  if (patch.secondary_role !== undefined)
    next.secondaryRole = patch.secondary_role ?? "";
  if (patch.rank !== undefined) next.rank = patch.rank;
  if (patch.status !== undefined) next.status = patch.status;
  if (patch.is_valid !== undefined) next.isValid = patch.is_valid;

  // is_valid uses a dedicated mutation for clarity (no other fields).
  if (
    Object.keys(next).length === 1 &&
    Object.prototype.hasOwnProperty.call(next, "isValid")
  ) {
    await client().mutation(api.players.markPlayerValid, {
      id,
      isValid: next.isValid as boolean,
    });
    return;
  }

  await client().mutation(api.players.updatePlayer, {
    id,
    patch: next,
  });
}

export async function deletePlayer(id: string): Promise<void> {
  await client().mutation(api.players.deletePlayer, { id });
}

export async function nicknameExists(nickname: string): Promise<boolean> {
  // Cheap client-side check used by the public form pre-flight; the mutation
  // also enforces uniqueness server-side.
  const target = nickname.trim().toLowerCase();
  if (!target) return false;
  const rows = (await client().query(api.players.listPlayers, {})) as
    | ConvexPlayerRow[]
    | null;
  return (rows ?? []).some((r) => r.nickname.trim().toLowerCase() === target);
}
