/**
 * Staging-only Clerk -> Supabase third-party auth read pilot.
 *
 * IMPORTANT:
 * - This does not enable Supabase Third-Party Auth automatically.
 * - The caller must supply a verified Clerk SESSION token getter.
 * - Never accept an owner identifier from user input: RLS derives owner
 *   from the Clerk JWT sub claim after Supabase verifies its signature.
 * - Only a Supabase publishable key belongs in this browser request.
 * - Production runtime must not use this stale DEV snapshot.
 */
import { z } from "zod";
import type { ProfileFormValues } from "@/features/profile-form/model";

const SUPABASE_DEV_ORIGIN = "https://rlbyswuwtbhssbicgeao.supabase.co";
const PROFILE_TABLE = "plp_member_self_v1";

export type SupabaseMemberAuthEnv = {
  VITE_PLP_RUNTIME_ENVIRONMENT?: string;
  VITE_PLP_SUPABASE_MEMBER_SELF?: string;
  VITE_PLP_SUPABASE_PROFILE_CREATE?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
};

export type SupabaseMemberProfileCreateInput = ProfileFormValues & { avatar?: string };

const profileSchema = z
  .object({
    convex_id: z.string().min(1),
    clerk_user_id: z.string().min(1),
    display_name: z.string().nullable(),
    plp_username: z.string().nullable(),
    discord_username: z.string().nullable(),
    ingame_nickname: z.string(),
    ingame_nickname_display: z.string().nullable(),
    whatsapp_name: z.string(),
    mobile_legend_id: z.string(),
    mlbb_server: z.string().nullable(),
    mlbb_id: z.string().nullable(),
    mlbb_server_id: z.string().nullable(),
    secondary_role: z.string().nullable(),
    current_rank_stars: z.number().nullable(),
    usual_play_time: z.string().nullable(),
    registration_mode: z.string(),
    main_role: z.string(),
    current_rank: z.string(),
    participation_status: z.string(),
    member_status: z.string().nullable(),
    moderation_status: z.string().nullable(),
    membership_deactivated_at_ms: z.number().nullable(),
    membership_deleted_at_ms: z.number().nullable(),
    needs_review_reason: z.string().nullable(),
    rejected_reason: z.string().nullable(),
    banned_reason: z.string().nullable(),
    submitted_at_ms: z.number().nullable(),
    province: z.string().nullable(),
    city_or_regency: z.string().nullable(),
    district: z.string().nullable(),
    already_joined_community_group: z.string().nullable(),
    referral_name: z.string().nullable(),
    reason_to_join: z.string().nullable(),
    culture_consent: z.boolean().nullable(),
    allow_notifications: z.boolean(),
    calendar_connected: z.boolean(),
    notification_consent_at_ms: z.number().nullable(),
    created_at_ms: z.number(),
    updated_at_ms: z.number(),
  })
  .strict();

const profileCreateInputSchema = z
  .object({
    displayName: z.string(),
    plpUsername: z.string(),
    discordUsername: z.string(),
    whatsappName: z.string(),
    ingameNickname: z.string(),
    mobileLegendId: z.string(),
    mlbbServer: z.string(),
    mlbbId: z.string(),
    mlbbServerId: z.string(),
    mainRole: z.string(),
    secondaryRole: z.string(),
    currentRank: z.string(),
    currentRankStars: z.number().optional(),
    usualPlayTime: z.string(),
    province: z.string(),
    cityOrRegency: z.string(),
    district: z.string(),
    alreadyJoinedCommunityGroup: z.enum(["yes", "no"]),
    referralName: z.string(),
    reasonToJoin: z.string(),
    cultureConsent: z.boolean(),
    notificationConsent: z.boolean(),
    registrationMode: z.enum(["solo", "team"]),
    allowNotifications: z.boolean(),
    maritalStatus: z.string().optional(),
    eligibilityAttested: z.boolean().optional(),
    hasChildren: z.boolean().optional(),
    discoverySource: z.string().optional(),
    avatar: z.string().optional(),
  })
  .strict();

const profileCreateResultSchema = z
  .object({
    ok: z.literal(true),
    memberStatus: z.literal("pending_review"),
    profileId: z.string().min(1),
  })
  .strict();

