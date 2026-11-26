export const DEV_SUPABASE_HOST = "https://rlbyswuwtbhssbicgeao.supabase.co";
export const PUBLIC_ROOM_TABLE = "plp_public_rooms_v1";

export type SupabaseDevRoomsEnv = {
  VITE_PLP_RUNTIME_ENVIRONMENT?: string;
  VITE_PLP_BACKEND_SOURCE?: string;
  VITE_PLP_SUPABASE_ROOM_REGISTRATION?: string;
  VITE_PLP_SUPABASE_PORTAL_STATUS?: string;
  VITE_PLP_SUPABASE_MEMBER_DATABASE?: string;
  VITE_PLP_SUPABASE_MEMBER_SELF?: string;
  VITE_PLP_SUPABASE_PROFILE_UPDATES?: string;
  VITE_PLP_SUPABASE_LANDING_STATS?: string;
  VITE_PLP_SUPABASE_ANALYTICS_EVENTS?: string;
  VITE_PLP_SUPABASE_PUBLIC_REVIEWS?: string;
  VITE_PLP_SUPABASE_PUBLIC_MERCH?: string;
  VITE_PLP_SUPABASE_MERCH_ORDERS?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  VITE_PLP_CONVEX_RUNTIME?: string;
};

export function getSupabaseDevRoomsEnvFromVite(): SupabaseDevRoomsEnv {
  return {
    VITE_PLP_CONVEX_RUNTIME: import.meta.env.VITE_PLP_CONVEX_RUNTIME as string | undefined,
    VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT as
      string | undefined,
    VITE_PLP_BACKEND_SOURCE: import.meta.env.VITE_PLP_BACKEND_SOURCE as string | undefined,
    VITE_PLP_SUPABASE_ROOM_REGISTRATION: import.meta.env.VITE_PLP_SUPABASE_ROOM_REGISTRATION as
      string | undefined,
    VITE_PLP_SUPABASE_PORTAL_STATUS: import.meta.env.VITE_PLP_SUPABASE_PORTAL_STATUS as
      string | undefined,
    VITE_PLP_SUPABASE_MEMBER_DATABASE: import.meta.env.VITE_PLP_SUPABASE_MEMBER_DATABASE as
      string | undefined,
    VITE_PLP_SUPABASE_MEMBER_SELF: import.meta.env.VITE_PLP_SUPABASE_MEMBER_SELF as
      string | undefined,
    VITE_PLP_SUPABASE_PROFILE_UPDATES: import.meta.env.VITE_PLP_SUPABASE_PROFILE_UPDATES as
      string | undefined,
    VITE_PLP_SUPABASE_LANDING_STATS: import.meta.env.VITE_PLP_SUPABASE_LANDING_STATS as
      string | undefined,
    VITE_PLP_SUPABASE_ANALYTICS_EVENTS: import.meta.env.VITE_PLP_SUPABASE_ANALYTICS_EVENTS as
      string | undefined,
    VITE_PLP_SUPABASE_PUBLIC_REVIEWS: import.meta.env.VITE_PLP_SUPABASE_PUBLIC_REVIEWS as
      string | undefined,
    VITE_PLP_SUPABASE_PUBLIC_MERCH: import.meta.env.VITE_PLP_SUPABASE_PUBLIC_MERCH as
      string | undefined,
    VITE_PLP_SUPABASE_MERCH_ORDERS: import.meta.env.VITE_PLP_SUPABASE_MERCH_ORDERS as
      string | undefined,
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL as string | undefined,
    VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as
      string | undefined,
  };
}

export function isSupabaseDevRoomsEnabled(env: SupabaseDevRoomsEnv): boolean {
  // Never opt into stale DEV data from production or an unnamed runtime.
  return (
    env.VITE_PLP_RUNTIME_ENVIRONMENT === "staging" &&
    env.VITE_PLP_BACKEND_SOURCE === "supabase_dev_rooms"
  );
}

export function isSupabaseDevRoomRegistrationEnabled(env: SupabaseDevRoomsEnv): boolean {
  return isSupabaseDevRoomsEnabled(env) && env.VITE_PLP_SUPABASE_ROOM_REGISTRATION === "true";
}

export function isSupabaseDevPortalStatusEnabled(env: SupabaseDevRoomsEnv): boolean {
  return isSupabaseDevRoomsEnabled(env) && env.VITE_PLP_SUPABASE_PORTAL_STATUS === "true";
}

export function isSupabaseDevMemberDatabaseEnabled(env: SupabaseDevRoomsEnv): boolean {
  return isSupabaseDevRoomsEnabled(env) && env.VITE_PLP_SUPABASE_MEMBER_DATABASE === "true";
}

export function isSupabaseDevProfileUpdatesEnabled(env: SupabaseDevRoomsEnv): boolean {
  return (
    isSupabaseDevRoomsEnabled(env) &&
    env.VITE_PLP_SUPABASE_MEMBER_SELF === "true" &&
    env.VITE_PLP_SUPABASE_PROFILE_UPDATES === "true"
  );
}

export function isSupabaseDevPublicLandingStatsEnabled(env: SupabaseDevRoomsEnv): boolean {
  return isSupabaseDevRoomsEnabled(env) && env.VITE_PLP_SUPABASE_LANDING_STATS === "true";
}

export function isSupabaseDevAnalyticsEnabled(env: SupabaseDevRoomsEnv): boolean {
  return isSupabaseDevRoomsEnabled(env) && env.VITE_PLP_SUPABASE_ANALYTICS_EVENTS === "true";
}

export function isSupabaseDevPublicReviewsEnabled(env: SupabaseDevRoomsEnv): boolean {
  return (
    isSupabaseDevRoomsEnabled(env) &&
    env.VITE_PLP_SUPABASE_MEMBER_SELF === "true" &&
    env.VITE_PLP_SUPABASE_PUBLIC_REVIEWS === "true"
  );
}

export function isSupabaseDevPublicMerchEnabled(env: SupabaseDevRoomsEnv): boolean {
  return isSupabaseDevRoomsEnabled(env) && env.VITE_PLP_SUPABASE_PUBLIC_MERCH === "true";
}

export function isSupabaseDevMerchOrdersEnabled(env: SupabaseDevRoomsEnv): boolean {
  return isSupabaseDevPublicMerchEnabled(env) && env.VITE_PLP_SUPABASE_MERCH_ORDERS === "true";
}

// Compatibility exports for existing callers; these are configuration predicates, not hooks.
export const useSupabaseDevRooms = isSupabaseDevRoomsEnabled;
export const useSupabaseDevRoomRegistration = isSupabaseDevRoomRegistrationEnabled;
export const useSupabaseDevPortalStatus = isSupabaseDevPortalStatusEnabled;
export const useSupabaseDevMemberDatabase = isSupabaseDevMemberDatabaseEnabled;
export const useSupabaseDevPublicLandingStats = isSupabaseDevPublicLandingStatsEnabled;

export function validatedDevConfig(env: SupabaseDevRoomsEnv): {
  endpoint: string;
  publishableKey: string;
} {
  if (!isSupabaseDevRoomsEnabled(env)) {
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
