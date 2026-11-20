import { z } from "zod";
import {
  DEV_SUPABASE_HOST,
  isSupabaseDevPublicLandingStatsEnabled,
  validatedDevConfig,
  type SupabaseDevRoomsEnv,
} from "./plp-supabase-dev-config";

export const SUPABASE_DEV_PUBLIC_LANDING_STATS_QUERY_KEY = [
  "plp",
  "staging",
  "supabase-dev",
  "public-landing-stats",
] as const;

const statsSchema = z
  .object({
    signedInMembersCount: z.number().int().nonnegative(),
    uniqueCitiesCount: z.number().nonnegative(),
    activeRoomCount: z.number().int().nonnegative(),
    activeRoomLabel: z.string().nullable(),
    seasonCount: z.number().int().nonnegative(),
    updatedAt: z.number().nonnegative(),
  })
  .strict();

export type SupabaseDevPublicLandingStats = z.infer<typeof statsSchema>;

export const useSupabaseDevPublicLandingStats = isSupabaseDevPublicLandingStatsEnabled;

export async function getSupabaseDevPublicLandingStats(
  env: SupabaseDevRoomsEnv,
  fetcher: typeof fetch = fetch,
): Promise<SupabaseDevPublicLandingStats> {
  if (!isSupabaseDevPublicLandingStatsEnabled(env)) {
    throw new Error("PLP Supabase DEV landing stats require explicit staging opt-in");
  }
  const { publishableKey } = validatedDevConfig(env);
  const response = await fetcher(`${DEV_SUPABASE_HOST}/rest/v1/rpc/plp_public_landing_stats_v1`, {
    method: "POST",
    headers: {
      apikey: publishableKey,
      "Content-Type": "application/json",
      accept: "application/json",
    },
    body: "{}",
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error("Supabase DEV landing stats request failed (HTTP " + response.status + ")");
  }
  return statsSchema.parse(await response.json());
}

export function subscribeToSupabaseDevPublicLandingStats(
  env: SupabaseDevRoomsEnv,
  onChange: () => void,
): (() => void) | undefined {
  if (!isSupabaseDevPublicLandingStatsEnabled(env)) return;
  const { publishableKey } = validatedDevConfig(env);
  let disposed = false;
  let removeChannel: (() => void) | undefined;
  void import("@supabase/supabase-js")
    .then(({ createClient }) => {
      if (disposed) return;
      const client = createClient(DEV_SUPABASE_HOST, publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const channel = client
        .channel("plp-public-landing-stats")
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "plp_public_landing_stats_stream_v1" },
          onChange,
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") onChange();
        });
      removeChannel = () => {
        void client.removeChannel(channel);
      };
    })
    .catch(() => {
      if (!disposed) onChange();
    });
  return () => {
    disposed = true;
    removeChannel?.();
  };
}
