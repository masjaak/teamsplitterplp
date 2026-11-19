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

const SUPABASE_DEV_ORIGIN = "https://rlbyswuwtbhssbicgeao.supabase.co";
const PROFILE_TABLE = "plp_member_self_v1";

export type SupabaseMemberAuthEnv = {
  VITE_PLP_RUNTIME_ENVIRONMENT?: string;
  VITE_PLP_BACKEND_SOURCE?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
};

const profileSchema = z.object({
  convex_id: z.string().min(1),
  clerk_user_id: z.string().min(1),
  display_name: z.string().nullable(),
  plp_username: z.string().nullable(),
  ingame_nickname: z.string(),
  main_role: z.string(),
  current_rank: z.string(),
  participation_status: z.string(),
  created_at_ms: z.number(),
  updated_at_ms: z.number(),
}).strict();

export type SupabaseSelfProfile = {
  id: string;
  clerkUserId: string;
  displayName: string | null;
  plpUsername: string | null;
  ingameNickname: string;
  mainRole: string;
  currentRank: string;
  participationStatus: string;
  createdAt: number;
  updatedAt: number;
};

function validatedStagingConfig(env: SupabaseMemberAuthEnv) {
  if (env.VITE_PLP_RUNTIME_ENVIRONMENT !== "staging" ||
      env.VITE_PLP_BACKEND_SOURCE !== "supabase_dev_self") {
    throw new Error("PLP Supabase member-profile auth is restricted to staging");
  }
  if (env.VITE_SUPABASE_URL?.replace(/\/$/, "") !== SUPABASE_DEV_ORIGIN) {
    throw new Error("PLP Supabase member-profile read must target DEV");
  }
  const publishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!publishableKey ||
      !/^(?:sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)$/.test(publishableKey)) {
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
    select: "convex_id,clerk_user_id,display_name,plp_username,ingame_nickname,main_role,current_rank,participation_status,created_at_ms,updated_at_ms",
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
    throw new Error("PLP Supabase member-profile authentication failed (HTTP " + response.status + ")");
  }

  const data = z.array(profileSchema).max(1).parse(await response.json());
  if (data.length === 0) return null;
  const row = data[0];
  return {
    id: row.convex_id,
    clerkUserId: row.clerk_user_id,
    displayName: row.display_name,
    plpUsername: row.plp_username,
    ingameNickname: row.ingame_nickname,
    mainRole: row.main_role,
    currentRank: row.current_rank,
    participationStatus: row.participation_status,
    createdAt: row.created_at_ms,
    updatedAt: row.updated_at_ms,
  };
}
