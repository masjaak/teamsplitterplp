import { z } from "zod";
import { isSupabaseDevMerchOrdersEnabled, type SupabaseDevRoomsEnv } from "./plp-supabase-dev-config";
import { callSupabaseDevPortalAdmin } from "./plp-supabase-admin";

const orderingModeSchema = z.enum(["disabled", "request_order"]);
const readinessSchema = z
  .object({
    ready: z.boolean(),
    issues: z.array(z.string().max(240)).max(8),
    catalogAuthorityTransferred: z.boolean(),
    orderingMode: orderingModeSchema,
    sourceMode: z.enum(["static_fallback", "managed"]),
    orderableProductCount: z.number().int().nonnegative(),
    activeVariantCount: z.number().int().nonnegative(),
    pricedVariantCount: z.number().int().nonnegative(),
  })
  .strict();
const updateSchema = z.object({ ok: z.literal(true), orderingMode: orderingModeSchema }).strict();

export type SupabaseDevMerchOrderingReadiness = z.infer<typeof readinessSchema>;
export type SupabaseDevMerchOrderingMode = z.infer<typeof orderingModeSchema>;

export const SUPABASE_DEV_MERCH_ORDERING_READINESS_QUERY_KEY = [
  "plp",
  "supabase-dev",
  "merch-ordering-readiness",
] as const;

function requireStagingAdmin(env: SupabaseDevRoomsEnv, adminToken: string) {
  if (!adminToken || !isSupabaseDevMerchOrdersEnabled(env)) {
    throw new Error("Supabase DEV merch ordering admin requires an active staging session");
  }
}

export async function getSupabaseDevMerchOrderingReadiness(
  env: SupabaseDevRoomsEnv,
  adminToken: string,
  fetcher: typeof fetch = fetch,
): Promise<SupabaseDevMerchOrderingReadiness> {
  requireStagingAdmin(env, adminToken);
  return readinessSchema.parse(
    await callSupabaseDevPortalAdmin(
      env,
      "getMerchOrderingReadiness",
      { adminToken },
      fetcher,
    ),
  );
}

export async function setSupabaseDevMerchOrderingMode(
  env: SupabaseDevRoomsEnv,
  adminToken: string,
  orderingMode: SupabaseDevMerchOrderingMode,
  fetcher: typeof fetch = fetch,
): Promise<z.infer<typeof updateSchema>> {
  requireStagingAdmin(env, adminToken);
  return updateSchema.parse(
    await callSupabaseDevPortalAdmin(
      env,
      "setMerchOrderingMode",
      { adminToken, orderingMode: orderingModeSchema.parse(orderingMode) },
      fetcher,
    ),
  );
}
