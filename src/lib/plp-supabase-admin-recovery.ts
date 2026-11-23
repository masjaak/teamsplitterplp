/**
 * Isolated admin recovery client with strict DEV and PROD binding.
 * No Convex imports, secret/service-role keys, or production fallback.
 * Server remains authoritative for opaque admin sessions and member_review RBAC.
 */
const DEV_ORIGIN = "https://rlbyswuwtbhssbicgeao.supabase.co";
const PROD_ORIGIN = "https://suvtgnqkjbafvaqcnpes.supabase.co";

export type RecoveryEnv = {
  VITE_PLP_RUNTIME_ENVIRONMENT?: string;
  VITE_PLP_BACKEND_SOURCE?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
};

export type RecoveryOperation =
  | "loginAdmin"
  | "getCurrentAdminAccess"
  | "listMemberVerificationQueue"
  | "manualApproveMember"
  | "listPendingProfileUpdateRequests"
  | "reviewProfileUpdateRequest"
  | "listPendingMemberClaims"
  | "reviewMemberClaim"
  | "getSettings"
  | "setPortalStatus"
  | "revokeAdminSession";

const supported = new Set<RecoveryOperation>([
  "loginAdmin",
  "getCurrentAdminAccess",
  "listMemberVerificationQueue",
  "manualApproveMember",
  "listPendingProfileUpdateRequests",
  "reviewProfileUpdateRequest",
  "listPendingMemberClaims",
  "reviewMemberClaim",
  "getSettings",
  "setPortalStatus",
  "revokeAdminSession",
]);
const productionSupported = new Set<RecoveryOperation>([
  "loginAdmin",
  "getCurrentAdminAccess",
  "listMemberVerificationQueue",
  "manualApproveMember",
  "listPendingProfileUpdateRequests",
  "reviewProfileUpdateRequest",
  "revokeAdminSession",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function recoveryConfig(env: RecoveryEnv): { endpoint: string; key: string } {
  const isStaging =
    env.VITE_PLP_RUNTIME_ENVIRONMENT === "staging" &&
    env.VITE_PLP_BACKEND_SOURCE === "supabase_dev_admin";
  const isProduction =
    env.VITE_PLP_RUNTIME_ENVIRONMENT === "production" &&
    env.VITE_PLP_BACKEND_SOURCE === "supabase_prod_core";
  if (!isStaging && !isProduction) {
    throw new Error("Unsupported PLP admin recovery runtime.");
  }
  const expected = isProduction ? PROD_ORIGIN : DEV_ORIGIN;
  if (env.VITE_SUPABASE_URL?.replace(/\/$/, "") !== expected) {
    throw new Error("Supabase project does not match the signed release environment.");
  }
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!key || !/^(?:sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)$/.test(key)) {
    throw new Error("Supabase publishable key is unavailable.");
  }
  return { endpoint: expected + "/functions/v1/plp-admin", key };
}

export async function callRecoveryAdmin<T>(
  env: RecoveryEnv,
  operation: RecoveryOperation,
  args: Record<string, unknown>,
  fetcher: typeof fetch = fetch,
): Promise<T> {
  const { endpoint, key } = recoveryConfig(env);
  if (!supported.has(operation)) throw new Error("Unsupported admin operation.");
  if (env.VITE_PLP_RUNTIME_ENVIRONMENT === "production" && !productionSupported.has(operation)) {
    throw new Error("Operation not enabled on the production admin backend.");
  }
  const response = await fetcher(endpoint, {
    method: "POST",
    cache: "no-store",
    headers: {
      "content-type": "application/json",
      apikey: key,
    },
    body: JSON.stringify({ operation, args }),
  });
  if (!response.ok) {
    if (response.status === 401) throw new Error("Sesi atau kredensial admin tidak valid.");
    if (response.status === 403) throw new Error("Akses admin ditolak.");
    if (response.status === 429) throw new Error("Terlalu banyak percobaan. Coba lagi nanti.");
    throw new Error("Layanan admin belum tersedia (HTTP " + response.status + ").");
  }
  const payload: unknown = await response.json();
  if (!isRecord(payload) || "error" in payload || !("result" in payload)) {
    throw new Error("Respons layanan admin tidak valid.");
  }
  return payload.result as T;
}
