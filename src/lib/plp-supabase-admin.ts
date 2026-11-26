import {
  DEV_SUPABASE_HOST,
  isSupabaseDevPortalStatusEnabled,
  isSupabaseDevMemberDatabaseEnabled,
  isSupabaseDevProfileUpdatesEnabled,
  isSupabaseDevAnalyticsEnabled,
  isSupabaseDevPublicReviewsEnabled,
  isSupabaseDevMerchOrdersEnabled,
  validatedDevConfig,
  type SupabaseDevRoomsEnv,
} from "./plp-supabase-dev-config";

const PROD_SUPABASE_HOST = "https://suvtgnqkjbafvaqcnpes.supabase.co";
const PUBLIC_SUPABASE_KEY = /^(?:sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)$/;

export type SupabasePortalAdminOperation =
  | "loginAdmin"
  | "revokeAdminSession"
  | "getCurrentAdmin"
  | "getCurrentAdminAccess"
  | "getSettings"
  | "ensureDefaultSettings"
  | "saveSettings"
  | "setPortalStatus"
  | "getAdminSettings"
  | "saveAdminSettings"
  | "listPendingMemberClaims"
  | "listClaimedMemberRows"
  | "reviewMemberClaim"
  | "listPendingProfileUpdateRequests"
  | "reviewProfileUpdateRequest"
  | "getAdminAnalyticsStats"
  | "getMerchOrderingReadiness"
  | "setMerchOrderingMode"
  | "listPublicReviews"
  | "pendingPublicReviewCount"
  | "setPublicReviewStatus"
  | "setPublicReviewVisibility"
  | "setPublicReviewRoleLabel"
  | "setPublicReviewerModerationStatus"
  | "createAdminInvite"
  | "registerAdminWithInvite"
  | "updateMyAdminProfile"
  | "changeMyAdminPassword"
  | "listAdmins"
  | "deleteAdmin"
  | "listAdminInvites"
  | "revokeAdminInvite"
  | "listAdminAccess"
  | "activateAdmin"
  | "disableAdmin"
  | "grantPermission"
  | "revokePermission"
  | "dashboardSummary"
  | "getAdminAnalyticsStats";

const memberDatabaseOperations = new Set<SupabasePortalAdminOperation>([
  "listPendingMemberClaims",
  "listClaimedMemberRows",
  "reviewMemberClaim",
]);
const profileUpdateOperations = new Set<SupabasePortalAdminOperation>([
  "listPendingProfileUpdateRequests",
  "reviewProfileUpdateRequest",
]);
const analyticsOperations = new Set<SupabasePortalAdminOperation>(["getAdminAnalyticsStats"]);
const merchOrderingOperations = new Set<SupabasePortalAdminOperation>([
  "getMerchOrderingReadiness",
  "setMerchOrderingMode",
]);
const publicReviewOperations = new Set<SupabasePortalAdminOperation>([
  "listPublicReviews",
  "pendingPublicReviewCount",
  "setPublicReviewStatus",
  "setPublicReviewVisibility",
  "setPublicReviewRoleLabel",
  "setPublicReviewerModerationStatus",
]);
const adminSessionOperations = new Set<SupabasePortalAdminOperation>([
  "loginAdmin",
  "revokeAdminSession",
  "getCurrentAdmin",
  "getCurrentAdminAccess",
]);
const adminManagementOperations = new Set<SupabasePortalAdminOperation>([
  "createAdminInvite",
  "registerAdminWithInvite",
  "updateMyAdminProfile",
  "changeMyAdminPassword",
  "listAdmins",
  "deleteAdmin",
  "listAdminInvites",
  "revokeAdminInvite",
  "listAdminAccess",
  "activateAdmin",
  "disableAdmin",
  "grantPermission",
  "revokePermission",
]);

const adminModes = [
  isSupabaseDevPortalStatusEnabled,
  isSupabaseDevMemberDatabaseEnabled,
  isSupabaseDevProfileUpdatesEnabled,
  isSupabaseDevAnalyticsEnabled,
  isSupabaseDevPublicReviewsEnabled,
  isSupabaseDevMerchOrdersEnabled,
];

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

