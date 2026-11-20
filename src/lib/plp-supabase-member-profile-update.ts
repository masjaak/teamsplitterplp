import { z } from "zod";
import type { ProfileFormValues } from "@/features/profile-form/model";
import {
  getSupabaseMemberAuthEnvFromVite,
  isSupabaseDevMemberSelfEnabled,
  profileMessages,
  validatedStagingConfig,
  type SupabaseMemberAuthEnv,
} from "./plp-supabase-member-self";

const SUPABASE_DEV_ORIGIN = "https://rlbyswuwtbhssbicgeao.supabase.co";
const profileUpdateMessages: Record<string, string> = {
  profile_update_not_ready: "Perubahan profil belum tersedia. Coba lagi nanti.",
  profile_not_found: "Profil belum dibuat.",
  profile_status_cannot_update: "Status member belum bisa update profile. Hubungi admin PLP.",
  profile_edit_requires_verified_member: "Lengkapi ulang data profil melalui alur member.",
  profile_self_projection_missing: "Data profil belum siap disimpan. Coba lagi nanti.",
  profile_field_not_allowed: "Data profil tidak valid. Periksa kembali isi formulir.",
};

export type SupabaseMemberProfileUpdateEnv = SupabaseMemberAuthEnv & {
  VITE_PLP_SUPABASE_PROFILE_UPDATES?: string;
};
export type SupabaseMemberProfileUpdateInput = Partial<ProfileFormValues> & { avatar?: string };
export type SupabaseMemberProfileUpdateMode = "edit" | "onboarding";

