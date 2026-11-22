import { describe, expect, it, vi } from "vitest";
import {
  isSupabaseDevPublicReviewWritesEnabled,
  submitPublicReviewInSupabaseDev,
} from "./plp-supabase-public-review-writes";

const env = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_PLP_SUPABASE_MEMBER_SELF: "true",
  VITE_PLP_SUPABASE_PUBLIC_REVIEWS: "true",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_review_test",
};

const review = {
  displayName: "Member One",
  publicTag: "@member.one",
  avatarUrl: "https://images.example/avatar.png",
  roleLabel: "MEMBER PLP",
  reviewText: "Komunitas mabar yang seru dan rapi.",
  consentPublic: true,
};

describe("Supabase DEV public review submission", () => {
  it("requires an explicit staging-only review flag", () => {
    expect(isSupabaseDevPublicReviewWritesEnabled(env)).toBe(true);
    expect(
      isSupabaseDevPublicReviewWritesEnabled({
        ...env,
        VITE_PLP_RUNTIME_ENVIRONMENT: "production",
      }),
    ).toBe(false);
    expect(
      isSupabaseDevPublicReviewWritesEnabled({
        ...env,
        VITE_PLP_SUPABASE_PUBLIC_REVIEWS: undefined,
      }),
    ).toBe(false);
  });

  it("sends only review fields and lets the database derive the owner from Clerk JWT", async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        id: "publicReviews:supabase:fixture",
        reviewId: "publicReviews:supabase:fixture",
        status: "pending",
        adminStatus: "pending",
      }),
    })) as unknown as typeof fetch;
    const getToken = vi.fn(async () => "verified-clerk-session-jwt");

    await expect(
      submitPublicReviewInSupabaseDev(env, review, getToken, fetcher),
    ).resolves.toMatchObject({ ok: true, adminStatus: "pending" });
    expect(getToken).toHaveBeenCalledOnce();
    const [url, init] = vi.mocked(fetcher).mock.calls[0];
    expect(String(url)).toBe(
      "https://rlbyswuwtbhssbicgeao.supabase.co/rest/v1/rpc/plp_submit_public_review_v1",
    );
    expect(init?.headers).toMatchObject({
      apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY,
      Authorization: "Bearer verified-clerk-session-jwt",
    });
    expect(JSON.parse(String(init?.body))).toEqual({ p_review: review });
    expect(String(init?.body)).not.toContain("clerkUserId");
  });

  it("rejects missing session tokens, invalid lengths and private RPC fields", async () => {
    const fetcher = vi.fn() as unknown as typeof fetch;
    await expect(
      submitPublicReviewInSupabaseDev(env, review, async () => null, fetcher),
    ).rejects.toThrow(/authenticated Clerk session/);
    await expect(
      submitPublicReviewInSupabaseDev(
        env,
        { ...review, reviewText: "short" },
        async () => "jwt",
        fetcher,
      ),
    ).rejects.toThrow(/invalid/i);
    expect(vi.mocked(fetcher)).not.toHaveBeenCalled();

    const leaked = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ...review, clerkUserId: "must-not-leak" }),
    })) as unknown as typeof fetch;
    await expect(
      submitPublicReviewInSupabaseDev(env, review, async () => "jwt", leaked),
    ).rejects.toThrow();
  });
});