const profileCreateMessages: Record<string, string> = {
  allow_notifications_invalid: "Pengaturan notifikasi tidak valid.",
  admin_profile_not_allowed: "Akun admin tidak diproses sebagai member.",
  already_joined_invalid: "Status join grup komunitas tidak valid.",
  community_group_invalid: "Status join grup komunitas tidak valid.",
  discovery_source_invalid: "Sumber kenal PLP tidak valid.",
  eligibility_attestation_required: "Pernyataan kelayakan wajib dicentang.",
  has_children_invalid: "Data jumlah anak tidak valid.",
  ineligible_marital_status:
    "Pak Login Pak saat ini dikhususkan untuk bapak-bapak yang sudah menikah atau berstatus duda.",
  marital_status_ineligible:
    "Pak Login Pak saat ini dikhususkan untuk bapak-bapak yang sudah menikah atau berstatus duda.",
  marital_status_invalid: "Status pernikahan tidak valid.",
  marital_status_required: "Status pernikahan wajib dipilih.",
  main_role_invalid: "Main role tidak valid.",
  mlbb_id_invalid: "Mobile Legends ID tidak valid.",
  mlbb_id_required: "ID MLBB wajib diisi.",
  mlbb_server_invalid: "Server ID MLBB tidak valid.",
  mlbb_server_required: "Server ID MLBB wajib diisi.",
  nickname_server_mismatch: "ID MLBB dan Server ID tidak cocok.",
  notification_consent_required: "Consent notifikasi wajib dicentang.",
  nickname_taken: "Nickname in-game ini udah dipakai user lain. Pilih yang lain.",
  plp_username_invalid:
    "Username hanya boleh huruf, angka, underscore, titik, dan dash; panjang 2-24 karakter.",
  profile_field_required: "Ada data profil wajib yang belum lengkap.",
  profile_exists: "Profil sudah ada. Pakai update aja.",
  profile_create_not_ready: "Pendaftaran profil baru belum tersedia. Coba lagi nanti.",
  profile_payload_invalid: "Data profil tidak valid. Periksa kembali isi formulir.",
  profile_required_field: "Masih ada data profil wajib yang belum diisi.",
  profile_text_invalid: "Salah satu data profil mengandung karakter tidak valid.",
  profile_text_too_long: "Salah satu data profil terlalu panjang.",
  rank_invalid: "Rank tidak valid.",
  rank_stars_invalid: "Jumlah Bintang tidak valid.",
  registration_mode_invalid: "Registration mode tidak valid.",
  role_invalid: "Role tidak valid.",
  secondary_role_invalid: "Secondary role tidak valid.",
  secondary_role_same_as_main: "Secondary role harus beda dari main role.",
  server_id_invalid: "Server ID MLBB tidak valid.",
  whatsapp_invalid: "Nomor WhatsApp tidak valid.",
  culture_consent_required: "Consent kultur PLP wajib dicentang.",
};

export type SupabaseSelfProfile = {
  id: string;
  clerkUserId: string;
  displayName: string | null;
  plpUsername: string | null;
  discordUsername: string | null;
  ingameNickname: string;
  ingameNicknameDisplay: string | null;
  whatsappName: string;
  mobileLegendId: string;
  mlbbServer: string | null;
  mlbbId: string | null;
  mlbbServerId: string | null;
  secondaryRole: string | null;
  currentRankStars: number | null;
  usualPlayTime: string | null;
  registrationMode: string;
  mainRole: string;
  currentRank: string;
  participationStatus: string;
  memberStatus: string | null;
  moderationStatus: string | null;
  membershipDeactivatedAt: number | null;
  membershipDeletedAt: number | null;
  needsReviewReason: string | null;
  rejectedReason: string | null;
  bannedReason: string | null;
  submittedAt: number | null;
  province: string | null;
  cityOrRegency: string | null;
  district: string | null;
  alreadyJoinedCommunityGroup: string | null;
  referralName: string | null;
  reasonToJoin: string | null;
  cultureConsent: boolean | null;
  allowNotifications: boolean;
  calendarConnected: boolean;
  notificationConsentAt: number | null;
  createdAt: number;
  updatedAt: number;
};

