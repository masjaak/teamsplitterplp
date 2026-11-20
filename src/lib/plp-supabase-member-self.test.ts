import { describe, expect, it, vi } from "vitest";
import {
  isSupabaseDevMemberSelfEnabled,
  readMyProfileFromSupabaseDev,
} from "./plp-supabase-member-self";

const env = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
  VITE_PLP_BACKEND_SOURCE: "supabase_dev_rooms",
  VITE_PLP_SUPABASE_MEMBER_SELF: "true",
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
