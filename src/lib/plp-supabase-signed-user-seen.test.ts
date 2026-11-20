import { describe, expect, it, vi } from "vitest";
import {
  isSupabaseDevSignedUserSeenEnabled,
  upsertSignedUserSeenInSupabaseDev,
} from "./plp-supabase-signed-user-seen";

const env = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_SUPABASE_MEMBER_SELF: "true",
  VITE_PLP_SUPABASE_SIGNED_USER_SEEN: "true",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_localfixture",
};

describe("Supabase DEV signed-user seen adapter", () => {
  it("requires the member-self foundation and explicit staging flag", () => {
    expect(isSupabaseDevSignedUserSeenEnabled(env)).toBe(true);
    expect(
      isSupabaseDevSignedUserSeenEnabled({ ...env, VITE_PLP_RUNTIME_ENVIRONMENT: "production" }),
    ).toBe(false);
    expect(
      isSupabaseDevSignedUserSeenEnabled({ ...env, VITE_PLP_SUPABASE_MEMBER_SELF: undefined }),
    ).toBe(false);
    expect(
      isSupabaseDevSignedUserSeenEnabled({ ...env, VITE_PLP_SUPABASE_SIGNED_USER_SEEN: undefined }),
    ).toBe(false);
  });

  it("sends user attributes and route context with the Clerk session, never an owner ID", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => ({ id: "signedUsers:own", created: true }),
    }));
    const input = {
      displayName: "Test Member",
      username: "test-member",
      email: "test@example.test",
      imageUrl: "https://images.example.test/member.png",
      path: "/home",
    };
    await expect(
      upsertSignedUserSeenInSupabaseDev(
        env,
        input,
        async () => "clerk-session",
        fetcher as unknown as typeof fetch,
      ),
    ).resolves.toEqual({ id: "signedUsers:own", created: true });
    const [url, init] = fetcher.mock.calls[0];
    expect(String(url)).toContain("/rest/v1/rpc/plp_upsert_signed_user_seen_v1");
    expect((init as RequestInit).headers).toMatchObject({ Authorization: "Bearer clerk-session" });
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({ p_user: input });
    expect(String((init as RequestInit).body)).not.toContain("clerkUserId");
    expect((init as RequestInit).cache).toBe("no-store");
  });

  it("fails closed for disabled, unauthenticated, or client-identified requests", async () => {
    const fetcher = vi.fn() as unknown as typeof fetch;
    await expect(
      upsertSignedUserSeenInSupabaseDev(
        { ...env, VITE_PLP_SUPABASE_SIGNED_USER_SEEN: "false" },
        { displayName: "Test" },
        async () => "jwt",
        fetcher,
      ),
    ).rejects.toThrow(/staging feature flag/);
    await expect(
      upsertSignedUserSeenInSupabaseDev(env, { displayName: "Test" }, async () => null, fetcher),
    ).rejects.toThrow(/Clerk session/);
    await expect(
      upsertSignedUserSeenInSupabaseDev(
        env,
        { clerkUserId: "spoofed" } as never,
        async () => "jwt",
        fetcher,
      ),
    ).rejects.toThrow();
    expect(vi.mocked(fetcher)).not.toHaveBeenCalled();
  });
});