export function isSupabaseDevMemberSelfEnabled(env: SupabaseMemberAuthEnv): boolean {
  return (
    env.VITE_PLP_RUNTIME_ENVIRONMENT === "staging" && env.VITE_PLP_SUPABASE_MEMBER_SELF === "true"
  );
}

export function isSupabaseDevProfileCreateEnabled(env: SupabaseMemberAuthEnv): boolean {
  return isSupabaseDevMemberSelfEnabled(env) && env.VITE_PLP_SUPABASE_PROFILE_CREATE === "true";
}

export function getSupabaseMemberAuthEnvFromVite(): SupabaseMemberAuthEnv {
  return {
    VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT as
      string | undefined,
    VITE_PLP_SUPABASE_MEMBER_SELF: import.meta.env.VITE_PLP_SUPABASE_MEMBER_SELF as
      string | undefined,
    VITE_PLP_SUPABASE_PROFILE_CREATE: import.meta.env.VITE_PLP_SUPABASE_PROFILE_CREATE as
      string | undefined,
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL as string | undefined,
    VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as
      string | undefined,
  };
}

export function subscribeToSupabaseDevMemberSelf(
  env: SupabaseMemberAuthEnv,
  clerkUserId: string,
  getClerkSessionToken: () => Promise<string | null>,
  onChange: () => void,
): (() => void) | undefined {
  if (!isSupabaseDevMemberSelfEnabled(env)) return;
  const { publishableKey } = validatedStagingConfig(env);
  let disposed = false;
  let removeChannel: (() => void) | undefined;
  void import("@supabase/supabase-js")
    .then(({ createClient }) => {
      if (disposed) return;
      const client = createClient(SUPABASE_DEV_ORIGIN, publishableKey, {
        accessToken: getClerkSessionToken,
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const channel = client
        .channel("plp-member-self-" + clerkUserId)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: PROFILE_TABLE,
            filter: "clerk_user_id=eq." + clerkUserId,
          },
          onChange,
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            onChange();
          }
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

export async function createMemberProfileInSupabaseDev(
  env: SupabaseMemberAuthEnv,
  profile: SupabaseMemberProfileCreateInput,
  getClerkSessionToken: () => Promise<string | null>,
  fetcher: typeof fetch = fetch,
): Promise<z.infer<typeof profileCreateResultSchema>> {
  if (!isSupabaseDevProfileCreateEnabled(env)) {
    throw new Error("PLP Supabase member profile create requires both staging feature flags");
  }
  const { publishableKey } = validatedStagingConfig(env);
  const body = profileCreateInputSchema.parse(profile);
  const token = await getClerkSessionToken();
  if (!token || typeof token !== "string") {
    throw new Error("Missing authenticated Clerk session");
  }
  const response = await fetcher(
    SUPABASE_DEV_ORIGIN + "/rest/v1/rpc/plp_create_member_profile_v1",
    {
      method: "POST",
      headers: {
        apikey: publishableKey,
        Authorization: "Bearer " + token,
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify({ p_profile: body }),
      cache: "no-store",
    },
  );
  if (!response.ok) {
    const errorBody: unknown = await response.json().catch(() => null);
    if (
      typeof errorBody === "object" &&
      errorBody !== null &&
      "code" in errorBody &&
      errorBody.code === "P0001" &&
      "message" in errorBody &&
      typeof errorBody.message === "string" &&
      Object.hasOwn(profileCreateMessages, errorBody.message)
    ) {
      throw new Error(profileCreateMessages[errorBody.message]);
    }
    throw new Error("PLP Supabase member profile create failed (HTTP " + response.status + ")");
  }
  return profileCreateResultSchema.parse(await response.json());
}

function validatedStagingConfig(env: SupabaseMemberAuthEnv) {
  if (!isSupabaseDevMemberSelfEnabled(env)) {
    throw new Error("PLP Supabase member-profile auth requires the staging feature flag");
  }
  if (env.VITE_SUPABASE_URL?.replace(/\/$/, "") !== SUPABASE_DEV_ORIGIN) {
    throw new Error("PLP Supabase member-profile read must target DEV");
  }
  const publishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (
    !publishableKey ||
    !/^(?:sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)$/.test(publishableKey)
  ) {
    throw new Error("PLP Supabase staging publishable key is missing");
  }
  return {
    url: SUPABASE_DEV_ORIGIN + "/rest/v1/" + PROFILE_TABLE,
    publishableKey,
  };
}

export async function readMyProfileFromSupabaseDev(
  env: SupabaseMemberAuthEnv,
  getClerkSessionToken: () => Promise<string | null>,
  fetcher: typeof fetch = fetch,
): Promise<SupabaseSelfProfile | null> {
  const { url, publishableKey } = validatedStagingConfig(env);
  const token = await getClerkSessionToken();
  if (!token || typeof token !== "string") {
    throw new Error("Missing authenticated Clerk session");
  }

  const params = new URLSearchParams({
    select: [
      "convex_id",
      "clerk_user_id",
      "display_name",
      "plp_username",
      "discord_username",
      "ingame_nickname",
      "ingame_nickname_display",
      "whatsapp_name",
      "mobile_legend_id",
      "mlbb_server",
      "mlbb_id",
      "mlbb_server_id",
      "secondary_role",
      "current_rank_stars",
      "usual_play_time",
      "registration_mode",
      "main_role",
      "current_rank",
      "participation_status",
      "member_status",
      "moderation_status",
      "membership_deactivated_at_ms",
      "membership_deleted_at_ms",
      "needs_review_reason",
      "rejected_reason",
      "banned_reason",
      "submitted_at_ms",
      "province",
      "city_or_regency",
      "district",
      "already_joined_community_group",
      "referral_name",
      "reason_to_join",
      "culture_consent",
      "allow_notifications",
      "calendar_connected",
      "notification_consent_at_ms",
      "created_at_ms",
      "updated_at_ms",
    ].join(","),
    limit: "2",
  });
  const response = await fetcher(url + "?" + params.toString(), {
    method: "GET",
    headers: {
      apikey: publishableKey,
      Authorization: "Bearer " + token,
      accept: "application/json",
    },
    cache: "no-store",
  });
  if (!response.ok) {
    // RLS/third-party auth may be unconfigured: do not return fallback data
    // or log a JWT, identity, or response body.
    throw new Error(
      "PLP Supabase member-profile authentication failed (HTTP " + response.status + ")",
    );
  }

  const data = z
    .array(profileSchema)
    .max(1)
    .parse(await response.json());
  if (data.length === 0) return null;
  const row = data[0];
  return {
    id: row.convex_id,
    clerkUserId: row.clerk_user_id,
    displayName: row.display_name,
    plpUsername: row.plp_username,
    discordUsername: row.discord_username,
    ingameNickname: row.ingame_nickname,
    ingameNicknameDisplay: row.ingame_nickname_display,
    whatsappName: row.whatsapp_name,
    mobileLegendId: row.mobile_legend_id,
    mlbbServer: row.mlbb_server,
    mlbbId: row.mlbb_id,
    mlbbServerId: row.mlbb_server_id,
    secondaryRole: row.secondary_role,
    currentRankStars: row.current_rank_stars,
    usualPlayTime: row.usual_play_time,
    registrationMode: row.registration_mode,
    mainRole: row.main_role,
    currentRank: row.current_rank,
    participationStatus: row.participation_status,
    memberStatus: row.member_status,
    moderationStatus: row.moderation_status,
    membershipDeactivatedAt: row.membership_deactivated_at_ms,
    membershipDeletedAt: row.membership_deleted_at_ms,
    needsReviewReason: row.needs_review_reason,
    rejectedReason: row.rejected_reason,
    bannedReason: row.banned_reason,
    submittedAt: row.submitted_at_ms,
    province: row.province,
    cityOrRegency: row.city_or_regency,
    district: row.district,
    alreadyJoinedCommunityGroup: row.already_joined_community_group,
    referralName: row.referral_name,
    reasonToJoin: row.reason_to_join,
    cultureConsent: row.culture_consent,
    allowNotifications: row.allow_notifications,
    calendarConnected: row.calendar_connected,
    notificationConsentAt: row.notification_consent_at_ms,
    createdAt: row.created_at_ms,
    updatedAt: row.updated_at_ms,
  };
}
