import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import { getCommunityFitFlags } from "../src/lib/onboarding-eligibility";
import { validateNewApplicantEligibility } from "./profileValidation";
import schema from "./schema";
import { convexModules } from "./test.setup";

const ADMIN_TOKEN = "onboarding-eligibility-admin-token";

function createTest() {
  return convexTest(schema, convexModules);
}

function asMember(t: ReturnType<typeof createTest>, clerkUserId: string) {
  return t.withIdentity({ subject: clerkUserId, issuer: "https://clerk.test" });
}

function onboardingArgs(clerkUserId: string, overrides: Record<string, unknown> = {}) {
  return {
    clerkUserId,
    displayName: "Member Eligibility",
    whatsappName: "081234567890",
    ingameNickname: `eligibility-${clerkUserId}`,
    mobileLegendId: "123456789",
    mlbbId: "123456789",
    mlbbServerId: "8310",
    mainRole: "Mid",
    secondaryRole: "Roam",
    currentRank: "Mythic",
    province: "DKI Jakarta",
    cityOrRegency: "Jakarta Selatan",
    alreadyJoinedCommunityGroup: "no",
    reasonToJoin: "Saya ingin mabar santai bersama komunitas bapak-bapak.",
    cultureConsent: true,
    notificationConsent: true,
    registrationMode: "solo",
    ...overrides,
  };
}

async function seedAdmin(t: ReturnType<typeof createTest>) {
  return t.run(async (ctx) => {
    const now = Date.now();
    const adminId = await ctx.db.insert("admins", {
      username: "onboarding-admin",
      passwordHash: "test",
      salt: "test",
      iterations: 1,
      label: "Onboarding Admin",
      createdAt: now,
    });
    await ctx.db.insert("adminSessions", {
      token: ADMIN_TOKEN,
      adminId,
      label: "Onboarding Admin",
      expiresAt: now + 60_000,
      createdAt: now,
    });
    await ctx.db.insert("adminAccess", {
      clerkUserId: "",
      adminId,
      role: "admin",
      status: "active",
      permissions: ["member_review"],
      createdAt: now,
      updatedAt: now,
    });
  });
}

