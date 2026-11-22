import { describe, expect, it, vi } from "vitest";
import { memberCoreConfig, readMemberProfile, saveMemberProfile, profilePayload } from "./plp-supabase-member-core";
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
  mlbbServer: "1234", mlbbId: "123456789", mlbbServerId: "1234",
  mainRole: "EXP", secondaryRole: "", currentRank: "Mythic", currentRankStars: 10,
  usualPlayTime: "Night", province: "Jawa Tengah", cityOrRegency: "Semarang",
  district: "", alreadyJoinedCommunityGroup: "no", referralName: "",
  reasonToJoin: "Suka mabar bareng bapak bapak yang ramah", cultureConsent: true,
  notificationConsent: true, registrationMode: "solo", allowNotifications: true,
  maritalStatus: "married", eligibilityAttested: true, hasChildren: true,
  discoverySource: "friend",
};

describe("PLP Supabase production member bridge", () => {
  it("refuses cross-project environments and secret API keys", () => {
    expect(memberCoreConfig(prod).origin).toBe("https://suvtgnqkjbafvaqcnpes.supabase.co");
    for (const e of [
      {...prod, VITE_PLP_RUNTIME_ENVIRONMENT: "staging"},
      {...prod, VITE_PLP_BACKEND_SOURCE: "supabase_dev_self"},
      {...prod, VITE_SUPABASE_URL: "https://rlbyswuwtbhssbicgeao.supabase.co"},
      {...prod, VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_private"},
    ]) expect(() => memberCoreConfig(e)).toThrow();
  });

  it("allows only current Clerk identity and rejects row owner mismatch", async () => {
    const request = vi.fn(async (_url: RequestInfo | URL,_init?: RequestInit) => ({
      ok:true,json:async()=>[{
        convex_id:"id_1",clerk_user_id:"user_other",updated_at_ms:1234,
      }],
    }));
    await expect(readMemberProfile(prod,async()=> "synthetic.jwt", "user_owner",
      request as unknown as typeof fetch)).rejects.toThrow("ownership");
    expect(request.mock.calls[0][0].toString()).toContain("/plp_member_self_v1?");
    expect((request.mock.calls[0][1]?.headers as Record<string,string>)?.authorization).toBe("Bearer synthetic.jwt");
    expect(JSON.stringify(request.mock.calls)).not.toContain("service_role");
  });

  it("fails closed for missing Clerk token and HTTP 401", async () => {
    const request = vi.fn();
    await expect(readMemberProfile(prod,async()=>null,"user_owner",
      request as unknown as typeof fetch)).rejects.toThrow("Sesi Clerk");
    expect(request).not.toHaveBeenCalled();
    const unauthorized = vi.fn(async()=>({ok:false,status:401}));
    await expect(readMemberProfile(prod,async()=> "jwt","user_owner",
      unauthorized as unknown as typeof fetch)).rejects.toThrow("Login ulang");
  });

  it("creates via Supabase authenticated RPC and never submits caller-controlled role or owner", async () => {
    const request = vi.fn(async(_url:RequestInfo|URL,_init?:RequestInit)=>({
      ok:true,json:async()=>({ok:true,profileId:"created",memberStatus:"pending_review"}),
    }));
    const saved = await saveMemberProfile(prod,async()=>"synthetic.jwt","create",values,
      undefined,request as unknown as typeof fetch);
    expect(saved.memberStatus).toBe("pending_review");
    const [url,options] = request.mock.calls[0];
    expect(String(url)).toContain("/rpc/plp_create_member_profile_v1");
    const body = JSON.parse(String(options?.body));
    expect(body.p_profile.displayName).toBe("Pak Test");
    expect(body.p_profile.clerkUserId).toBeUndefined();
    expect(body.p_profile.adminToken).toBeUndefined();
    expect(body.p_profile.memberStatus).toBeUndefined();
    expect(body.p_mode).toBeUndefined();
  });

  it("rejects incomplete onboarding consent before sending a request", () => {
    expect(()=>profilePayload({...values,eligibilityAttested:false},"create")).toThrow();
    const edit = profilePayload(values,"edit");
    expect(edit).not.toHaveProperty("maritalStatus");
    expect(edit).not.toHaveProperty("notificationConsent");
  });

  it("keeps admin and member Convex bypasses ahead of the legacy missing-backend guard", () => {
    const root = readFileSync("src/components/root/RootApp.tsx","utf8");
    expect(root.indexOf("if (isSupabaseMemberCoreRoute) {")).toBeGreaterThan(-1);
    expect(root.indexOf("if (isSupabaseMemberCoreRoute) {")).toBeLessThan(root.indexOf("if (!convex) {"));
    expect(root).toContain("<MemberRecoveryPage />");
  });
});
