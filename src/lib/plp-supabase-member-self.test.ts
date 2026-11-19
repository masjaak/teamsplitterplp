import { describe, expect, it, vi } from "vitest";
import { readMyProfileFromSupabaseDev } from "./plp-supabase-member-self";

const env = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_self",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_localfixture",
};

const ownRow = {
  convex_id: "synthetic_convex_profile",
  clerk_user_id: "user_synthetic_example",
  display_name: "Testing",
  plp_username: null,
  ingame_nickname: "Tester",
  main_role: "Roamer",
  current_rank: "Mythic",
  participation_status: "active",
  created_at_ms: 1770000000000,
  updated_at_ms: 1770000010000,
};

describe("Clerk session Supabase DEV owner-only profile adapter", () => {
  it("does not allow production or unscoped project configurations", async () => {
    const tokenGetter = vi.fn(async () => "mocked.jwt.token");
    const fetcher = vi.fn(async () => ({ ok: true, status: 200, json: async () => [ownRow] }));
    await expect(readMyProfileFromSupabaseDev(
      { ...env, VITE_PLP_RUNTIME_ENVIRONMENT: "production" }, tokenGetter, fetcher as unknown as typeof fetch,
    )).rejects.toThrow(/restricted to staging/);
    await expect(readMyProfileFromSupabaseDev(
      { ...env, VITE_SUPABASE_URL: "https://suvtgnqkjbafvaqcnpes.supabase.co" }, tokenGetter, fetcher as unknown as typeof fetch,
    )).rejects.toThrow(/target DEV/);
    expect(fetcher).not.toHaveBeenCalled();
    expect(tokenGetter).not.toHaveBeenCalled();
  });

  it("refuses a missing auth token before networking", async () => {
    const fetcher = vi.fn();
    await expect(readMyProfileFromSupabaseDev(env, async () => null,
      fetcher as unknown as typeof fetch)).rejects.toThrow("Missing authenticated Clerk session");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("passes Clerk session bearer and publishable key, never service role", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
      ok: true, status: 200, json: async () => [ownRow],
    }));
    const result = await readMyProfileFromSupabaseDev(
      env, async () => "synthetic.jwt.token", fetcher as unknown as typeof fetch,
    );
    expect(result).toEqual({
      id: ownRow.convex_id,
      clerkUserId: ownRow.clerk_user_id,
      displayName: ownRow.display_name,
      plpUsername: ownRow.plp_username,
      ingameNickname: ownRow.ingame_nickname,
      mainRole: ownRow.main_role,
      currentRank: ownRow.current_rank,
      participationStatus: ownRow.participation_status,
      createdAt: ownRow.created_at_ms,
      updatedAt: ownRow.updated_at_ms,
    });
    const [url, init] = fetcher.mock.calls[0];
    expect(String(url)).toContain("plp_member_self_v1");
    expect(String(url)).not.toContain("user_synthetic_example"); // RLS, not query-param identity
    expect(init?.headers).toEqual({
      apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY,
      Authorization: "Bearer synthetic.jwt.token",
      accept: "application/json",
    });
    expect(init?.method).toEqual("GET");
    expect(JSON.stringify(init)).not.toContain("service_role");
  });

  it("handles zero owned rows as missing profile, not another user's data", async () => {
    const fetcher = vi.fn(async () => ({
      ok: true, status: 200, json: async () => [],
    }));
    await expect(readMyProfileFromSupabaseDev(
      env, async () => "jwt", fetcher as unknown as typeof fetch,
    )).resolves.toBeNull();
  });

  it("fails closed on 401, unexpected fields or >1 rows", async () => {
    const unauth = vi.fn(async () => ({
      ok: false, status: 401, json: async () => ({ leaked: "private" }),
    }));
    await expect(readMyProfileFromSupabaseDev(env, async () => "jwt",
      unauth as unknown as typeof fetch)).rejects.toThrow("HTTP 401");
    const overbroad = vi.fn(async () => ({
      ok: true, status: 200, json: async () => [ownRow, { ...ownRow, clerk_user_id: "other" }],
    }));
    await expect(readMyProfileFromSupabaseDev(env, async () => "jwt",
      overbroad as unknown as typeof fetch)).rejects.toThrow();
    const privateFields = vi.fn(async () => ({
      ok: true, status: 200, json: async () => [{ ...ownRow, whatsapp_number: "private" }],
    }));
    await expect(readMyProfileFromSupabaseDev(env, async () => "jwt",
      privateFields as unknown as typeof fetch)).rejects.toThrow();
  });
});
