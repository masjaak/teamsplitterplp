import { describe, expect, it, vi } from "vitest";
import {
  listSupabaseDevPublicReviews,
  isSupabaseDevPublicReviewsReadEnabled,
} from "./plp-supabase-public-reviews";

const env = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_testfixture",
};
const approved = {
  display_name: "Synthetic Reviewer",
  username: "@tester",
  avatar_url: "https://example.test/avatar.png",
  role_label: "Member PLP",
  review_text: "Komunitas seru.",
  created_at_ms: 1761000000000,
};

describe("PLP DEV public testimonial read contract", () => {
  it("only enables Supabase for explicitly opted-in staging", async () => {
    expect(isSupabaseDevPublicReviewsReadEnabled(env)).toBe(true);
    expect(isSupabaseDevPublicReviewsReadEnabled({ ...env, VITE_PLP_RUNTIME_ENVIRONMENT: "production" })).toBe(false);
    expect(isSupabaseDevPublicReviewsReadEnabled({ ...env, VITE_PLP_BACKEND_SOURCE: "convex" })).toBe(false);
    const fetcher = vi.fn();
    await expect(listSupabaseDevPublicReviews(
      { ...env, VITE_PLP_RUNTIME_ENVIRONMENT: "production" },
      fetcher as unknown as typeof fetch,
    )).rejects.toThrow("staging opt-in");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("reads six public fields and maps them to the original landing type", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL,_init?: RequestInit) =>
      ({ok:true,status:200,json:async()=>[approved]}));
    const reviews = await listSupabaseDevPublicReviews(env,fetcher as unknown as typeof fetch);
    expect(reviews).toEqual([{
      displayName:approved.display_name,
      username:approved.username,
      avatarUrl:approved.avatar_url,
      roleLabel:approved.role_label,
      reviewText:approved.review_text,
      createdAt:approved.created_at_ms,
    }]);
    const [url,request]=fetcher.mock.calls[0];
    expect(String(url)).toContain("plp_public_reviews_v1");
    expect(String(url)).not.toContain("clerk_user_id");
    expect(request?.headers).toEqual({apikey:env.VITE_SUPABASE_PUBLISHABLE_KEY,accept:"application/json"});
    expect(JSON.stringify(request)).not.toContain("service_role");
  });

  it("rejects unexpected private fields from server response", async () => {
    const fetcher = vi.fn(async()=>({
      ok:true,status:200,json:async()=>[{...approved,clerk_user_id:"user_private"}]
    }));
    await expect(listSupabaseDevPublicReviews(env,fetcher as unknown as typeof fetch))
      .rejects.toThrow();
  });

  it("filters suspicious content rather than showing unsafe reviews", async () => {
    const fetcher = vi.fn(async()=>({
      ok:true,status:200,
      json:async()=>[approved,{...approved,review_text:"<script>alert(1)</script>"}],
    }));
    expect(await listSupabaseDevPublicReviews(env,fetcher as unknown as typeof fetch))
      .toHaveLength(1);
  });

  it("fails closed on network, authorization, or project mismatch", async () => {
    const fetcher = vi.fn(async()=>({ok:false,status:403,json:async()=>({internal:"sensitive"})}));
    await expect(listSupabaseDevPublicReviews(env,fetcher as unknown as typeof fetch))
      .rejects.toThrow("HTTP 403");
    await expect(listSupabaseDevPublicReviews({
      ...env,VITE_SUPABASE_URL:"https://suvtgnqkjbafvaqcnpes.supabase.co",
    },fetcher as unknown as typeof fetch)).rejects.toThrow("target Supabase DEV");
  });
});
