import { z } from "zod";
import type {
  PublicReviewAdminRow,
  ReviewStatusMutationTarget,
} from "@/features/admin/review-approval/types";
import {
  callSupabaseDevPortalAdmin,
  type SupabasePortalAdminOperation,
} from "./plp-supabase-admin";
import {
  isSupabaseDevPublicReviewsEnabled,
  validatedDevConfig,
  type SupabaseDevRoomsEnv,
} from "./plp-supabase-dev-config";

const statusSchema = z.enum(["pending", "approved", "rejected", "security_flagged", "blocked"]);
const adminRowSchema = z
  .object({
    _id: z.string().min(1),
    id: z.string().min(1),
    reviewId: z.string().min(1),
    displayName: z.string(),
    username: z.string().nullable(),
    publicTag: z.string().nullable(),
    avatarUrl: z.string().url().nullable(),
    roleLabel: z.string(),
    reviewText: z.string(),
    consentPublic: z.boolean(),
    status: statusSchema,
    adminStatus: statusSchema,
    isVisible: z.boolean(),
    active: z.boolean(),
    securityFlagged: z.boolean(),
    securityReason: z.string().nullable(),
    rejectedReason: z.string().nullable(),
    blockedReason: z.string().nullable(),
    createdAt: z.number(),
    updatedAt: z.number(),
    moderatedAt: z.number().nullable(),
    approvedAt: z.number().nullable(),
    rejectedAt: z.number().nullable(),
    blockedAt: z.number().nullable(),
  })
  .strict();
const rowsSchema = z.array(adminRowSchema).max(500);
const mutationSchema = z
  .object({
    ok: z.literal(true),
    id: z.string().optional(),
    reviewId: z.string().min(1),
    adminStatus: statusSchema.optional(),
    isVisible: z.boolean().optional(),
    roleLabel: z.string().optional(),
    sourceReviewId: z.string().optional(),
    moderationStatus: z.enum(["normal", "security_review", "blocked"]).optional(),
    blockedUser: z.boolean().optional(),
    affectedReviewIds: z.array(z.string()).optional(),
  })
  .strict();

export const SUPABASE_DEV_PUBLIC_REVIEWS_ADMIN_QUERY_KEY = [
  "plp",
  "supabase-dev",
  "public-reviews-admin",
] as const;
export const SUPABASE_DEV_PUBLIC_REVIEW_COUNT_QUERY_KEY = [
  "plp",
  "supabase-dev",
  "public-review-pending-count",
] as const;

function requireReviewAdmin(env: SupabaseDevRoomsEnv, adminToken: string) {
  if (!adminToken || !isSupabaseDevPublicReviewsEnabled(env)) {
    throw new Error("Supabase DEV public review admin requires an active staging session");
  }
}

function parseReviewRows(value: unknown): PublicReviewAdminRow[] {
  return rowsSchema.parse(value).map((row) => ({
    ...row,
    username: row.username ?? undefined,
    publicTag: row.publicTag ?? undefined,
    avatarUrl: row.avatarUrl ?? undefined,
    securityReason: row.securityReason ?? undefined,
    rejectedReason: row.rejectedReason ?? undefined,
    blockedReason: row.blockedReason ?? undefined,
    moderatedAt: row.moderatedAt ?? undefined,
    approvedAt: row.approvedAt ?? undefined,
    rejectedAt: row.rejectedAt ?? undefined,
    blockedAt: row.blockedAt ?? undefined,
  }));
}

async function callReviewAdmin<T>(
  env: SupabaseDevRoomsEnv,
  adminToken: string,
  operation: Extract<
    SupabasePortalAdminOperation,
    | "listPublicReviews"
    | "pendingPublicReviewCount"
    | "setPublicReviewStatus"
    | "setPublicReviewVisibility"
    | "setPublicReviewRoleLabel"
    | "setPublicReviewerModerationStatus"
  >,
  args: Record<string, unknown>,
  fetcher?: typeof fetch,
): Promise<T> {
  requireReviewAdmin(env, adminToken);
  return callSupabaseDevPortalAdmin<T>(env, operation, { adminToken, ...args }, fetcher);
}

export async function listSupabaseDevPublicReviewsAdmin(
  env: SupabaseDevRoomsEnv,
  adminToken: string,
  fetcher?: typeof fetch,
): Promise<PublicReviewAdminRow[]> {
  return parseReviewRows(await callReviewAdmin(env, adminToken, "listPublicReviews", {}, fetcher));
}

export async function getSupabaseDevPendingPublicReviewCount(
  env: SupabaseDevRoomsEnv,
  adminToken: string,
  fetcher?: typeof fetch,
): Promise<number> {
  return z
    .number()
    .int()
    .nonnegative()
    .parse(await callReviewAdmin(env, adminToken, "pendingPublicReviewCount", {}, fetcher));
}

export async function setSupabaseDevPublicReviewStatus(
  env: SupabaseDevRoomsEnv,
  adminToken: string,
  reviewId: string,
  status: ReviewStatusMutationTarget,
  fetcher?: typeof fetch,
) {
  return mutationSchema.parse(
    await callReviewAdmin(env, adminToken, "setPublicReviewStatus", { reviewId, status }, fetcher),
  );
}

export async function setSupabaseDevPublicReviewVisibility(
  env: SupabaseDevRoomsEnv,
  adminToken: string,
  reviewId: string,
  isVisible: boolean,
  fetcher?: typeof fetch,
) {
  return mutationSchema.parse(
    await callReviewAdmin(
      env,
      adminToken,
      "setPublicReviewVisibility",
      { reviewId, isVisible },
      fetcher,
    ),
  );
}

export async function setSupabaseDevPublicReviewRoleLabel(
  env: SupabaseDevRoomsEnv,
  adminToken: string,
  reviewId: string,
  roleLabel: string,
  fetcher?: typeof fetch,
) {
  return mutationSchema.parse(
    await callReviewAdmin(
      env,
      adminToken,
      "setPublicReviewRoleLabel",
      { reviewId, roleLabel },
      fetcher,
    ),
  );
}

export async function setSupabaseDevReviewerModerationStatus(
  env: SupabaseDevRoomsEnv,
  adminToken: string,
  reviewId: string,
  moderationStatus: "normal" | "security_review" | "blocked",
  fetcher?: typeof fetch,
) {
  return mutationSchema.parse(
    await callReviewAdmin(
      env,
      adminToken,
      "setPublicReviewerModerationStatus",
      { reviewId, moderationStatus },
      fetcher,
    ),
  );
}

export function subscribeToSupabaseDevPublicReviewsSignal(
  env: SupabaseDevRoomsEnv,
  onChange: () => void,
): (() => void) | undefined {
  if (!isSupabaseDevPublicReviewsEnabled(env)) return;
  const { publishableKey } = validatedDevConfig(env);
  let disposed = false;
  let removeChannel: (() => void) | undefined;
  void import("@supabase/supabase-js")
    .then(({ createClient }) => {
      if (disposed) return;
      const client = createClient("https://rlbyswuwtbhssbicgeao.supabase.co", publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
      const channel = client
        .channel("plp-public-reviews-admin-signal")
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "plp_public_reviews_signal_v1",
            filter: "singleton=eq.true",
          },
          onChange,
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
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
