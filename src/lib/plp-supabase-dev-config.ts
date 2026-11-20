export const DEV_SUPABASE_HOST = "https://rlbyswuwtbhssbicgeao.supabase.co";
export const PUBLIC_ROOM_TABLE = "plp_public_rooms_v1";

export type SupabaseDevRoomsEnv = {
  VITE_PLP_RUNTIME_ENVIRONMENT?: string;
  VITE_PLP_BACKEND_SOURCE?: string;
  VITE_PLP_SUPABASE_ROOM_REGISTRATION?: string;
  VITE_PLP_SUPABASE_PORTAL_STATUS?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
};

export function useSupabaseDevRooms(env: SupabaseDevRoomsEnv): boolean {
  // Never opt into stale DEV data from production or an unnamed runtime.
  return env.VITE_PLP_RUNTIME_ENVIRONMENT === "staging" &&
    env.VITE_PLP_BACKEND_SOURCE === "supabase_dev_rooms";
}

export function useSupabaseDevRoomRegistration(env: SupabaseDevRoomsEnv): boolean {
  return useSupabaseDevRooms(env) && env.VITE_PLP_SUPABASE_ROOM_REGISTRATION === "true";
}

export function useSupabaseDevPortalStatus(env: SupabaseDevRoomsEnv): boolean {
  return useSupabaseDevRooms(env) && env.VITE_PLP_SUPABASE_PORTAL_STATUS === "true";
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
