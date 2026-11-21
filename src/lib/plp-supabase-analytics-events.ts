import { z } from "zod";
import {
  DEV_SUPABASE_HOST,
  isSupabaseDevRoomsEnabled,
  validatedDevConfig,
  type SupabaseDevRoomsEnv,
} from "./plp-supabase-dev-config";

const ANALYTICS_RPC = `${DEV_SUPABASE_HOST}/rest/v1/rpc/plp_record_analytics_event_v1`;
const resultSchema = z.object({ ok: z.literal(true), duplicate: z.boolean() }).strict();

export type SupabaseDevAnalyticsEnv = SupabaseDevRoomsEnv & {
  VITE_PLP_SUPABASE_ANALYTICS_EVENTS?: string;
};

export type PublicAnalyticsEvent = {
  eventType: "landing_view" | "app_open" | "sign_in_seen";
  path: string;
  referrer?: string;
  anonymousSessionId?: string;
  eventId?: string;
};

export function isSupabaseDevAnalyticsEnabled(env: SupabaseDevAnalyticsEnv) {
  return isSupabaseDevRoomsEnabled(env) && env.VITE_PLP_SUPABASE_ANALYTICS_EVENTS === "true";
}

export async function recordSupabaseDevAnalyticsEvent(
  env: SupabaseDevAnalyticsEnv,
  event: PublicAnalyticsEvent,
  accessToken: string | null,
  fetcher: typeof fetch = fetch,
): Promise<{ ok: true; duplicate: boolean }> {
  if (!isSupabaseDevAnalyticsEnabled(env)) {
    throw new Error("PLP Supabase DEV landing analytics require explicit staging opt-in");
  }
  const { publishableKey } = validatedDevConfig(env);
  if (
    event.path.length > 120 ||
    (event.referrer && event.referrer.length > 160) ||
    (event.anonymousSessionId && event.anonymousSessionId.length > 80) ||
    (event.eventId && event.eventId.length > 240)
  ) {
    throw new Error("PLP landing analytics event is too long");
  }

  const headers: Record<string, string> = {
    apikey: publishableKey,
    "Content-Type": "application/json",
    accept: "application/json",
  };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const response = await fetcher(ANALYTICS_RPC, {
    method: "POST",
    headers,
    body: JSON.stringify({
      p_event_type: event.eventType,
      p_path: event.path,
      p_referrer: event.referrer ?? null,
      p_anonymous_session_id: event.anonymousSessionId ?? null,
      p_event_id: event.eventId ?? null,
    }),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error("Supabase DEV landing analytics failed (HTTP " + response.status + ")");
  }
  return resultSchema.parse(await response.json());
}
