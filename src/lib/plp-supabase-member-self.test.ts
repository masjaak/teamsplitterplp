import { describe, expect, it, vi } from "vitest";
const memberLinkRealtime = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: memberLinkRealtime.createClient }));
import {
  isSupabaseDevProfileCreateEnabled,
  isSupabaseDevMemberSelfEnabled,
  isSupabaseDevMemberLinkEnabled,
  createMemberProfileInSupabaseDev,
  getMemberLinkStatusFromSupabaseDev,
  linkMemberRowInSupabaseDev,
  requestMemberClaimInSupabaseDev,
  subscribeToSupabaseDevMemberLink,
  readMyProfileFromSupabaseDev,
} from "./plp-supabase-member-self";

const env = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_PLP_SUPABASE_MEMBER_SELF: "true",
  VITE_PLP_SUPABASE_MEMBER_LINK: "true",
  VITE_PLP_SUPABASE_PROFILE_CREATE: "true",
  VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_localfixture",
};

const ownRow = {
  convex_id: "synthetic_convex_profile",
  clerk_user_id: "user_synthetic_example",
  display_name: "Testing",
  plp_username: null,
  discord_username: "tester#1234",
  ingame_nickname: "Tester",
  ingame_nickname_display: "Tester",
  whatsapp_name: "Tester WA",
  mobile_legend_id: "12345678",
  mlbb_server: "9999",
  mlbb_id: "12345678",
  mlbb_server_id: "9999",
  secondary_role: "Mid",
  current_rank_stars: 13,
  usual_play_time: "Malam",
  registration_mode: "new_member",
  main_role: "Roamer",
  current_rank: "Mythic",
  participation_status: "active",
  member_status: "verified_member",
  moderation_status: null,
  membership_deactivated_at_ms: null,
  membership_deleted_at_ms: null,
  needs_review_reason: null,
  rejected_reason: null,
  banned_reason: null,
  submitted_at_ms: 1770000005000,
  province: "DKI Jakarta",
  city_or_regency: "Jakarta Selatan",
  district: "Kebayoran Baru",
  already_joined_community_group: "yes",
  referral_name: null,
  reason_to_join: "Mabar bareng komunitas",
  culture_consent: true,
  allow_notifications: true,
  calendar_connected: false,
  notification_consent_at_ms: 1770000006000,
  created_at_ms: 1770000000000,
  updated_at_ms: 1770000010000,
};

const newProfile = {
  displayName: "Testing",
  plpUsername: "bapak-test",
  discordUsername: "bapak#1234",
  whatsappName: "081234567890",
  ingameNickname: "Tester",
  mobileLegendId: "12345678",
  mlbbId: "12345678",
  mlbbServer: "9999",
  mlbbServerId: "9999",
  mainRole: "Roamer",
  secondaryRole: "Mid",
  currentRank: "Mythic",
  currentRankStars: 5,
  usualPlayTime: "Malam",
  province: "DKI Jakarta",
  cityOrRegency: "Jakarta Selatan",
  district: "Kebayoran Baru",
  alreadyJoinedCommunityGroup: "yes" as const,
  referralName: "Teman",
  reasonToJoin: "Ingin mabar rutin dengan komunitas yang tertib.",
  cultureConsent: true,
  notificationConsent: true,
  registrationMode: "solo" as const,
  allowNotifications: true,
  maritalStatus: "married",
  eligibilityAttested: true,
  hasChildren: true,
  discoverySource: "friend",
  avatar: "https://images.clerk.dev/profile.png",
};

