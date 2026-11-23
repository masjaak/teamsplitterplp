import { z } from "zod";
import {
  DEV_SUPABASE_HOST,
  isSupabaseDevAnalyticsEnabled,
  validatedDevConfig,
  type SupabaseDevRoomsEnv,
} from "./plp-supabase-dev-config";
import {
  callSupabaseAdmin,
  callSupabaseDevPortalAdmin,
  isSupabaseAdminRuntime,
} from "./plp-supabase-admin";

const trend = z.array(z.number().int().nonnegative()).length(7);
const statsSchema = z
  .object({
    complete: z.boolean(),
    capturedAt: z.number().nonnegative().nullable(),
    recentCapped: z.boolean(),
    landingViews: z
      .object({
        total: z.number().nonnegative().nullable(),
        today: z.number().int().nonnegative(),
        last7d: z.number().int().nonnegative(),
        trend7d: trend,
      })
      .strict(),
    appOpens: z
      .object({
        total: z.number().nonnegative().nullable(),
        last24h: z.number().int().nonnegative(),
        activeUsersLast24h: z.number().int().nonnegative(),
        trend7d: trend,
      })
      .strict(),
  })
  .strict();

export type SupabaseDevAdminAnalyticsStats = z.infer<typeof statsSchema>;

export async function getSupabaseDevAdminAnalyticsStats(
  env: SupabaseDevRoomsEnv,
  adminToken: string,
  fetcher: typeof fetch = fetch,
): Promise<SupabaseDevAdminAnalyticsStats> {
  if (!adminToken || !isSupabaseDevAnalyticsEnabled(env)) {
    throw new Error("Supabase DEV admin analytics require an active staging session");
  }
  return statsSchema.parse(
    await callSupabaseDevPortalAdmin(env, "getAdminAnalyticsStats", { adminToken }, fetcher),
  );
}

export async function getSupabaseAdminAnalyticsStats(
  env: SupabaseDevRoomsEnv,
  adminToken: string,
  fetcher: typeof fetch = fetch,
): Promise<SupabaseDevAdminAnalyticsStats> {
  if (
    !adminToken ||
    !isSupabaseAdminRuntime(env) ||
    env.VITE_PLP_SUPABASE_ANALYTICS_EVENTS !== "true"
  ) {
    throw new Error("Supabase admin analytics are not enabled for this runtime");
  }
  return statsSchema.parse(
    await callSupabaseAdmin(env, "getAdminAnalyticsStats", { adminToken }, fetcher),
  );
}

export function subscribeToSupabaseDevAdminAnalyticsSignal(
  env: SupabaseDevRoomsEnv,
  onChange: () => void,
): (() => void) | undefined {
  if (!isSupabaseDevAnalyticsEnabled(env)) return;
  const { publishableKey } = validatedDevConfig(env);
  let disposed = false;
  let removeChannel: (() => void) | undefined;
  void import("@supabase/supabase-js")
    .then(({ createClient }) => {
      if (disposed) return;
      const client = createClient(DEV_SUPABASE_HOST, publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      let connectedOnce = false;
      const channel = client
        .channel("plp-admin-analytics-signal")
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "plp_admin_analytics_signal_v1",
            filter: "singleton=eq.true",
          },
          onChange,
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            if (connectedOnce) onChange();
            connectedOnce = true;
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            onChange();
          }
        });
      removeChannel = () => void client.removeChannel(channel);
    })
    .catch(() => {});
  return () => {
    disposed = true;
    removeChannel?.();
  };
}
