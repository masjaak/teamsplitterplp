import {
  DEV_SUPABASE_HOST,
  validatedDevConfig,
  type SupabaseDevRoomsEnv,
} from "./plp-supabase-dev-config";

export type SupabaseDevPortalStatus = {
  portalStatus?: string;
  portalMessage?: string;
  portalSubtext?: string;
};

function parsePortalStatus(value: unknown): SupabaseDevPortalStatus | null {
  if (value === null) return null;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Supabase DEV portal status response is invalid");
  }
  const row = value as Record<string, unknown>;
  if (Object.keys(row).some((key) => !["portalStatus", "portalMessage", "portalSubtext"].includes(key))) {
    throw new Error("Supabase DEV portal status response contains private fields");
  }
  for (const key of ["portalStatus", "portalMessage", "portalSubtext"] as const) {
    if (row[key] !== undefined && typeof row[key] !== "string") {
      throw new Error("Supabase DEV portal status response is invalid");
    }
  }
  return {
    ...(typeof row.portalStatus === "string" ? { portalStatus: row.portalStatus } : {}),
    ...(typeof row.portalMessage === "string" ? { portalMessage: row.portalMessage } : {}),
    ...(typeof row.portalSubtext === "string" ? { portalSubtext: row.portalSubtext } : {}),
  };
}

export async function getSupabaseDevPortalStatus(
  env: SupabaseDevRoomsEnv,
  fetcher: typeof fetch = fetch,
): Promise<SupabaseDevPortalStatus | null> {
  const { publishableKey } = validatedDevConfig(env);
  const response = await fetcher(`${DEV_SUPABASE_HOST}/rest/v1/rpc/plp_public_portal_status_v1`, {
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
    throw new Error("Supabase DEV portal status request failed (HTTP " + response.status + ")");
  }
  const value: unknown = await response.json();
  return parsePortalStatus(value);
}
