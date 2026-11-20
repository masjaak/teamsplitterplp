import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: mocks.createClient }));

import {
  isSupabaseDevProfileUpdatesEnabled,
  readMyPendingProfileUpdateFromSupabaseDev,
  subscribeToSupabaseDevProfileUpdate,
  updateMemberProfileInSupabaseDev,
} from "./plp-supabase-member-profile-update";

const env = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_PLP_SUPABASE_MEMBER_SELF: "true",
  VITE_PLP_SUPABASE_PROFILE_UPDATES: "true",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_localfixture",
};

const onboarding = {
  displayName: "Profile Member",
  plpUsername: "profile-member",
  discordUsername: "profile-member",
  whatsappName: "081234567891",
  ingameNickname: "Profile Member",
  mobileLegendId: "12345679",
  mlbbServer: "1234",
  mlbbId: "12345679",
  mlbbServerId: "1234",
  mainRole: "Mid",
  secondaryRole: "Roam",
  currentRank: "Legend",
  currentRankStars: undefined,
  usualPlayTime: "Malam",
  province: "Banten",
  cityOrRegency: "Tangerang",
  district: "Serpong",
  alreadyJoinedCommunityGroup: "yes" as const,
  referralName: "",
  reasonToJoin: "Saya ingin ikut mabar rutin bersama komunitas PLP.",
  cultureConsent: true,
  notificationConsent: true,
  registrationMode: "solo" as const,
  allowNotifications: false,
};

afterEach(() => mocks.createClient.mockReset());

describe("Supabase DEV member profile update adapter", () => {
  it("requires both the owner read and explicit profile-update flags in staging", () => {
    expect(isSupabaseDevProfileUpdatesEnabled(env)).toBe(true);
    expect(
      isSupabaseDevProfileUpdatesEnabled({ ...env, VITE_PLP_RUNTIME_ENVIRONMENT: "production" }),
    ).toBe(false);
    expect(
      isSupabaseDevProfileUpdatesEnabled({ ...env, VITE_PLP_SUPABASE_MEMBER_SELF: undefined }),
    ).toBe(false);
    expect(
      isSupabaseDevProfileUpdatesEnabled({ ...env, VITE_PLP_SUPABASE_PROFILE_UPDATES: undefined }),
    ).toBe(false);
  });

  it("submits onboarding updates with only the Clerk session token and mode", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        id: "profiles:own",
        profileId: "profiles:own",
        memberStatus: "pending_review",
      }),
    }));
    await expect(
      updateMemberProfileInSupabaseDev(
        env,
        onboarding,
        "onboarding",
        async () => "clerk-jwt",
        fetcher as unknown as typeof fetch,
      ),
    ).resolves.toMatchObject({ profileId: "profiles:own", memberStatus: "pending_review" });
    const [url, init] = fetcher.mock.calls[0];
    expect(String(url)).toContain("/rest/v1/rpc/plp_update_member_profile_v1");
    expect((init as RequestInit).headers).toMatchObject({ Authorization: "Bearer clerk-jwt" });
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({
      p_profile: JSON.parse(JSON.stringify(onboarding)),
      p_mode: "onboarding",
    });
    expect(String((init as RequestInit).body)).not.toContain("clerkUserId");
    expect((init as RequestInit).cache).toBe("no-store");
  });

  it("submits verified edits without onboarding-only consent fields", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        id: "profiles:own",
        profileId: "profiles:own",
        memberStatus: "verified_member",
        profileUpdateStatus: "pending",
        profileUpdateRequestId: "profileUpdateRequests:own",
      }),
    }));
    const patch = { displayName: "New Name", reasonToJoin: "Updated reason." };
    const result = await updateMemberProfileInSupabaseDev(
      env,
      patch,
      "edit",
      async () => "jwt",
      fetcher as unknown as typeof fetch,
    );
    expect(result.profileUpdateStatus).toBe("pending");
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
      p_profile: patch,
      p_mode: "edit",
    });
  });

  it("rejects disabled, unauthenticated and spoofed identity requests before fetch", async () => {
    const fetcher = vi.fn() as unknown as typeof fetch;
    await expect(
      updateMemberProfileInSupabaseDev(
        { ...env, VITE_PLP_SUPABASE_PROFILE_UPDATES: "false" },
        onboarding,
        "onboarding",
        async () => "jwt",
        fetcher,
      ),
    ).rejects.toThrow(/staging feature flag/);
    await expect(
      updateMemberProfileInSupabaseDev(env, onboarding, "onboarding", async () => null, fetcher),
    ).rejects.toThrow(/Clerk session/);
    await expect(
      updateMemberProfileInSupabaseDev(
        env,
        { ...onboarding, clerkUserId: "user_spoofed" } as never,
        "onboarding",
        async () => "jwt",
        fetcher,
      ),
    ).rejects.toThrow();
    expect(vi.mocked(fetcher)).not.toHaveBeenCalled();
  });

  it("reads pending state through an identity-free owner RPC", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => ({
        status: "pending",
        changedFields: ["displayName"],
        submittedAt: 1_790_000_000_000,
      }),
    }));
    const result = await readMyPendingProfileUpdateFromSupabaseDev(
      env,
      async () => "jwt",
      fetcher as unknown as typeof fetch,
    );
    expect(result?.status).toBe("pending");
    expect(String(fetcher.mock.calls[0][0])).toContain(
      "/rest/v1/rpc/plp_member_pending_profile_update_v1",
    );
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({});
  });

  it("subscribes to the profile-only realtime signal and cleans up", async () => {
    const removeChannel = vi.fn();
    const subscribe = vi.fn((_callback?: (status: string) => void) => undefined);
    const on = vi.fn((_event: string, _filter: Record<string, unknown>, _callback: () => void) => ({
      subscribe,
    }));
    const channel = vi.fn((_name: string) => ({ on }));
    mocks.createClient.mockReturnValue({ channel, removeChannel });
    const onChange = vi.fn();
    const cleanup = subscribeToSupabaseDevProfileUpdate(
      env,
      "profiles:own",
      async () => "clerk-jwt",
      onChange,
    );
    await vi.dynamicImportSettled();
    expect(mocks.createClient).toHaveBeenCalledWith(
      env.VITE_SUPABASE_URL,
      env.VITE_SUPABASE_PUBLISHABLE_KEY,
      expect.objectContaining({ accessToken: expect.any(Function) }),
    );
    expect(on).toHaveBeenCalledWith(
      "postgres_changes",
      expect.objectContaining({
        schema: "public",
        table: "plp_profile_update_self_v1",
        filter: "profile_id=eq.profiles:own",
      }),
      expect.any(Function),
    );
    const callback = on.mock.calls[0][2];
    callback();
    expect(onChange).toHaveBeenCalledOnce();
    cleanup?.();
    expect(removeChannel).toHaveBeenCalledOnce();
  });
});
