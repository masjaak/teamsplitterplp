import { z } from "zod";
import {
  isSupabaseDevMemberSelfEnabled,
  profileMessages,
  validatedStagingConfig,
  type SupabaseMemberAuthEnv,
} from "./plp-supabase-member-self";

const SUPABASE_DEV_ORIGIN = "https://rlbyswuwtbhssbicgeao.supabase.co";

const signedUserSeenInputSchema = z
  .object({
    displayName: z.string().max(16_384).optional(),
    username: z.string().max(16_384).optional(),
    email: z.string().max(16_384).optional(),
    imageUrl: z.string().max(16_384).optional(),
    path: z.string().max(16_384).optional(),
  })
  .strict();
const signedUserSeenResultSchema = z
  .object({ id: z.string().min(1), created: z.boolean() })
  .strict();
const signedUserSeenMessages: Record<string, string> = {
  signed_user_seen_not_ready: "Pencatatan login belum tersedia. Coba lagi nanti.",
  signed_user_field_not_allowed: "Data akun tidak valid.",
  signed_user_field_invalid: "Data akun tidak valid.",
  signed_user_payload_invalid: "Data akun tidak valid.",
};

export function isSupabaseDevSignedUserSeenEnabled(env: SupabaseMemberAuthEnv): boolean {
  return isSupabaseDevMemberSelfEnabled(env) && env.VITE_PLP_SUPABASE_SIGNED_USER_SEEN === "true";
}

export async function upsertSignedUserSeenInSupabaseDev(
  env: SupabaseMemberAuthEnv,
  input: {
    displayName?: string;
    username?: string;
    email?: string;
    imageUrl?: string;
    path?: string;
  },
  getClerkSessionToken: () => Promise<string | null>,
  fetcher: typeof fetch = fetch,
): Promise<z.infer<typeof signedUserSeenResultSchema>> {
  if (!isSupabaseDevSignedUserSeenEnabled(env)) {
    throw new Error("PLP Supabase signed-user tracking requires the staging feature flag");
  }
  const { publishableKey } = validatedStagingConfig(env);
  const user = signedUserSeenInputSchema.parse(input);
  const token = await getClerkSessionToken();
  if (!token || typeof token !== "string") {
    throw new Error("Missing authenticated Clerk session");
  }
  const response = await fetcher(
    SUPABASE_DEV_ORIGIN + "/rest/v1/rpc/plp_upsert_signed_user_seen_v1",
    {
      method: "POST",
      headers: {
        apikey: publishableKey,
        Authorization: "Bearer " + token,
        accept: "application/json",
        "content-type": "application/json",
      },
      body: JSON.stringify({ p_user: user }),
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
        signedUserSeenMessages[errorBody.message] ?? profileMessages[errorBody.message];
      if (
        Object.hasOwn(signedUserSeenMessages, errorBody.message) ||
        Object.hasOwn(profileMessages, errorBody.message)
      )
        throw new Error(message);
    }
    throw new Error("PLP Supabase signed-user tracking failed (HTTP " + response.status + ")");
  }
  return signedUserSeenResultSchema.parse(await response.json());
}
