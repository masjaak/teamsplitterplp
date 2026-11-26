import { describe, expect, it, vi } from "vitest";
import {
  isSupabaseMemberRuntime,
  memberCoreConfig,
  memberRecordToStatusProfile,
  readMemberProfile,
  saveMemberProfile,
  profilePayload,
} from "./plp-supabase-member-core";
import { readFileSync } from "node:fs";
import type { ProfileFormValues } from "@/features/profile-form/model";

const prod = {
  VITE_PLP_RUNTIME_ENVIRONMENT: "production",
  VITE_PLP_BACKEND_SOURCE: "supabase_prod_core",
  VITE_SUPABASE_URL: "https://suvtgnqkjbafvaqcnpes.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_synthetic_test_only",
};
const values: ProfileFormValues = {
  displayName: "Pak Test",
  plpUsername: "",
  discordUsername: "",
  whatsappName: "628123456789",
  ingameNickname: "TestPlayer",
  mobileLegendId: "123456789",
  mlbbServer: "1234",
  mlbbId: "123456789",
  mlbbServerId: "1234",
  mainRole: "EXP",
  secondaryRole: "",
  currentRank: "Mythic",
  currentRankStars: 10,
  usualPlayTime: "Night",
  province: "Jawa Tengah",
  cityOrRegency: "Semarang",
  district: "",
  alreadyJoinedCommunityGroup: "no",
  referralName: "",
  reasonToJoin: "Suka mabar bareng bapak bapak yang ramah",
  cultureConsent: true,
  notificationConsent: true,
  registrationMode: "solo",
  allowNotifications: true,
  maritalStatus: "married",
  eligibilityAttested: true,
  hasChildren: true,
  discoverySource: "friend",
};