describe("Clerk session Supabase DEV owner-only profile adapter", () => {
  it("enables the member read only for an explicitly flagged staging build", () => {
    expect(isSupabaseDevMemberSelfEnabled(env)).toBe(true);
    expect(
      isSupabaseDevMemberSelfEnabled({ ...env, VITE_PLP_RUNTIME_ENVIRONMENT: "production" }),
    ).toBe(false);
    expect(isSupabaseDevMemberSelfEnabled({ ...env, VITE_PLP_SUPABASE_MEMBER_SELF: "false" })).toBe(
      false,
    );
    expect(
      isSupabaseDevMemberSelfEnabled({ ...env, VITE_PLP_SUPABASE_MEMBER_SELF: undefined }),
    ).toBe(false);
  });

  it("enables profile creation only with both explicit staging flags", () => {
    expect(isSupabaseDevProfileCreateEnabled(env)).toBe(true);
    expect(
      isSupabaseDevProfileCreateEnabled({ ...env, VITE_PLP_SUPABASE_MEMBER_SELF: undefined }),
    ).toBe(false);
    expect(
      isSupabaseDevProfileCreateEnabled({ ...env, VITE_PLP_SUPABASE_PROFILE_CREATE: undefined }),
    ).toBe(false);
    expect(
      isSupabaseDevProfileCreateEnabled({ ...env, VITE_PLP_RUNTIME_ENVIRONMENT: "production" }),
    ).toBe(false);
  });

  it("enables member linking only with the owner-read gate and a staging-only link flag", () => {
    expect(isSupabaseDevMemberLinkEnabled(env)).toBe(true);
    expect(
      isSupabaseDevMemberLinkEnabled({ ...env, VITE_PLP_RUNTIME_ENVIRONMENT: "production" }),
    ).toBe(false);
    expect(
      isSupabaseDevMemberLinkEnabled({ ...env, VITE_PLP_SUPABASE_MEMBER_SELF: undefined }),
    ).toBe(false);
    expect(
      isSupabaseDevMemberLinkEnabled({ ...env, VITE_PLP_SUPABASE_PROFILE_CREATE: undefined }),
    ).toBe(false);
    expect(
      isSupabaseDevMemberLinkEnabled({ ...env, VITE_PLP_SUPABASE_MEMBER_LINK: undefined }),
    ).toBe(false);
    expect(
      subscribeToSupabaseDevMemberLink(
        { ...env, VITE_PLP_SUPABASE_MEMBER_LINK: undefined },
        "user_1",
        async () => "jwt",
        vi.fn(),
      ),
    ).toBeUndefined();
  });

  it("reads link status from the verified session without sending caller identity", async () => {
    const safeRow = {
      _id: "memberDatabaseRows:synthetic",
      displayName: "Synthetic Member",
      plpUsername: null,
      mlbbNickname: "Player",
      mlbbId: "12345678",
      role: "Roam",
      rank: "Mythic",
      emailMasked: "s***@example.test",
      status: "unclaimed",
    };
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => ({
        state: "auto_link_available",
        autoLinkRow: safeRow,
        matchReason: "email",
        confidence: "strong",
      }),
    }));
    const result = await getMemberLinkStatusFromSupabaseDev(
      env,
      async () => "clerk-session-jwt",
      fetcher as unknown as typeof fetch,
    );
    expect(result).toMatchObject({ state: "auto_link_available", autoLinkRow: safeRow });
    const [url, init] = fetcher.mock.calls[0];
    expect(String(url)).toContain("/rpc/plp_member_link_status_v1");
    expect(JSON.parse(String(init?.body))).toEqual({});
    expect(String(init?.body)).not.toMatch(/clerkUserId|email|username|service_role/);
    expect(init?.headers).toMatchObject({
      apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY,
      Authorization: "Bearer clerk-session-jwt",
    });
  });

  it("links a row using only its source ID and submits claims without spoofable identity", async () => {
    const linkedFetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => ({
        linked: true,
        matchReason: "email",
        profileExists: false,
        prefill: { ingameNickname: "Player" },
      }),
    }));
    await expect(
      linkMemberRowInSupabaseDev(
        env,
        "memberDatabaseRows:one",
        async () => "jwt",
        linkedFetcher as unknown as typeof fetch,
      ),
    ).resolves.toMatchObject({ linked: true, profileExists: false });
    expect(JSON.parse(String(linkedFetcher.mock.calls[0][1]?.body))).toEqual({
      p_member_database_row_id: "memberDatabaseRows:one",
    });

    const claimFetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => ({ pending: true, claimId: "memberClaims:one" }),
    }));
    await expect(
      requestMemberClaimInSupabaseDev(
        env,
        {
          memberDatabaseRowId: "memberDatabaseRows:one",
          matchReason: "nickname",
          note: "same account",
          requesterName: "Member",
        },
        async () => "jwt",
        claimFetcher as unknown as typeof fetch,
      ),
    ).resolves.toEqual({ pending: true, claimId: "memberClaims:one" });
    const claimBody = String(claimFetcher.mock.calls[0][1]?.body);
    expect(JSON.parse(claimBody)).toEqual({
      p_member_database_row_id: "memberDatabaseRows:one",
      p_match_reason: "nickname",
      p_note: "same account",
      p_requester_name: "Member",
    });
    expect(claimBody).not.toMatch(/clerkUserId|requesterEmail|service_role/);
  });

  it("rejects missing sessions, spoofed member identities and unknown server errors", async () => {
    const fetcher = vi.fn();
    await expect(
      getMemberLinkStatusFromSupabaseDev(env, async () => null, fetcher as typeof fetch),
    ).rejects.toThrow("Missing authenticated Clerk session");
    await expect(
      requestMemberClaimInSupabaseDev(
        env,
        {
          memberDatabaseRowId: "memberDatabaseRows:one",
          matchReason: "nickname",
          clerkUserId: "user_spoofed",
        } as never,
        async () => "jwt",
        fetcher as typeof fetch,
      ),
    ).rejects.toThrow();
    const denied = vi.fn(async () => ({
      ok: false,
      status: 400,
      json: async () => ({ code: "P0001", message: "member_row_already_claimed" }),
    }));
    await expect(
      linkMemberRowInSupabaseDev(
        env,
        "memberDatabaseRows:one",
        async () => "jwt",
        denied as unknown as typeof fetch,
      ),
    ).rejects.toThrow("Data member ini sudah diklaim akun lain.");
    const unknown = vi.fn(async () => ({
      ok: false,
      status: 409,
      json: async () => ({ code: "23505", message: "private constraint detail" }),
    }));
    await expect(
      linkMemberRowInSupabaseDev(
        env,
        "memberDatabaseRows:one",
        async () => "jwt",
        unknown as unknown as typeof fetch,
      ),
    ).rejects.toThrow("HTTP 409");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("subscribes to the owner's minimal status signal and removes the channel", async () => {
    const channel = {
      on: vi.fn(),
      subscribe: vi.fn(),
    };
    channel.on.mockReturnValue(channel);
    channel.subscribe.mockImplementation((callback: (status: string) => void) => {
      callback("SUBSCRIBED");
      return channel;
    });
    const client = {
      channel: vi.fn(() => channel),
      removeChannel: vi.fn(async () => "ok"),
    };
    memberLinkRealtime.createClient.mockReset().mockReturnValue(client);
    const onChange = vi.fn();
    const cleanup = subscribeToSupabaseDevMemberLink(
      env,
      "user_synthetic",
      async () => "jwt",
      onChange,
    );
    await vi.waitFor(() => expect(memberLinkRealtime.createClient).toHaveBeenCalled());
    expect(channel.on).toHaveBeenCalledWith(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "plp_member_link_self_v1",
        filter: "clerk_user_id=eq.user_synthetic",
      },
      onChange,
    );
    expect(onChange).toHaveBeenCalledTimes(1);
    cleanup?.();
    expect(client.removeChannel).toHaveBeenCalledWith(channel);
  });

  it("submits a new profile through the owner-derived DEV RPC", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        memberStatus: "pending_review",
        profileId: "plp_profiles:synthetic",
      }),
    }));
    const result = await createMemberProfileInSupabaseDev(
      env,
      newProfile,
      async () => "clerk-session-jwt",
      fetcher as unknown as typeof fetch,
    );

    expect(result).toEqual({
      ok: true,
      memberStatus: "pending_review",
      profileId: "plp_profiles:synthetic",
    });
    const [url, init] = fetcher.mock.calls[0];
    expect(String(url)).toContain("/rest/v1/rpc/plp_create_member_profile_v1");
    expect(init?.headers).toEqual({
      apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY,
      Authorization: "Bearer clerk-session-jwt",
      accept: "application/json",
      "content-type": "application/json",
    });
    expect(JSON.parse(String(init?.body))).toEqual({ p_profile: newProfile });
    expect(String(init?.body)).not.toContain("clerkUserId");
    expect(String(init?.body)).not.toContain("service_role");
  });

  it("requires both staging profile flags and rejects owner IDs from the payload", async () => {
    const tokenGetter = vi.fn(async () => "jwt");
    const fetcher = vi.fn();
    await expect(
      createMemberProfileInSupabaseDev(
        { ...env, VITE_PLP_SUPABASE_PROFILE_CREATE: undefined },
        newProfile,
        tokenGetter,
        fetcher as unknown as typeof fetch,
      ),
    ).rejects.toThrow(/both staging feature flags/);
    await expect(
      createMemberProfileInSupabaseDev(
        env,
        { ...newProfile, clerkUserId: "user_spoof" } as typeof newProfile,
        tokenGetter,
        fetcher as unknown as typeof fetch,
      ),
    ).rejects.toThrow();
    expect(tokenGetter).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("fails closed on missing sessions and hides RPC response bodies", async () => {
    const fetcher = vi.fn();
    await expect(
      createMemberProfileInSupabaseDev(env, newProfile, async () => null, fetcher as typeof fetch),
    ).rejects.toThrow("Missing authenticated Clerk session");
    const denied = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
      ok: false,
      status: 403,
      json: async () => ({ message: "private database detail" }),
    }));
    await expect(
      createMemberProfileInSupabaseDev(
        env,
        newProfile,
        async () => "jwt",
        denied as unknown as typeof fetch,
      ),
    ).rejects.toThrow("HTTP 403");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("shows only explicit profile validation errors and hides database details", async () => {
    const validation = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
      ok: false,
      status: 400,
      json: async () => ({ code: "P0001", message: "notification_consent_required" }),
    }));
    await expect(
      createMemberProfileInSupabaseDev(
        env,
        newProfile,
        async () => "jwt",
        validation as unknown as typeof fetch,
      ),
    ).rejects.toThrow("Consent notifikasi wajib dicentang.");

    const unknown = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
      ok: false,
      status: 400,
      json: async () => ({ code: "P0001", message: "private profile SQL detail" }),
    }));
    await expect(
      createMemberProfileInSupabaseDev(
        env,
        newProfile,
        async () => "jwt",
        unknown as unknown as typeof fetch,
      ),
    ).rejects.toThrow("HTTP 400");

    const internal = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
      ok: false,
      status: 409,
      json: async () => ({ code: "23505", message: "private constraint data" }),
    }));
    await expect(
      createMemberProfileInSupabaseDev(
        env,
        newProfile,
        async () => "jwt",
        internal as unknown as typeof fetch,
      ),
    ).rejects.toThrow("HTTP 409");
    await expect(
      createMemberProfileInSupabaseDev(
        env,
        newProfile,
        async () => "jwt",
        internal as unknown as typeof fetch,
      ),
    ).rejects.not.toThrow("private constraint data");
  });

  it("does not allow production or unscoped project configurations", async () => {
    const tokenGetter = vi.fn(async () => "mocked.jwt.token");
    const fetcher = vi.fn(async () => ({ ok: true, status: 200, json: async () => [ownRow] }));
    await expect(
      readMyProfileFromSupabaseDev(
        { ...env, VITE_PLP_RUNTIME_ENVIRONMENT: "production" },
        tokenGetter,
        fetcher as unknown as typeof fetch,
      ),
    ).rejects.toThrow(/staging feature flag/);
    await expect(
      readMyProfileFromSupabaseDev(
        { ...env, VITE_SUPABASE_URL: "https://suvtgnqkjbafvaqcnpes.supabase.co" },
        tokenGetter,
        fetcher as unknown as typeof fetch,
      ),
    ).rejects.toThrow(/target DEV/);
    expect(fetcher).not.toHaveBeenCalled();
    expect(tokenGetter).not.toHaveBeenCalled();
  });

  it("refuses a missing auth token before networking", async () => {
    const fetcher = vi.fn();
    await expect(
      readMyProfileFromSupabaseDev(env, async () => null, fetcher as unknown as typeof fetch),
    ).rejects.toThrow("Missing authenticated Clerk session");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("passes Clerk session bearer and publishable key, never service role", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      json: async () => [ownRow],
    }));
    const result = await readMyProfileFromSupabaseDev(
      env,
      async () => "synthetic.jwt.token",
      fetcher as unknown as typeof fetch,
    );
    expect(result).toEqual({
      id: ownRow.convex_id,
      clerkUserId: ownRow.clerk_user_id,
      displayName: ownRow.display_name,
      plpUsername: ownRow.plp_username,
      discordUsername: ownRow.discord_username,
      ingameNickname: ownRow.ingame_nickname,
      ingameNicknameDisplay: ownRow.ingame_nickname_display,
      whatsappName: ownRow.whatsapp_name,
      mobileLegendId: ownRow.mobile_legend_id,
      mlbbServer: ownRow.mlbb_server,
      mlbbId: ownRow.mlbb_id,
      mlbbServerId: ownRow.mlbb_server_id,
      secondaryRole: ownRow.secondary_role,
      currentRankStars: ownRow.current_rank_stars,
      usualPlayTime: ownRow.usual_play_time,
      registrationMode: ownRow.registration_mode,
      mainRole: ownRow.main_role,
      currentRank: ownRow.current_rank,
      participationStatus: ownRow.participation_status,
      memberStatus: ownRow.member_status,
      moderationStatus: ownRow.moderation_status,
      membershipDeactivatedAt: ownRow.membership_deactivated_at_ms,
      membershipDeletedAt: ownRow.membership_deleted_at_ms,
      needsReviewReason: ownRow.needs_review_reason,
      rejectedReason: ownRow.rejected_reason,
      bannedReason: ownRow.banned_reason,
      submittedAt: ownRow.submitted_at_ms,
      province: ownRow.province,
      cityOrRegency: ownRow.city_or_regency,
      district: ownRow.district,
      alreadyJoinedCommunityGroup: ownRow.already_joined_community_group,
      referralName: ownRow.referral_name,
      reasonToJoin: ownRow.reason_to_join,
      cultureConsent: ownRow.culture_consent,
      allowNotifications: ownRow.allow_notifications,
      calendarConnected: ownRow.calendar_connected,
      notificationConsentAt: ownRow.notification_consent_at_ms,
      createdAt: ownRow.created_at_ms,
      updatedAt: ownRow.updated_at_ms,
    });
    const [url, init] = fetcher.mock.calls[0];
    expect(String(url)).toContain("plp_member_self_v1");
    expect(new URL(String(url)).searchParams.get("select")).toContain("member_status");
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
      ok: true,
      status: 200,
      json: async () => [],
    }));
    await expect(
      readMyProfileFromSupabaseDev(env, async () => "jwt", fetcher as unknown as typeof fetch),
    ).resolves.toBeNull();
  });

  it("fails closed on 401, unexpected fields or >1 rows", async () => {
    const unauth = vi.fn(async () => ({
      ok: false,
      status: 401,
      json: async () => ({ leaked: "private" }),
    }));
    await expect(
      readMyProfileFromSupabaseDev(env, async () => "jwt", unauth as unknown as typeof fetch),
    ).rejects.toThrow("HTTP 401");
    const overbroad = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => [ownRow, { ...ownRow, clerk_user_id: "other" }],
    }));
    await expect(
      readMyProfileFromSupabaseDev(env, async () => "jwt", overbroad as unknown as typeof fetch),
    ).rejects.toThrow();
    const privateFields = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => [{ ...ownRow, whatsapp_number: "private" }],
    }));
    await expect(
      readMyProfileFromSupabaseDev(
        env,
        async () => "jwt",
        privateFields as unknown as typeof fetch,
      ),
    ).rejects.toThrow();
  });
});
