import { afterEach, describe, expect, it, vi } from "vitest";

const realtime = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: realtime.createClient }));

import {
  getSupabaseDevPendingPublicReviewCount,
  listSupabaseDevPublicReviewsAdmin,
  setSupabaseDevPublicReviewRoleLabel,
  setSupabaseDevPublicReviewStatus,
  setSupabaseDevPublicReviewVisibility,
  setSupabaseDevReviewerModerationStatus,
  subscribeToSupabaseDevPublicReviewsSignal,
} from "./plp-supabase-public-review-admin";

const env = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_PLP_SUPABASE_MEMBER_SELF: "true",
  VITE_PLP_SUPABASE_PUBLIC_REVIEWS: "true",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_review_test",
};

describe("Supabase DEV public review admin adapter", () => {
  afterEach(() => realtime.createClient.mockReset());

  it("validates list, count, and moderation payloads through the session-checked admin edge", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const request = JSON.parse(String(init?.body)) as { operation: string };
      const result =
        request.operation === "listPublicReviews"
          ? [
              {
                _id: "review-1",
                id: "review-1",
                reviewId: "review-1",
                displayName: "Member",
                username: null,
                publicTag: null,
                avatarUrl: null,
                roleLabel: "MEMBER PLP",
                reviewText: "Komunitas mabar yang seru.",
                consentPublic: true,
                status: "pending",
                adminStatus: "pending",
                isVisible: false,
                active: false,
                securityFlagged: false,
                securityReason: null,
                rejectedReason: null,
                blockedReason: null,
                createdAt: 1,
                updatedAt: 2,
                moderatedAt: null,
                approvedAt: null,
                rejectedAt: null,
                blockedAt: null,
              },
            ]
          : request.operation === "pendingPublicReviewCount"
            ? 1
            : request.operation === "setPublicReviewVisibility"
              ? { ok: true, id: "review-1", reviewId: "review-1", isVisible: true }
              : request.operation === "setPublicReviewRoleLabel"
                ? { ok: true, id: "review-1", reviewId: "review-1", roleLabel: "MEMBER PLP" }
                : request.operation === "setPublicReviewerModerationStatus"
                  ? {
                      ok: true,
                      id: "review-1",
                      reviewId: "review-1",
                      sourceReviewId: "review-1",
                      adminStatus: "blocked",
                      moderationStatus: "blocked",
                      blockedUser: true,
                      affectedReviewIds: ["review-1"],
                    }
                  : { ok: true, id: "review-1", reviewId: "review-1", adminStatus: "approved" };
      return { ok: true, status: 200, json: async () => ({ result }) };
    }) as unknown as typeof fetch;

    await expect(
      listSupabaseDevPublicReviewsAdmin(env, "a".repeat(64), fetcher),
    ).resolves.toMatchObject([{ reviewId: "review-1", adminStatus: "pending" }]);
    await expect(
      getSupabaseDevPendingPublicReviewCount(env, "a".repeat(64), fetcher),
    ).resolves.toBe(1);
    await expect(
      setSupabaseDevPublicReviewStatus(env, "a".repeat(64), "review-1", "approved", fetcher),
    ).resolves.toMatchObject({ reviewId: "review-1", adminStatus: "approved" });
    await expect(
      setSupabaseDevPublicReviewVisibility(env, "a".repeat(64), "review-1", true, fetcher),
    ).resolves.toMatchObject({ isVisible: true });
    await expect(
      setSupabaseDevPublicReviewRoleLabel(env, "a".repeat(64), "review-1", "MEMBER PLP", fetcher),
    ).resolves.toMatchObject({ roleLabel: "MEMBER PLP" });
    await expect(
      setSupabaseDevReviewerModerationStatus(env, "a".repeat(64), "review-1", "blocked", fetcher),
    ).resolves.toMatchObject({ adminStatus: "blocked", affectedReviewIds: ["review-1"] });
    expect(fetcher).toHaveBeenCalledTimes(6);
    expect(JSON.stringify(vi.mocked(fetcher).mock.calls)).not.toContain("service_role");
  });

  it("refuses non-staging access and cleans up the public invalidation subscription", async () => {
    const fetcher = vi.fn() as unknown as typeof fetch;
    await expect(
      listSupabaseDevPublicReviewsAdmin(
        { ...env, VITE_PLP_RUNTIME_ENVIRONMENT: "production" },
        "a".repeat(64),
        fetcher,
      ),
    ).rejects.toThrow(/staging/i);
    expect(fetcher).not.toHaveBeenCalled();

    const channel = { on: vi.fn(), subscribe: vi.fn() };
    channel.on.mockReturnValue(channel);
    channel.subscribe.mockReturnValue(channel);
    const removeChannel = vi.fn(async () => "ok");
    realtime.createClient.mockReturnValue({ channel: vi.fn(() => channel), removeChannel });
    const onChange = vi.fn();
    const dispose = subscribeToSupabaseDevPublicReviewsSignal(env, onChange);
    await vi.waitFor(() => expect(realtime.createClient).toHaveBeenCalledOnce());
    expect(channel.on).toHaveBeenCalledWith(
      "postgres_changes",
      expect.objectContaining({ table: "plp_public_reviews_signal_v1" }),
      onChange,
    );
    dispose?.();
    expect(removeChannel).toHaveBeenCalledWith(channel);
  });
});