describe("PLP Supabase production member bridge", () => {
  it("selects only the existing explicitly configured member runtimes", () => {
    const devAdmin = {
      ...prod,
      VITE_PLP_RUNTIME_ENVIRONMENT: "staging",
      VITE_PLP_BACKEND_SOURCE: "supabase_dev_admin",
      VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co",
    };
    const devSelf = { ...devAdmin, VITE_PLP_BACKEND_SOURCE: "supabase_dev_self" };
    expect(isSupabaseMemberRuntime(prod)).toBe(true);
    expect(isSupabaseMemberRuntime(devAdmin)).toBe(true);
    expect(isSupabaseMemberRuntime(devSelf)).toBe(true);
    expect(isSupabaseMemberRuntime({ ...prod, VITE_PLP_BACKEND_SOURCE: "convex" })).toBe(false);
    expect(isSupabaseMemberRuntime({ ...devAdmin, VITE_PLP_RUNTIME_ENVIRONMENT: "preview" })).toBe(
      false,
    );
  });

  it("maps the owner-filtered Supabase row into the shared PWA/member access state", () => {
    expect(
      memberRecordToStatusProfile({
        convex_id: "profile-1",
        clerk_user_id: "user_1",
        member_status: "verified_member",
        moderation_status: "clear",
        participation_status: "active",
        membership_deactivated_at_ms: null,
        display_name: "Synthetic member",
        whatsapp_name: "synthetic-whatsapp",
        ingame_nickname: "Synthetic IGN",
        ingame_nickname_display: "Synthetic IGN Display",
        mobile_legend_id: "12345",
        mlbb_id: "12345",
        mlbb_server_id: "54321",
        main_role: "EXP",
        current_rank: "Mythic",
        province: "Test Province",
        city_or_regency: "Test City",
        reason_to_join: "Synthetic fixture",
        culture_consent: true,
        created_at_ms: 100,
        updated_at_ms: 200,
        submitted_at_ms: 150,
      }),
    ).toMatchObject({
      clerkUserId: "user_1",
      memberStatus: "verified_member",
      moderationStatus: "clear",
      participationStatus: "active",
      membershipDeactivatedAt: null,
      displayName: "Synthetic member",
      ingameNicknameDisplay: "Synthetic IGN Display",
      createdAt: 100,
      updatedAt: 200,
      submittedAt: 150,
    });
    expect(memberRecordToStatusProfile(null)).toBeNull();
    expect(memberRecordToStatusProfile(undefined)).toBeUndefined();
  });

  it("refuses cross-project environments and secret API keys", () => {
    expect(memberCoreConfig(prod).origin).toBe("https://suvtgnqkjbafvaqcnpes.supabase.co");
    for (const e of [
      { ...prod, VITE_PLP_RUNTIME_ENVIRONMENT: "staging" },
      { ...prod, VITE_PLP_BACKEND_SOURCE: "supabase_dev_self" },
      { ...prod, VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co" },
      { ...prod, VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_private" },
    ])
      expect(() => memberCoreConfig(e)).toThrow();
  });

  it("allows only current Clerk identity and rejects row owner mismatch", async () => {
    const request = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
      ok: true,
      json: async () => [
        {
          convex_id: "id_1",
          clerk_user_id: "user_other",
          updated_at_ms: 1234,
        },
      ],
    }));
    await expect(
      readMemberProfile(
        prod,
        async () => "synthetic.jwt",
        "user_owner",
        request as unknown as typeof fetch,
      ),
    ).rejects.toThrow("ownership");
    expect(request.mock.calls[0][0].toString()).toContain("/plp_member_self_v1?");
    expect((request.mock.calls[0][1]?.headers as Record<string, string>)?.authorization).toBe(
      "Bearer synthetic.jwt",
    );
    expect(JSON.stringify(request.mock.calls)).not.toContain("service_role");
  });

  it("fails closed for missing Clerk token and HTTP 401", async () => {
    const request = vi.fn();
    await expect(
      readMemberProfile(prod, async () => null, "user_owner", request as unknown as typeof fetch),
    ).rejects.toThrow("Sesi Clerk");
    expect(request).not.toHaveBeenCalled();
    const unauthorized = vi.fn(async () => ({ ok: false, status: 401 }));
    await expect(
      readMemberProfile(
        prod,
        async () => "jwt",
        "user_owner",
        unauthorized as unknown as typeof fetch,
      ),
    ).rejects.toThrow("Login ulang");
  });

  it("creates via Supabase authenticated RPC and never submits caller-controlled role or owner", async () => {
    const request = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => ({
      ok: true,
      json: async () => ({ ok: true, profileId: "created", memberStatus: "pending_review" }),
    }));
    const saved = await saveMemberProfile(
      prod,
      async () => "synthetic.jwt",
      "create",
      values,
      undefined,
      request as unknown as typeof fetch,
    );
    expect(saved.memberStatus).toBe("pending_review");
    const [url, options] = request.mock.calls[0];
    expect(String(url)).toContain("/rpc/plp_create_member_profile_v1");
    const body = JSON.parse(String(options?.body));
    expect(body.p_profile.displayName).toBe("Pak Test");
    expect(body.p_profile.clerkUserId).toBeUndefined();
    expect(body.p_profile.adminToken).toBeUndefined();
    expect(body.p_profile.memberStatus).toBeUndefined();
    expect(body.p_mode).toBeUndefined();
  });

  it("rejects incomplete onboarding consent before sending a request", () => {
    expect(() => profilePayload({ ...values, eligibilityAttested: false }, "create")).toThrow();
    const edit = profilePayload(values, "edit");
    expect(edit).not.toHaveProperty("maritalStatus");
    expect(edit).not.toHaveProperty("notificationConsent");
  });

  it("keeps admin and member Convex bypasses ahead of the legacy missing-backend guard", () => {
    const root = readFileSync("src/components/root/RootApp.tsx", "utf8");
    expect(root.indexOf("if (isSupabaseMemberCoreRoute) {")).toBeGreaterThan(-1);
    expect(root.indexOf("if (isSupabaseMemberCoreRoute) {")).toBeLessThan(
      root.indexOf("if (!convex) {"),
    );
    expect(root.indexOf("if (isSupabaseMemberAppLaunchRoute)")).toBeLessThan(
      root.indexOf("if (!convex) {"),
    );
    expect(root).toContain("<MemberRecoveryPage />");
  });
});

describe("member runtime selection with the canonical runtime", () => {
  it("routes members through plp-runtime when VITE_PLP_CONVEX_RUNTIME is enabled", async () => {
    const { isSupabaseMemberRuntime } = await import("./plp-supabase-member-core");
    const prod = { VITE_PLP_RUNTIME_ENVIRONMENT: "production", VITE_PLP_BACKEND_SOURCE: "supabase_prod_core" };
    expect(isSupabaseMemberRuntime(prod)).toBe(true);
    expect(isSupabaseMemberRuntime({ ...prod, VITE_PLP_CONVEX_RUNTIME: "enabled" })).toBe(false);
  });
});