describe("server onboarding eligibility", () => {
  it.each(["married", "divorced", "widowed"])("accepts %s", (maritalStatus) => {
    expect(validateNewApplicantEligibility({ maritalStatus, eligibilityAttested: true })).toBe(
      maritalStatus,
    );
  });

  it("rejects never-married applicants before submission", () => {
    expect(() =>
      validateNewApplicantEligibility({
        maritalStatus: "never_married",
        eligibilityAttested: true,
      }),
    ).toThrow("Pak Login Pak saat ini dikhususkan");
  });

  it("rejects missing status and missing attestation", () => {
    expect(() => validateNewApplicantEligibility({ eligibilityAttested: true })).toThrow(
      "Status pernikahan wajib dipilih.",
    );
    expect(() => validateNewApplicantEligibility({ maritalStatus: "married" })).toThrow(
      "Pernyataan kelayakan wajib dicentang.",
    );
  });

  it("returns auditable soft flags instead of an opaque score", () => {
    expect(getCommunityFitFlags("mau gabung")).toEqual(["low_signal_join_reason"]);
    expect(getCommunityFitFlags("a".repeat(30))).toEqual([]);
  });

  it("revalidates eligibility in submitOnboarding and stores a server attestation timestamp", async () => {
    const t = createTest();
    const before = Date.now();
    const result = await asMember(t, "married-member").mutation(
      anyApi.profiles.submitOnboarding,
      onboardingArgs("married-member", {
        maritalStatus: "married",
        eligibilityAttested: true,
        hasChildren: true,
        discoverySource: "youtube",
      }),
    );
    const after = Date.now();
    const profile = await t.run((ctx) =>
      ctx.db
        .query("profiles")
        .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", "married-member"))
        .unique(),
    );

    expect(result).toMatchObject({ memberStatus: "pending_review" });
    expect(profile).toMatchObject({
      maritalStatus: "married",
      hasChildren: true,
      discoverySource: "youtube",
      memberStatus: "pending_review",
    });
    expect(profile?.eligibilityAttestedAt).toBeGreaterThanOrEqual(before);
    expect(profile?.eligibilityAttestedAt).toBeLessThanOrEqual(after);
    expect(profile).toMatchObject({
      mlbbId: "123456789",
      mlbbServerId: "8310",
      communityRulesAcceptedAt: expect.any(Number),
      notificationConsentAt: expect.any(Number),
    });
  });

  it.each([
    ["community", { cultureConsent: false }, "Consent kultur PLP wajib dicentang."],
    ["notification", { notificationConsent: false }, "Consent notifikasi wajib dicentang."],
    [
      "notification missing",
      { notificationConsent: undefined },
      "Consent notifikasi wajib dicentang.",
    ],
  ])("rejects missing %s consent on the server", async (_label, overrides, message) => {
    const t = createTest();
    const clerkUserId = `miss-${String(_label).replaceAll(" ", "-")}`;
    await expect(
      asMember(t, clerkUserId).mutation(
        anyApi.profiles.submitOnboarding,
        onboardingArgs(clerkUserId, {
          maritalStatus: "married",
          eligibilityAttested: true,
          ...overrides,
        }),
      ),
    ).rejects.toThrow(message);
  });

  it("requires separate canonical MLBB server ID for a new guarded applicant", async () => {
    const t = createTest();
    await expect(
      asMember(t, "missing-server").mutation(
        anyApi.profiles.submitOnboarding,
        onboardingArgs("missing-server", {
          maritalStatus: "married",
          eligibilityAttested: true,
          mlbbServerId: undefined,
          mlbbServer: undefined,
        }),
      ),
    ).rejects.toThrow("Server ID MLBB wajib diisi.");
  });

  it.each([
    ["never_married", "Pak Login Pak saat ini dikhususkan"],
    [undefined, "Status pernikahan wajib dipilih."],
  ])(
    "does not create a profile for a hard-ineligible or missing status: %s",
    async (status, message) => {
      const t = createTest();
      await expect(
        asMember(t, `blocked-${status ?? "missing"}`).mutation(
          anyApi.profiles.submitOnboarding,
          onboardingArgs(`blocked-${status ?? "missing"}`, {
            ...(status === undefined ? {} : { maritalStatus: status }),
            eligibilityAttested: true,
          }),
        ),
      ).rejects.toThrow(message);

      expect(await t.run((ctx) => ctx.db.query("profiles").collect())).toHaveLength(0);
      expect(await t.run((ctx) => ctx.db.query("userNotifications").collect())).toHaveLength(0);
    },
  );

  it("requires attestation even when the submitted status is eligible", async () => {
    const t = createTest();
    await expect(
      asMember(t, "unattested-member").mutation(
        anyApi.profiles.submitOnboarding,
        onboardingArgs("unattested-member", { maritalStatus: "widowed" }),
      ),
    ).rejects.toThrow("Pernyataan kelayakan wajib dicentang.");
    expect(await t.run((ctx) => ctx.db.query("profiles").collect())).toHaveLength(0);
  });

  it("keeps an existing legacy row valid when it has no marital status", async () => {
    const t = createTest();
    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("profiles", {
        clerkUserId: "legacy-member",
        displayName: "Legacy Member",
        whatsappName: "081234567891",
        ingameNickname: "legacy-member",
        mobileLegendId: "123456788",
        mainRole: "Mid",
        currentRank: "Mythic",
        province: "DKI Jakarta",
        cityOrRegency: "Jakarta Selatan",
        reasonToJoin: "Member lama tetap valid.",
        cultureConsent: true,
        memberStatus: "pending_review",
        submittedAt: now,
        participationStatus: "active",
        allowNotifications: true,
        calendarConnected: false,
        registrationMode: "solo",
        createdAt: now,
        updatedAt: now,
      });
    });

    await expect(
      asMember(t, "legacy-member").mutation(
        anyApi.profiles.submitOnboarding,
        onboardingArgs("legacy-member"),
      ),
    ).resolves.toMatchObject({ memberStatus: "pending_review" });
    const profile = await t.run((ctx) =>
      ctx.db
        .query("profiles")
        .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", "legacy-member"))
        .unique(),
    );
    expect(profile?.maritalStatus).toBeUndefined();
  });

  it("shows eligibility context and a soft review flag to Admin", async () => {
    const t = createTest();
    await seedAdmin(t);
    await asMember(t, "admin-context-member").mutation(
      anyApi.profiles.submitOnboarding,
      onboardingArgs("admin-context-member", {
        maritalStatus: "divorced",
        eligibilityAttested: true,
        hasChildren: false,
        discoverySource: "friend",
        reasonToJoin: "Mau kenal bapak-bapak dan mabar santai.",
      }),
    );

    const page = await t.query(anyApi.profiles.listMemberVerificationProfiles, {
      adminToken: ADMIN_TOKEN,
      section: "pending",
      pageSize: 25,
    });
    expect(page.rows[0]).toMatchObject({
      maritalStatus: "divorced",
      eligibilityAttestedAt: expect.any(Number),
      hasChildren: false,
      discoverySource: "friend",
      communityFitFlags: [],
      reasonToJoin: "Mau kenal bapak-bapak dan mabar santai.",
      communityRulesAcceptedAt: expect.any(Number),
      notificationConsentAt: expect.any(Number),
    });
  });
});
