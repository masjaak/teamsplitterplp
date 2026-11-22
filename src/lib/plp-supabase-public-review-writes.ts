import { z } from "zod";
import { PUBLIC_REVIEW_ROLE_LABELS } from "@/lib/publicReviewRoles";
import {
  DEV_SUPABASE_HOST,
  isSupabaseDevPublicReviewsEnabled,
  validatedDevConfig,
  type SupabaseDevRoomsEnv,
} from "@/lib/plp-supabase-dev-config";

const reviewInputSchema = z
  .object({
    displayName: z.string().trim().min(1).max(40),
    publicTag: z.string().max(24).optional(),
    avatarUrl: z.string().url().max(300).optional(),
    roleLabel: z.enum(PUBLIC_REVIEW_ROLE_LABELS),
    reviewText: z.string().min(12).max(240),
    consentPublic: z.literal(true),
  })
  .strict();
const resultSchema = z
  .object({
    ok: z.literal(true),
    id: z.string().min(1),
    reviewId: z.string().min(1),
    status: z.enum(["pending", "security_flagged"]),
    adminStatus: z.enum(["pending", "security_flagged"]),
  })
  .strict();
const reviewMessages: Record<string, string> = {
  public_review_invalid: "Data review tidak valid.",
  public_review_identity_required: "User tidak valid.",
  public_review_display_name_required: "Display name wajib diisi.",
  public_review_role_invalid: "Role label tidak valid.",
  public_review_text_too_short: "Review minimal 12 karakter.",
  public_review_consent_required: "Consent publik wajib dicentang.",
  public_review_user_blocked: "User diblokir dari review publik.",
  public_review_tag_invalid: "Username publik tidak valid.",
  public_review_security_flagged: "Review perlu pemeriksaan keamanan.",
};

export type SupabasePublicReviewInput = {
  displayName: string;
  publicTag?: string;
  avatarUrl?: string;
  roleLabel: string;
  reviewText: string;
  consentPublic: boolean;
};
export type SupabasePublicReviewSubmitResult = z.infer<typeof resultSchema>;

export function isSupabaseDevPublicReviewWritesEnabled(env: SupabaseDevRoomsEnv) {
  return isSupabaseDevPublicReviewsEnabled(env);
}

export async function submitPublicReviewInSupabaseDev(
  env: SupabaseDevRoomsEnv,
  review: SupabasePublicReviewInput,
  getClerkSessionToken: () => Promise<string | null>,
  fetcher: typeof fetch = fetch,
): Promise<SupabasePublicReviewSubmitResult> {
  if (!isSupabaseDevPublicReviewsEnabled(env)) {
    throw new Error("PLP Supabase DEV public reviews require explicit staging opt-in");
  }
  const parsedInput = reviewInputSchema.safeParse(review);
  if (!parsedInput.success) throw new Error("Invalid public review input.");
  const input = parsedInput.data;
  const { publishableKey } = validatedDevConfig(env);
  const token = await getClerkSessionToken();
  if (!token) throw new Error("Missing authenticated Clerk session");
  const response = await fetcher(`${DEV_SUPABASE_HOST}/rest/v1/rpc/plp_submit_public_review_v1`, {
    method: "POST",
    headers: {
      apikey: publishableKey,
      Authorization: `Bearer ${token}`,
      accept: "application/json",
      "content-type": "application/json",
    },
    body: JSON.stringify({ p_review: input }),
    cache: "no-store",
  });
  if (!response.ok) {
    const error: unknown = await response.json().catch(() => null);
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P0001" &&
      "message" in error &&
      typeof error.message === "string" &&
      Object.hasOwn(reviewMessages, error.message)
    ) {
      throw new Error(reviewMessages[error.message]);
    }
    throw new Error(`PLP Supabase public review submit failed (HTTP ${response.status})`);
  }
  return resultSchema.parse(await response.json());
}
