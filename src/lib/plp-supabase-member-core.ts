/**
 * Isolated owner-authenticated member profile bridge for emergency PLP cutover.
 * Uses the current Clerk session token, Supabase Third-Party Auth, and server RLS.
 * No Convex imports, service-role keys, caller-supplied owner IDs or fallback data.
 */
import type { ProfileFormValues } from "@/features/profile-form/model";
import type { MemberStatusProfile } from "@/lib/member-status";

const DEV = "https://rlbyswuwtbhssbicgeao.supabase.co";
const PROD = "https://suvtgnqkjbafvaqcnpes.supabase.co";

export type MemberRuntimeEnv = {
  VITE_PLP_RUNTIME_ENVIRONMENT?: string;
  VITE_PLP_BACKEND_SOURCE?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  VITE_PLP_CONVEX_RUNTIME?: string;
};

type TokenGetter = () => Promise<string | null>;
export type MemberRecord = Record<string, unknown> & {
  convex_id: string;
  clerk_user_id: string;
  member_status?: string | null;
  updated_at_ms: number;
};
export type MemberWriteResult = {
  ok: boolean;
  profileId?: string;
  memberStatus?: string;
  profileUpdateStatus?: "pending" | null;
};

function stringField(row: MemberRecord, key: string): string | null {
  return typeof row[key] === "string" ? (row[key] as string) : null;
}

function numberField(row: MemberRecord, key: string): number | null {
  return typeof row[key] === "number" && Number.isFinite(row[key]) ? (row[key] as number) : null;
}

function booleanField(row: MemberRecord, key: string): boolean | null {
  return typeof row[key] === "boolean" ? (row[key] as boolean) : null;
}

export function memberRecordToStatusProfile(
  row: MemberRecord | null | undefined,
): MemberStatusProfile | null | undefined {
  if (row === null || row === undefined) return row;
  return {
    clerkUserId: row.clerk_user_id,
    memberStatus: stringField(row, "member_status"),
    displayName: stringField(row, "display_name"),
    whatsappName: stringField(row, "whatsapp_name"),
    ingameNickname: stringField(row, "ingame_nickname"),
    ingameNicknameDisplay: stringField(row, "ingame_nickname_display"),
    mobileLegendId: stringField(row, "mobile_legend_id"),
    mlbbId: stringField(row, "mlbb_id"),
    mlbbServerId: stringField(row, "mlbb_server_id"),
    mainRole: stringField(row, "main_role"),
    currentRank: stringField(row, "current_rank"),
    participationStatus: stringField(row, "participation_status"),
    moderationStatus: stringField(row, "moderation_status"),
    membershipDeactivatedAt: numberField(row, "membership_deactivated_at_ms"),
    province: stringField(row, "province"),
    cityOrRegency: stringField(row, "city_or_regency"),
    reasonToJoin: stringField(row, "reason_to_join"),
    cultureConsent: booleanField(row, "culture_consent"),
    createdAt: numberField(row, "created_at_ms"),
    updatedAt: row.updated_at_ms,
    submittedAt: numberField(row, "submitted_at_ms"),
  };
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isSupabaseMemberRuntime(env: MemberRuntimeEnv): boolean {
  // The canonical runtime serves members through the original functions (plp-runtime); member-core
  // reads plp_domain.profiles, which never sees profiles created there.
  if (env.VITE_PLP_CONVEX_RUNTIME === "enabled") return false;
  const staging =
    env.VITE_PLP_RUNTIME_ENVIRONMENT === "staging" &&
    (env.VITE_PLP_BACKEND_SOURCE === "supabase_dev_admin" ||
      env.VITE_PLP_BACKEND_SOURCE === "supabase_dev_self");
  const prod =
    env.VITE_PLP_RUNTIME_ENVIRONMENT === "production" &&
    env.VITE_PLP_BACKEND_SOURCE === "supabase_prod_core";
  return staging || prod;
}

export function memberCoreConfig(env: MemberRuntimeEnv) {
  if (!isSupabaseMemberRuntime(env)) throw new Error("Supabase member runtime is not enabled.");
  const prod =
    env.VITE_PLP_RUNTIME_ENVIRONMENT === "production" &&
    env.VITE_PLP_BACKEND_SOURCE === "supabase_prod_core";
  const origin = prod ? PROD : DEV;
  if (env.VITE_SUPABASE_URL?.replace(/\/$/, "") !== origin) {
    throw new Error("Supabase member project binding mismatch.");
  }
  const apikey = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!apikey || !/^(?:sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)$/.test(apikey)) {
    throw new Error("Supabase publishable key is missing.");
  }
  return { origin, apikey };
}

