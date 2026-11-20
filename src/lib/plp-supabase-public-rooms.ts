/**
 * Explicit DEV-only Supabase room read contract and Realtime invalidation.
 * This is a staging parity slice, NOT a Convex write replacement or a
 * production-ready provider. Snapshot rows emit changes only after a Supabase
 * writer updates the projection. Requires isolated project ref and opt-in.
 */
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

const DEV_SUPABASE_HOST = "https://rlbyswuwtbhssbicgeao.supabase.co";
const PUBLIC_ROOM_TABLE = "plp_public_rooms_v1";

export type SupabaseDevRoomsEnv = {
  VITE_PLP_RUNTIME_ENVIRONMENT?: string;
  VITE_PLP_BACKEND_SOURCE?: string;
  VITE_PLP_SUPABASE_ROOM_REGISTRATION?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
};

const rowSchema = z.object({
  convex_id: z.string().min(1),
  room_code: z.string().min(1),
  title: z.string(),
  status: z.string(),
  match_time: z.string(),
  registration_deadline: z.string(),
  max_players: z.number().int().nonnegative(),
  closed_message: z.string(),
  match_at: z.string().nullable(),
  registration_deadline_at: z.string().nullable(),
  timezone_label: z.string().nullable(),
  team_join_enabled_effective: z.boolean(),
  valid_player_count: z.number().int().nonnegative(),
  created_at_ms: z.number(),
  updated_at_ms: z.number(),
});

const playerRowSchema = z.object({
  convex_id: z.string().min(1),
  room_id: z.string().min(1),
  room_code: z.string().min(1),
  name: z.string(),
  nickname: z.string(),
  main_role: z.string(),
  secondary_role: z.string(),
  rank: z.string(),
  rank_stars: z.number().nullable(),
  status: z.string(),
  is_valid: z.boolean(),
  team_name: z.string().nullable(),
  assigned_role: z.string().nullable(),
  mood: z.string().nullable(),
  registered_team_name: z.string().nullable(),
  is_captain: z.boolean().nullable(),
  created_at_ms: z.number(),
  updated_at_ms: z.number(),
});

export type SupabaseDevConvexCompatibleRoom = {
  _id: string;
  roomCode: string;
  title: string;
  status: string;
  matchTime: string;
  registrationDeadline: string;
  maxPlayers: number;
  closedMessage: string;
  matchAt?: string;
  registrationDeadlineAt?: string;
  timezoneLabel?: string;
  teamJoinEnabledEffective: boolean;
  validPlayerCount: number;
  createdAt: number;
  updatedAt: number;
  ogImageUrl: null;
};

/** Never opt into stale DEV data from a production or unnamed runtime. */
export function useSupabaseDevRooms(env: SupabaseDevRoomsEnv): boolean {
  return (
    env.VITE_PLP_RUNTIME_ENVIRONMENT === "staging" &&
    env.VITE_PLP_BACKEND_SOURCE === "supabase_dev_rooms"
  );
}

export function useSupabaseDevRoomRegistration(env: SupabaseDevRoomsEnv): boolean {
  return useSupabaseDevRooms(env) && env.VITE_PLP_SUPABASE_ROOM_REGISTRATION === "true";
}

export function validatedDevConfig(env: SupabaseDevRoomsEnv): { endpoint: string; publishableKey: string } {
  if (!useSupabaseDevRooms(env)) {
    throw new Error("PLP Supabase DEV public rooms require explicit staging opt-in");
  }
  const value = env.VITE_SUPABASE_URL?.replace(/\/$/, "");
  if (value !== DEV_SUPABASE_HOST) {
    throw new Error("PLP Supabase DEV room endpoint targets the wrong project");
  }
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!key || !/^(sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)$/.test(key)) {
    throw new Error("Missing Supabase publishable/legacy anon key");
  }
  return { endpoint: value + "/rest/v1/" + PUBLIC_ROOM_TABLE, publishableKey: key };
}

