/**
 * Temporary DEV-only admin recovery client.
 * No Convex imports, secret/service-role keys, or production fallback.
 * Server remains authoritative for opaque admin sessions and member_review RBAC.
 */
const DEV_ORIGIN = "https://rlbyswuwtbhssbicgeao.supabase.co";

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
  | "listPendingProfileUpdateRequests"
  | "reviewProfileUpdateRequest"
  | "listPendingMemberClaims"
  | "reviewMemberClaim"
  | "revokeAdminSession";

const supported = new Set<RecoveryOperation>([
  "loginAdmin",
  "getCurrentAdminAccess",
  "listMemberVerificationQueue",
  "listPendingProfileUpdateRequests",
  "reviewProfileUpdateRequest",
  "listPendingMemberClaims",
  "reviewMemberClaim",
  "revokeAdminSession",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function recoveryConfig(env: RecoveryEnv): { endpoint: string; key: string } {
  if (env.VITE_PLP_RUNTIME_ENVIRONMENT !== "staging" ||
      env.VITE_PLP_BACKEND_SOURCE !== "supabase_dev_admin") {
    throw new Error("Supabase admin recovery is staging-only.");
  }
  if (env.VITE_SUPABASE_URL?.replace(/\/$/, "") !== DEV_ORIGIN) {
    throw new Error("Admin recovery must use the isolated PLP DEV project.");
  }
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!key || !/^(?:sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)$/.test(key)) {
    throw new Error("DEV publishable key is unavailable.");
  }
  return { endpoint: DEV_ORIGIN + "/functions/v1/plp-admin", key };
}

export async function callRecoveryAdmin<T>(
  env: RecoveryEnv,
  operation: RecoveryOperation,
  args: Record<string, unknown>,
  fetcher: typeof fetch = fetch,
): Promise<T> {
  const { endpoint, key } = recoveryConfig(env);
  if (!supported.has(operation)) throw new Error("Unsupported admin operation.");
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
  if (!isRecord(payload) || ("error" in payload) || !("result" in payload)) {
    throw new Error("Respons layanan admin tidak valid.");
  }
  return payload.result as T;
}
