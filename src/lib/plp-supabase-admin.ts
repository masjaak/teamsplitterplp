import {
  DEV_SUPABASE_HOST,
  isSupabaseDevPortalStatusEnabled,
  isSupabaseDevMemberDatabaseEnabled,
  validatedDevConfig,
  type SupabaseDevRoomsEnv,
} from "./plp-supabase-dev-config";

export type SupabasePortalAdminOperation =
  | "loginAdmin"
  | "revokeAdminSession"
  | "getCurrentAdmin"
  | "getCurrentAdminAccess"
  | "getSettings"
  | "setPortalStatus"
  | "listPendingMemberClaims"
  | "listClaimedMemberRows"
  | "reviewMemberClaim";

const memberDatabaseOperations = new Set<SupabasePortalAdminOperation>([
  "listPendingMemberClaims",
  "listClaimedMemberRows",
  "reviewMemberClaim",
]);
const adminSessionOperations = new Set<SupabasePortalAdminOperation>([
  "loginAdmin",
  "revokeAdminSession",
  "getCurrentAdmin",
  "getCurrentAdminAccess",
]);

export class SupabasePortalAdminError extends Error {
  data: { code?: string; message: string };

  constructor(
    data: { code?: string; message: string },
    public status?: number,
  ) {
    super(data.message);
    this.data = data;
  }
}

export async function callSupabaseDevPortalAdmin<T>(
  env: SupabaseDevRoomsEnv,
  operation: SupabasePortalAdminOperation,
  args: Record<string, unknown>,
  fetcher: typeof fetch = fetch,
): Promise<T> {
  const enabled = memberDatabaseOperations.has(operation)
    ? isSupabaseDevMemberDatabaseEnabled(env)
    : adminSessionOperations.has(operation)
      ? isSupabaseDevPortalStatusEnabled(env) || isSupabaseDevMemberDatabaseEnabled(env)
      : isSupabaseDevPortalStatusEnabled(env);
  if (!enabled) {
    throw new Error("Supabase DEV portal administration is not enabled for this runtime");
  }
  const { publishableKey } = validatedDevConfig(env);
  const response = await fetcher(`${DEV_SUPABASE_HOST}/functions/v1/plp-admin`, {
    method: "POST",
    headers: {
      apikey: publishableKey,
      "Content-Type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({ operation, args }),
    cache: "no-store",
  });
  let body: { result?: unknown; error?: { code?: unknown; message?: unknown } };
  try {
    body = (await response.json()) as typeof body;
  } catch {
    throw new SupabasePortalAdminError(
      { message: "Supabase DEV admin request failed." },
      response.status,
    );
  }
  if (!response.ok || body.error) {
    const message =
      typeof body.error?.message === "string"
        ? body.error.message.slice(0, 240)
        : "Supabase DEV admin request failed.";
    const code = typeof body.error?.code === "string" ? body.error.code : undefined;
    throw new SupabasePortalAdminError({ code, message }, response.status);
  }
  return body.result as T;
}