export function isSupabaseAdminRuntime(env: SupabaseDevRoomsEnv): boolean {
  const origin = env.VITE_SUPABASE_URL?.replace(/\/$/, "");
  if (env.VITE_PLP_RUNTIME_ENVIRONMENT === "production") {
    return env.VITE_PLP_BACKEND_SOURCE === "supabase_prod_core" && origin === PROD_SUPABASE_HOST;
  }
  return (
    env.VITE_PLP_RUNTIME_ENVIRONMENT === "staging" &&
    ["supabase_dev_admin", "supabase_dev_rooms", "supabase_dev_self"].includes(
      env.VITE_PLP_BACKEND_SOURCE ?? "",
    ) &&
    origin === DEV_SUPABASE_HOST
  );
}

/** The Convex-compatible runtime serves canonical routes through their original Convex code paths. */
export function isCanonicalRuntimeEnabled(env: { VITE_PLP_CONVEX_RUNTIME?: string }): boolean {
  return env.VITE_PLP_CONVEX_RUNTIME === "enabled";
}

export function isSupabaseAdminShellRuntime(env: SupabaseDevRoomsEnv, pathname: string): boolean {
  if (isCanonicalRuntimeEnabled(env)) return false;
  const isAdminPath = pathname === "/admin" || pathname.startsWith("/admin/");
  return isAdminPath && pathname !== "/admin/recovery" && isSupabaseAdminRuntime(env);
}

// Admin modules whose every runtime call is served by plp-admin. Others render a
// migration notice inside the canonical shell instead of calling disabled Convex.
const SUPABASE_READY_ADMIN_PATHS = new Set([
  "/admin",
  "/admin/admins",
  "/admin/team-management",
  "/admin/teams",
]);

export function isSupabaseReadyAdminPath(pathname: string): boolean {
  return SUPABASE_READY_ADMIN_PATHS.has(pathname.replace(/\/+$/, "") || "/admin");
}

function validatedAdminConfig(env: SupabaseDevRoomsEnv) {
  if (!isSupabaseAdminRuntime(env)) {
    throw new Error("PLP Admin requires a signed DEV or PROD Supabase runtime.");
  }
  const endpoint = env.VITE_SUPABASE_URL!.replace(/\/$/, "");
  const publishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!publishableKey || !PUBLIC_SUPABASE_KEY.test(publishableKey)) {
    throw new Error("Supabase publishable key is unavailable.");
  }
  return { endpoint: `${endpoint}/functions/v1/plp-admin`, publishableKey };
}

export async function callSupabaseAdmin<T>(
  env: SupabaseDevRoomsEnv,
  operation: SupabasePortalAdminOperation,
  args: Record<string, unknown>,
  fetcher: typeof fetch = fetch,
): Promise<T> {
  const { endpoint, publishableKey } = validatedAdminConfig(env);
  const response = await fetcher(endpoint, {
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
      { message: "Supabase Admin request failed." },
      response.status,
    );
  }
  if (!response.ok || body.error) {
    const message =
      typeof body.error?.message === "string"
        ? body.error.message.slice(0, 240)
        : "Supabase Admin request failed.";
    const code = typeof body.error?.code === "string" ? body.error.code : undefined;
    throw new SupabasePortalAdminError({ code, message }, response.status);
  }
  if (!("result" in body)) {
    throw new SupabasePortalAdminError(
      { message: "Supabase Admin response is invalid." },
      response.status,
    );
  }
  return body.result as T;
}

export async function callSupabaseDevPortalAdmin<T>(
  env: SupabaseDevRoomsEnv,
  operation: SupabasePortalAdminOperation,
  args: Record<string, unknown>,
  fetcher: typeof fetch = fetch,
): Promise<T> {
  const enabled = analyticsOperations.has(operation)
    ? isSupabaseDevAnalyticsEnabled(env)
    : merchOrderingOperations.has(operation)
      ? isSupabaseDevMerchOrdersEnabled(env)
      : publicReviewOperations.has(operation)
        ? isSupabaseDevPublicReviewsEnabled(env)
        : memberDatabaseOperations.has(operation)
          ? isSupabaseDevMemberDatabaseEnabled(env)
          : profileUpdateOperations.has(operation)
            ? isSupabaseDevProfileUpdatesEnabled(env)
            : adminSessionOperations.has(operation)
              ? adminModes.some((isEnabled) => isEnabled(env))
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

export function subscribeToSupabaseDevProfileUpdateAdminSignal(
  env: SupabaseDevRoomsEnv,
  onChange: () => void,
): (() => void) | undefined {
  if (!isSupabaseDevProfileUpdatesEnabled(env)) return;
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
        .channel("plp-profile-update-admin-signal")
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "plp_profile_update_admin_signal_v1",
            filter: "singleton=eq.true",
          },
          onChange,
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT")
            onChange();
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
