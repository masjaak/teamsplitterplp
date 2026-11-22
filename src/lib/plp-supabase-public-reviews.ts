/**
 * Supabase DEV consent-filtered public testimonials (read-only).
 * This is an opt-in staging read path. No admin/reviewer metadata or
 * Clerk identities may be exposed to anonymous clients.
 */
import { z } from "zod";
import { detectSuspiciousUserText } from "@/lib/securityText";

type Env = {
  VITE_PLP_RUNTIME_ENVIRONMENT?: string;
  VITE_PLP_BACKEND_SOURCE?: string;
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
};

const DEV_ORIGIN = "https://rlbyswuwtbhssbicgeao.supabase.co";
const reviewSchema = z.object({
  display_name: z.string(),
  username: z.string().nullable(),
  avatar_url: z.string().url().nullable(),
  role_label: z.string(),
  review_text: z.string(),
  created_at_ms: z.number(),
}).strict();

export type PlpPublicReview = {
  displayName: string;
  username?: string;
  avatarUrl?: string;
  roleLabel: string;
  reviewText: string;
  createdAt?: number;
};

export const SUPABASE_DEV_PUBLIC_REVIEWS_QUERY_KEY = [
  "plp",
  "staging",
  "supabase-dev",
  "public-reviews",
] as const;

export function isSupabaseDevPublicReviewsReadEnabled(env: Env): boolean {
  return env.VITE_PLP_RUNTIME_ENVIRONMENT === "staging" &&
    (env.VITE_PLP_BACKEND_SOURCE === "supabase_dev_rooms" ||
     env.VITE_PLP_BACKEND_SOURCE === "supabase_dev_public_reads");
}

export async function listSupabaseDevPublicReviews(
  env: Env,
  fetcher: typeof fetch = fetch,
): Promise<PlpPublicReview[]> {
  if (!isSupabaseDevPublicReviewsReadEnabled(env)) {
    throw new Error("PLP public review Supabase DEV requires staging opt-in");
  }
  if (env.VITE_SUPABASE_URL?.replace(/\/$/, "") !== DEV_ORIGIN) {
    throw new Error("PLP public review endpoint must target Supabase DEV");
  }
  const publishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!publishableKey ||
      !/^(?:sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)$/.test(publishableKey)) {
    throw new Error("Missing Supabase DEV publishable key");
  }
  const query = new URLSearchParams({
    select: "display_name,username,avatar_url,role_label,review_text,created_at_ms",
    order: "approved_at_ms.desc,updated_at_ms.desc,created_at_ms.desc",
    limit: "200",
  });
  const response = await fetcher(
    DEV_ORIGIN + "/rest/v1/plp_public_reviews_v1?" + query.toString(),
    {
      method: "GET",
      headers: { apikey: publishableKey, accept: "application/json" },
      cache: "no-store",
    },
  );
  if (!response.ok) {
    throw new Error("Supabase DEV review request failed (HTTP " + response.status + ")");
  }
  const parsed = z.array(reviewSchema).max(200).parse(await response.json());
  return parsed
    .map(row => ({
      displayName: row.display_name,
      username: row.username ?? undefined,
      avatarUrl: row.avatar_url ?? undefined,
      roleLabel: row.role_label,
      reviewText: row.review_text,
      createdAt: row.created_at_ms,
    }))
    .filter(row =>
      Boolean(row.displayName.trim() && row.roleLabel.trim() && row.reviewText.trim()) &&
      ![row.displayName,row.username ?? "",row.roleLabel,row.reviewText]
        .some(text=>detectSuspiciousUserText(text).suspicious)
    );
}

export function subscribeToSupabaseDevPublicReviews(
  env: Env,
  onChange: () => void,
): (() => void) | undefined {
  if (!isSupabaseDevPublicReviewsReadEnabled(env)) return;
  const publishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (
    !publishableKey ||
    !/^(?:sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)$/.test(publishableKey)
  ) {
    throw new Error("Missing Supabase DEV publishable key");
  }
  let disposed = false;
  let removeChannel: (() => void) | undefined;
  void import("@supabase/supabase-js")
    .then(({ createClient }) => {
      if (disposed) return;
      const client = createClient(DEV_ORIGIN, publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const channel = client
        .channel("plp-public-reviews")
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "plp_public_reviews_signal_v1",
            filter: "singleton=eq.true",
          },
          () => {
            if (!disposed) onChange();
          },
        )
        .subscribe((status) => {
          if (
            !disposed &&
            ["SUBSCRIBED", "CHANNEL_ERROR", "TIMED_OUT"].includes(status)
          ) {
            onChange();
          }
        });
      removeChannel = () => void client.removeChannel(channel);
    })
    .catch(() => {
      if (!disposed) onChange();
    });
  return () => {
    disposed = true;
    removeChannel?.();
  };
}