const onboardingInputSchema = z
  .object({
    displayName: z.string(),
    plpUsername: z.string().optional(),
    discordUsername: z.string().optional(),
    whatsappName: z.string(),
    ingameNickname: z.string(),
    mobileLegendId: z.string().optional(),
    mlbbServer: z.string().optional(),
    mlbbId: z.string().optional(),
    mlbbServerId: z.string().optional(),
    mainRole: z.string(),
    secondaryRole: z.string().optional(),
    currentRank: z.string(),
    currentRankStars: z.number().optional(),
    usualPlayTime: z.string().optional(),
    province: z.string(),
    cityOrRegency: z.string(),
    district: z.string().optional(),
    alreadyJoinedCommunityGroup: z.enum(["yes", "no"]),
    referralName: z.string().optional(),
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

const editInputSchema = z
  .object({
    displayName: z.string().optional(),
    plpUsername: z.string().optional(),
    discordUsername: z.string().optional(),
    whatsappName: z.string().optional(),
    ingameNickname: z.string().optional(),
    mobileLegendId: z.string().optional(),
    mlbbId: z.string().optional(),
    mlbbServer: z.string().optional(),
    mlbbServerId: z.string().optional(),
    mainRole: z.string().optional(),
    secondaryRole: z.string().optional(),
    currentRank: z.string().optional(),
    currentRankStars: z.number().optional(),
    usualPlayTime: z.string().optional(),
    province: z.string().optional(),
    cityOrRegency: z.string().optional(),
    district: z.string().optional(),
    alreadyJoinedCommunityGroup: z.enum(["yes", "no"]).optional(),
    referralName: z.string().optional(),
    reasonToJoin: z.string().optional(),
    cultureConsent: z.boolean().optional(),
    participationStatus: z.enum(["active", "paused"]).optional(),
    allowNotifications: z.boolean().optional(),
    calendarConnected: z.boolean().optional(),
    registrationMode: z.enum(["solo", "team"]).optional(),
    avatar: z.string().optional(),
  })
  .strict();

const updateResultSchema = z
  .object({
    ok: z.literal(true),
    id: z.string().min(1),
    profileId: z.string().min(1),
    memberStatus: z.string().nullable(),
    profileUpdateStatus: z.literal("pending").nullable().optional(),
    profileUpdateRequestId: z.string().optional(),
  })
  .strict();
const pendingUpdateSchema = z
  .object({
    status: z.literal("pending"),
    changedFields: z.array(z.string()),
    submittedAt: z.number(),
  })
  .strict();

export function isSupabaseDevProfileUpdatesEnabled(env: SupabaseMemberProfileUpdateEnv): boolean {
  return isSupabaseDevMemberSelfEnabled(env) && env.VITE_PLP_SUPABASE_PROFILE_UPDATES === "true";
}

export function getSupabaseMemberProfileUpdateEnvFromVite(): SupabaseMemberProfileUpdateEnv {
  return {
    ...getSupabaseMemberAuthEnvFromVite(),
    VITE_PLP_SUPABASE_PROFILE_UPDATES: import.meta.env.VITE_PLP_SUPABASE_PROFILE_UPDATES as
      string | undefined,
  };
}

export async function updateMemberProfileInSupabaseDev(
  env: SupabaseMemberProfileUpdateEnv,
  profile: SupabaseMemberProfileUpdateInput,
  mode: SupabaseMemberProfileUpdateMode,
  getClerkSessionToken: () => Promise<string | null>,
  fetcher: typeof fetch = fetch,
): Promise<z.infer<typeof updateResultSchema>> {
  if (!isSupabaseDevProfileUpdatesEnabled(env)) {
    throw new Error("PLP Supabase member profile updates require the staging feature flag");
  }
  const { publishableKey } = validatedStagingConfig(env);
  const body = (mode === "onboarding" ? onboardingInputSchema : editInputSchema).parse(profile);
  const token = await getClerkSessionToken();
  if (!token || typeof token !== "string") throw new Error("Missing authenticated Clerk session");
  const response = await fetcher(
    SUPABASE_DEV_ORIGIN + "/rest/v1/rpc/plp_update_member_profile_v1",
    {
      method: "POST",
      headers: {
        apikey: publishableKey,
        Authorization: "Bearer " + token,
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify({ p_profile: body, p_mode: mode }),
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
      typeof errorBody.message === "string"
    ) {
      const message =
        profileUpdateMessages[errorBody.message] ?? profileMessages[errorBody.message];
      if (
        Object.hasOwn(profileUpdateMessages, errorBody.message) ||
        Object.hasOwn(profileMessages, errorBody.message)
      )
        throw new Error(message);
    }
    throw new Error("PLP Supabase member profile update failed (HTTP " + response.status + ")");
  }
  return updateResultSchema.parse(await response.json());
}

export async function readMyPendingProfileUpdateFromSupabaseDev(
  env: SupabaseMemberProfileUpdateEnv,
  getClerkSessionToken: () => Promise<string | null>,
  fetcher: typeof fetch = fetch,
): Promise<z.infer<typeof pendingUpdateSchema> | null> {
  if (!isSupabaseDevProfileUpdatesEnabled(env)) {
    throw new Error("PLP Supabase member profile updates require the staging feature flag");
  }
  const { publishableKey } = validatedStagingConfig(env);
  const token = await getClerkSessionToken();
  if (!token || typeof token !== "string") throw new Error("Missing authenticated Clerk session");
  const response = await fetcher(
    SUPABASE_DEV_ORIGIN + "/rest/v1/rpc/plp_member_pending_profile_update_v1",
    {
      method: "POST",
      headers: {
        apikey: publishableKey,
        Authorization: "Bearer " + token,
        accept: "application/json",
        "content-type": "application/json",
      },
      body: "{}",
      cache: "no-store",
    },
  );
  if (!response.ok)
    throw new Error(
      "PLP Supabase pending profile update read failed (HTTP " + response.status + ")",
    );
  const value: unknown = await response.json();
  return value === null ? null : pendingUpdateSchema.parse(value);
}

export function subscribeToSupabaseDevProfileUpdate(
  env: SupabaseMemberProfileUpdateEnv,
  profileId: string,
  getClerkSessionToken: () => Promise<string | null>,
  onChange: () => void,
): (() => void) | undefined {
  if (!isSupabaseDevProfileUpdatesEnabled(env) || !profileId) return;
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
        .channel("plp-profile-update-" + profileId)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "plp_profile_update_self_v1",
            filter: "profile_id=eq." + profileId,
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