async function memberRequest(
  env: MemberRuntimeEnv,
  getToken: TokenGetter,
  path: string,
  method: "GET" | "POST",
  payload?: Record<string, unknown>,
  fetcher: typeof fetch = fetch,
): Promise<unknown> {
  const { origin, apikey } = memberCoreConfig(env);
  const token = await getToken();
  if (!token || typeof token !== "string")
    throw new Error("Sesi Clerk belum tersedia. Login ulang.");
  const response = await fetcher(origin + path, {
    method,
    cache: "no-store",
    headers: {
      apikey,
      authorization: "Bearer " + token,
      "content-type": "application/json",
      accept: "application/json",
    },
    ...(payload ? { body: JSON.stringify(payload) } : {}),
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error("Sesi login belum terhubung ke Supabase. Login ulang dan coba lagi.");
    }
    // Do not display raw SQL/PostgREST errors that might include private details.
    throw new Error("Data profil belum dapat diproses (HTTP " + response.status + ").");
  }
  return response.json();
}

/** RLS grants only the row whose clerk_user_id matches auth.jwt()->>'sub'. */
export async function readMemberProfile(
  env: MemberRuntimeEnv,
  getToken: TokenGetter,
  expectedClerkUserId: string,
  fetcher: typeof fetch = fetch,
): Promise<MemberRecord | null> {
  if (!expectedClerkUserId) throw new Error("Clerk user identity missing.");
  const rows = await memberRequest(
    env,
    getToken,
    "/rest/v1/plp_member_self_v1?select=*&limit=2",
    "GET",
    undefined,
    fetcher,
  );
  if (!Array.isArray(rows) || rows.length > 1) throw new Error("Invalid member profile readback.");
  if (rows.length === 0) return null;
  if (
    !record(rows[0]) ||
    rows[0].clerk_user_id !== expectedClerkUserId ||
    typeof rows[0].convex_id !== "string" ||
    typeof rows[0].updated_at_ms !== "number"
  ) {
    throw new Error("Member ownership verification failed.");
  }
  return rows[0] as MemberRecord;
}

export async function readPendingMemberUpdate(
  env: MemberRuntimeEnv,
  getToken: TokenGetter,
  fetcher: typeof fetch = fetch,
): Promise<Record<string, unknown> | null> {
  const data = await memberRequest(
    env,
    getToken,
    "/rest/v1/rpc/plp_member_pending_profile_update_v1",
    "POST",
    {},
    fetcher,
  );
  return data == null ? null : record(data) ? data : null;
}

export function profilePayload(
  values: ProfileFormValues,
  mode: "create" | "onboarding" | "edit",
  avatar?: string,
): Record<string, unknown> {
  // Explicit allowlist: no clerkUserId, adminToken, memberStatus or other privileged fields.
  const output: Record<string, unknown> = {
    displayName: values.displayName,
    plpUsername: values.plpUsername || undefined,
    discordUsername: values.discordUsername || undefined,
    whatsappName: values.whatsappName,
    ingameNickname: values.ingameNickname,
    mobileLegendId: values.mobileLegendId,
    mlbbServer: values.mlbbServer || values.mlbbServerId || undefined,
    mlbbId: values.mlbbId || values.mobileLegendId,
    mlbbServerId: values.mlbbServerId || undefined,
    mainRole: values.mainRole,
    secondaryRole: values.secondaryRole || undefined,
    currentRank: values.currentRank,
    currentRankStars: values.currentRankStars,
    usualPlayTime: values.usualPlayTime || undefined,
    province: values.province,
    cityOrRegency: values.cityOrRegency,
    district: values.district || undefined,
    alreadyJoinedCommunityGroup: values.alreadyJoinedCommunityGroup,
    referralName: values.referralName || undefined,
    reasonToJoin: values.reasonToJoin,
    cultureConsent: values.cultureConsent,
    registrationMode: values.registrationMode,
    allowNotifications: values.allowNotifications,
    hasChildren: values.hasChildren,
    discoverySource: values.discoverySource || undefined,
    ...(avatar ? { avatar } : {}),
  };
  if (mode !== "edit") {
    if (
      !values.maritalStatus ||
      values.eligibilityAttested !== true ||
      values.notificationConsent !== true
    ) {
      throw new Error("Pernyataan eligibility dan consent belum lengkap.");
    }
    output.maritalStatus = values.maritalStatus;
    output.eligibilityAttested = true;
    output.notificationConsent = true;
  }
  return output;
}

export async function saveMemberProfile(
  env: MemberRuntimeEnv,
  getToken: TokenGetter,
  mode: "create" | "onboarding" | "edit",
  values: ProfileFormValues,
  avatar?: string,
  fetcher: typeof fetch = fetch,
): Promise<MemberWriteResult> {
  const p_profile = profilePayload(values, mode, avatar);
  const path =
    mode === "create"
      ? "/rest/v1/rpc/plp_create_member_profile_v1"
      : "/rest/v1/rpc/plp_update_member_profile_v1";
  const input: Record<string, unknown> =
    mode === "create" ? { p_profile } : { p_profile, p_mode: mode };
  const result = await memberRequest(env, getToken, path, "POST", input, fetcher);
  if (!record(result) || result.ok !== true)
    throw new Error("Respons penyimpanan profil tidak valid.");
  return result as MemberWriteResult;
}