export function subscribeToSupabaseDevRooms(
  env: SupabaseDevRoomsEnv,
  onChange: () => void,
): (() => void) | undefined {
  if (!useSupabaseDevRooms(env)) return;
  const { publishableKey } = validatedDevConfig(env);
  const client = createClient(DEV_SUPABASE_HOST, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const channel = client
    .channel("plp-public-room-list")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: PUBLIC_ROOM_TABLE },
      onChange,
    )
    .subscribe((status) => {
      if (status === "SUBSCRIBED") onChange();
    });
  return () => {
    void client.removeChannel(channel);
  };
}

export async function listSupabaseDevRooms(
  env: SupabaseDevRoomsEnv,
  fetcher: typeof fetch = fetch,
): Promise<SupabaseDevConvexCompatibleRoom[]> {
  const { endpoint, publishableKey } = validatedDevConfig(env);
  const search = new URLSearchParams({
    select: [
      "convex_id","room_code","title","status","match_time","registration_deadline",
      "max_players","closed_message","match_at","registration_deadline_at",
      "timezone_label","team_join_enabled_effective","valid_player_count",
      "created_at_ms","updated_at_ms",
    ].join(","),
    order: "created_at_ms.desc",
    limit: "100",
  });
  const response = await fetcher(endpoint + "?" + search.toString(), {
    headers: { apikey: publishableKey, accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) {
    // Never print response body: avoid leaking gateway/debug internals.
    throw new Error("Supabase DEV room request failed (HTTP " + response.status + ")");
  }
  const rows = z.array(rowSchema).parse(await response.json());
  return rows.map((row) => ({
    _id: row.convex_id,
    roomCode: row.room_code,
    title: row.title,
    status: row.status,
    matchTime: row.match_time,
    registrationDeadline: row.registration_deadline,
    maxPlayers: row.max_players,
    closedMessage: row.closed_message,
    matchAt: row.match_at ?? undefined,
    registrationDeadlineAt: row.registration_deadline_at ?? undefined,
    timezoneLabel: row.timezone_label ?? undefined,
    teamJoinEnabledEffective: row.team_join_enabled_effective,
    validPlayerCount: row.valid_player_count,
    createdAt: row.created_at_ms,
    updatedAt: row.updated_at_ms,
    ogImageUrl: null,
  }));
}

/** Matches Convex's active-room definition: Open or Closed. */
export function isSupabaseActiveRoomStatus(status: string): boolean {
  return status === "Open" || status === "Closed";
}

/** Mirrors Convex `sortRoomsByCreatedAtDesc` including tie order. */
export function sortSupabaseDevRooms<T extends { createdAt: number; roomCode: string }>(
  rows: readonly T[],
): T[] {
  return [...rows].sort((a,b) =>
    b.createdAt - a.createdAt || a.roomCode.localeCompare(b.roomCode));
}

/** Staging-only public query parity. No private data or mutations. */
export async function listActiveSupabaseDevRooms(
  env: SupabaseDevRoomsEnv, fetcher: typeof fetch = fetch,
): Promise<SupabaseDevConvexCompatibleRoom[]> {
  const all = await listSupabaseDevRooms(env, fetcher);
  return sortSupabaseDevRooms(all.filter(x => isSupabaseActiveRoomStatus(x.status)));
}

export async function getLatestActiveSupabaseDevRoom(
  env: SupabaseDevRoomsEnv, fetcher: typeof fetch = fetch,
): Promise<SupabaseDevConvexCompatibleRoom | null> {
  return (await listActiveSupabaseDevRooms(env,fetcher))[0] ?? null;
}

export async function getSupabaseDevRoomByCode(
  env: SupabaseDevRoomsEnv, roomCode: string, fetcher: typeof fetch = fetch,
): Promise<SupabaseDevConvexCompatibleRoom | null> {
  const normalized = roomCode.trim();
  if (!normalized || normalized.length > 100) return null;
  const rows = await listSupabaseDevRooms(env,fetcher);
  const matched = rows.filter(x=>x.roomCode===normalized);
  if (matched.length > 1) throw new Error("Supabase DEV duplicate room code");
  return matched[0] ?? null;
}

export type SupabaseDevConvexCompatiblePlayer = {
  _id: string;
  name: string;
  nickname: string;
  mainRole: string;
  secondaryRole: string;
  rank: string;
  rankStars?: number;
  status: string;
  isValid: boolean;
  createdAt: number;
  updatedAt: number;
  roomId: string;
  roomCode: string;
  teamName?: string;
  assignedRole?: string;
  mood?: string;
  registeredTeamName?: string;
  isCaptain?: boolean;
};

export async function listSupabaseDevRoomPlayers(
  env: SupabaseDevRoomsEnv,
  roomCode: string,
  fetcher: typeof fetch = fetch,
): Promise<SupabaseDevConvexCompatiblePlayer[]> {
  const normalizedCode = roomCode.trim();
  if (!normalizedCode || normalizedCode.length > 100) return [];
  const { publishableKey } = validatedDevConfig(env);
  const search = new URLSearchParams({
    select: [
      "convex_id", "room_id", "room_code", "name", "nickname", "main_role",
      "secondary_role", "rank", "rank_stars", "status", "is_valid", "team_name",
      "assigned_role", "mood", "registered_team_name", "is_captain", "created_at_ms",
      "updated_at_ms",
    ].join(","),
    room_code: `eq.${normalizedCode}`,
    order: "created_at_ms.asc,convex_id.asc",
  });
  const endpoint = `${DEV_SUPABASE_HOST}/rest/v1/plp_public_room_players_v1?${search}`;
  const response = await fetcher(endpoint, {
    headers: { apikey: publishableKey, accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error("Supabase DEV room roster request failed (HTTP " + response.status + ")");
  }
  return z.array(playerRowSchema).parse(await response.json()).map((row) => ({
    _id: row.convex_id,
    name: row.name,
    nickname: row.nickname,
    mainRole: row.main_role,
    secondaryRole: row.secondary_role,
    rank: row.rank,
    rankStars: row.rank_stars ?? undefined,
    status: row.status,
    isValid: row.is_valid,
    createdAt: row.created_at_ms,
    updatedAt: row.updated_at_ms,
    roomId: row.room_id,
    roomCode: row.room_code,
    teamName: row.team_name ?? undefined,
    assignedRole: row.assigned_role ?? undefined,
    mood: row.mood ?? undefined,
    registeredTeamName: row.registered_team_name ?? undefined,
    isCaptain: row.is_captain ?? undefined,
  }));
}

export type SupabaseDevPlayerRegistration = {
  roomCode: string;
  name: string;
  nickname: string;
  mainRole: string;
  secondaryRole?: string | null;
  rank: string;
  rankStars?: number;
  status: string;
  mood?: string;
};

const registrationResultSchema = z.object({
  id: z.string().min(1),
  roomCode: z.string().min(1),
});

export async function submitSupabaseDevPlayerToRoom(
  env: SupabaseDevRoomsEnv,
  input: SupabaseDevPlayerRegistration,
  accessToken: string | null,
  fetcher: typeof fetch = fetch,
): Promise<{ id: string; roomCode: string }> {
  if (!useSupabaseDevRoomRegistration(env)) {
    throw new Error("Supabase DEV room registration is not enabled for this runtime");
  }
  const { publishableKey } = validatedDevConfig(env);
  const headers: Record<string, string> = {
    apikey: publishableKey,
    "Content-Type": "application/json",
    accept: "application/json",
  };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const response = await fetcher(`${DEV_SUPABASE_HOST}/rest/v1/rpc/plp_submit_player_to_room_v1`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      p_room_code: input.roomCode,
      p_name: input.name,
      p_nickname: input.nickname,
      p_main_role: input.mainRole,
      p_secondary_role: input.secondaryRole ?? "",
      p_rank: input.rank,
      p_rank_stars: input.rankStars ?? null,
      p_status: input.status,
      p_mood: input.mood ?? null,
    }),
    cache: "no-store",
  });
  if (!response.ok) {
    let message = "Supabase DEV room registration failed (HTTP " + response.status + ")";
    try {
      const error = await response.json() as { message?: unknown };
      if (typeof error.message === "string" && error.message) message = error.message.slice(0, 240);
    } catch {
      // Keep the status-only error if the API response is not JSON.
    }
    throw new Error(message);
  }
  return registrationResultSchema.parse(await response.json());
}
