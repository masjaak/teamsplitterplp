import { describe, expect, it } from "vitest";
import { anyApi } from "convex/server";
import { convexTest } from "convex-test";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { internal } from "./_generated/api";
import { normalizePlpPhone } from "./hermesOnboarding";
import { buildProfileUpdateApprovalPatch } from "./lib/profileUpdateReview";

const SECRET = "hermes-onboarding-test-secret";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedProfile(t: ReturnType<typeof createTest>, phone: string, suffix: string) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("profiles", {
      clerkUserId: `hermes-${suffix}`,
      displayName: `Pak ${suffix}`,
      whatsappName: phone,
      ingameNickname: `hero-${suffix}`,
      mobileLegendId: `1234567${suffix.length}`,
      mainRole: "Gold",
      currentRank: "Mythic",
      province: "Jawa Barat",
      cityOrRegency: "Bekasi",
      reasonToJoin: "Saya ingin ikut mabar dan membantu komunitas PLP.",
      cultureConsent: true,
      alreadyJoinedCommunityGroup: "no",
      maritalStatus: "married",
      eligibilityAttestedAt: now,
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
}

describe("Hermes onboarding contract", () => {
  it("uses one canonical phone identity", () => {
    expect(normalizePlpPhone("08123456789")).toBe("628123456789");
    expect(normalizePlpPhone("+628123456789")).toBe("628123456789");
    expect(normalizePlpPhone("628123456789")).toBe("628123456789");
  });

  it("rejects LIDs and arbitrary text instead of guessing a phone identity", () => {
    expect(normalizePlpPhone("628123456789@lid")).toBeNull();
    expect(normalizePlpPhone("member 08123456789")).toBeNull();
    expect(normalizePlpPhone("0812-3456-789")).toBe("628123456789");
    expect(normalizePlpPhone("(+62) 812 3456 789")).toBe("628123456789");
    expect(normalizePlpPhone("+62812+3456789")).toBeNull();
  });

  it("keeps the identity inventory disabled until explicitly enabled and authenticates the worker", async () => {
    const t = createTest();
    await seedProfile(t, "08123456789", "Inventory");
    const previousSecret = process.env.HERMES_HEARTBEAT_SECRET;
    const previousGate = process.env.PLP_HERMES_INVENTORY_ENABLED;
    process.env.HERMES_HEARTBEAT_SECRET = SECRET;
    delete process.env.PLP_HERMES_INVENTORY_ENABLED;
    try {
      await expect(t.action(anyApi.hermesOnboarding.inspectWhatsAppData, { secret: SECRET })).rejects.toThrow();
      process.env.PLP_HERMES_INVENTORY_ENABLED = "true";
      await expect(t.action(anyApi.hermesOnboarding.inspectWhatsAppData, { secret: "wrong" })).rejects.toThrow();
      await expect(t.action(anyApi.hermesOnboarding.inspectWhatsAppData, { secret: SECRET })).resolves.toMatchObject({
        complete: true, recordsInspected: 1,
        members: [{ phoneNormalized: "628123456789", memberStatus: "pending_review" }],
      });
    } finally {
      if (previousSecret === undefined) delete process.env.HERMES_HEARTBEAT_SECRET;
      else process.env.HERMES_HEARTBEAT_SECRET = previousSecret;
      if (previousGate === undefined) delete process.env.PLP_HERMES_INVENTORY_ENABLED;
      else process.env.PLP_HERMES_INVENTORY_ENABLED = previousGate;
    }
  });

  it("never deletes duplicate members through the legacy worker endpoint", async () => {
    const t = createTest();
    const first = await seedProfile(t, "08123456789", "First");
    const second = await seedProfile(t, "628123456789", "Second");
    const previous = process.env.HERMES_HEARTBEAT_SECRET;
    process.env.HERMES_HEARTBEAT_SECRET = SECRET;
    try {
      await expect(t.action(anyApi.hermesOnboarding.consolidateDeterministicDuplicates, {
        secret: SECRET, dryRun: false, limit: 20,
      })).resolves.toMatchObject({ skipped: true, newerRecordsDeleted: 0 });
      expect(await t.run((ctx) => ctx.db.get(first))).not.toBeNull();
      expect(await t.run((ctx) => ctx.db.get(second))).not.toBeNull();
    } finally {
      if (previous === undefined) delete process.env.HERMES_HEARTBEAT_SECRET;
      else process.env.HERMES_HEARTBEAT_SECRET = previous;
    }
  });

  it("fails closed for duplicates and only syncs after the approved action", async () => {
    const t = createTest();
    const first = await seedProfile(t, "08123456789", "Satu");
    await seedProfile(t, "628123456789", "Dua");
    const previous = process.env.HERMES_HEARTBEAT_SECRET;
    process.env.HERMES_HEARTBEAT_SECRET = SECRET;
    try {
      const duplicate = await t.action(anyApi.hermesOnboarding.evaluateJoinRequest, {
        secret: SECRET,
        phone: "+628123456789",
      });
      expect(duplicate).toMatchObject({ decision: "duplicate_block" });

      const clean = createTest();
      const profileId = await seedProfile(clean, "08123456789", "Unik");
      const before = await clean.run((ctx) => ctx.db.get(profileId));
      expect(before?.memberStatus).toBe("pending_review");
      expect(before?.alreadyJoinedCommunityGroup).toBe("no");

      const synced = await clean.action(anyApi.hermesOnboarding.syncApproved, {
        secret: SECRET,
        phone: "628123456789",
        groupId: "120363404273588697@g.us",
        idempotencyKey: "join-approved:test-1",
      });
      expect(synced).toMatchObject({ ok: false, decision: "awaiting_group_membership" });
      const afterApproval = await clean.run((ctx) => ctx.db.get(profileId));
      expect(afterApproval?.memberStatus).toBe("pending_review");
      expect(afterApproval?.alreadyJoinedCommunityGroup).toBe("no");

      const joined = await clean.action(anyApi.hermesOnboarding.syncJoined, {
        secret: SECRET,
        phone: "08123456789",
        groupId: "120363404273588697@g.us",
        idempotencyKey: "join-confirmed:test-1",
      });
      expect(joined).toMatchObject({ ok: true });
      const afterJoin = await clean.run((ctx) => ctx.db.get(profileId));
      expect(afterJoin).toMatchObject({
        alreadyJoinedCommunityGroup: "yes",
        whatsappReconciliationState: "VERIFIED",
        whatsappMembershipProofAt: expect.any(Number),
        whatsappMembershipProofSource: "hermes_group_presence",
      });

      const auditArgs = {
        secret: SECRET,
        eventType: "member.profile_updated",
        dedupeKey: "profile-update:test-1",
        memberId: String(profileId),
        phoneMasked: "••••6789",
        source: "test",
        decision: "recorded",
        reason: "test audit",
        success: true,
      };
      await expect(clean.action(anyApi.hermesOnboarding.recordAudit, auditArgs)).resolves.toMatchObject({ created: true });
      await expect(clean.action(anyApi.hermesOnboarding.recordAudit, auditArgs)).resolves.toMatchObject({ created: false });
    } finally {
      if (previous === undefined) delete process.env.HERMES_HEARTBEAT_SECRET;
      else process.env.HERMES_HEARTBEAT_SECRET = previous;
    }
  });

  it("moves a safe pending profile to needs_review without touching rejected or banned records", async () => {
    const t = createTest();
    const profileId = await seedProfile(t, "08123456789", "NeedsReview");
    const rejectedId = await seedProfile(t, "08123456780", "Rejected");
    const bannedId = await seedProfile(t, "08123456781", "Banned");
    await t.run(async (ctx) => {
      await ctx.db.patch(rejectedId, { memberStatus: "rejected" });
      await ctx.db.patch(bannedId, { memberStatus: "banned" });
    });
    const previous = process.env.HERMES_HEARTBEAT_SECRET;
    process.env.HERMES_HEARTBEAT_SECRET = SECRET;
    try {
      await expect(t.action(anyApi.hermesOnboarding.syncNeedsReview, {
        secret: SECRET,
        phone: "08123456789",
        groupId: "120363404273588697@g.us",
        idempotencyKey: "reconcile-needs-review-1",
      })).resolves.toMatchObject({ ok: true, memberStatus: "needs_review" });
      const row = await t.run((ctx) => ctx.db.get(profileId));
      expect(row).toMatchObject({
        memberStatus: "needs_review",
        whatsappReconciliationState: "ABSENT",
        whatsappReconciliationLastCheckedAt: expect.any(Number),
      });

      await expect(t.action(anyApi.hermesOnboarding.syncNeedsReview, {
        secret: SECRET,
        phone: "08123456780",
        groupId: "120363404273588697@g.us",
        idempotencyKey: "reconcile-needs-review-rejected",
      })).resolves.toMatchObject({ ok: false, decision: "manual_review" });
      await expect(t.action(anyApi.hermesOnboarding.syncNeedsReview, {
        secret: SECRET,
        phone: "08123456781",
        groupId: "120363404273588697@g.us",
        idempotencyKey: "reconcile-needs-review-banned",
      })).resolves.toMatchObject({ ok: false, decision: "manual_review" });
      const held = await t.run((ctx) => Promise.all([ctx.db.get(rejectedId), ctx.db.get(bannedId)]));
      expect(held.map((row) => row?.memberStatus)).toEqual(["rejected", "banned"]);
    } finally {
      if (previous === undefined) delete process.env.HERMES_HEARTBEAT_SECRET;
      else process.env.HERMES_HEARTBEAT_SECRET = previous;
    }
  });

  it("records group presence for a verified profile without reopening eligibility", async () => {
    const t = createTest();
    const profileId = await seedProfile(t, "08123456789", "VerifiedPresence");
    await t.run(async (ctx) => {
      await ctx.db.patch(profileId, { memberStatus: "verified_member", eligibilityAttestedAt: undefined });
    });
    const previous = process.env.HERMES_HEARTBEAT_SECRET;
    process.env.HERMES_HEARTBEAT_SECRET = SECRET;
    try {
      await expect(t.action(anyApi.hermesOnboarding.syncJoined, {
        secret: SECRET,
        phone: "08123456789",
        groupId: "120363404273588697@g.us",
        idempotencyKey: "join-confirmed:verified-presence",
      })).resolves.toMatchObject({ ok: true });
      const row = await t.run((ctx) => ctx.db.get(profileId));
      expect(row?.memberStatus).toBe("verified_member");
      expect(row?.alreadyJoinedCommunityGroup).toBe("yes");
      expect(row?.whatsappMembershipProofGroupId).toBe("120363404273588697@g.us");
    } finally {
      if (previous === undefined) delete process.env.HERMES_HEARTBEAT_SECRET;
      else process.env.HERMES_HEARTBEAT_SECRET = previous;
    }
  });

  it("exposes verified profile updates waiting for WhatsApp reconciliation", async () => {
    const t = createTest();
    const profileId = await seedProfile(t, "08123456789", "ProfileUpdate");
    await t.run(async (ctx) => {
      await ctx.db.patch(profileId, {
        memberStatus: "verified_member",
        alreadyJoinedCommunityGroup: "yes",
        whatsappReconciliationState: "WAITING_WHATSAPP_RECONCILIATION",
      });
    });
    const previous = process.env.HERMES_HEARTBEAT_SECRET;
    process.env.HERMES_HEARTBEAT_SECRET = SECRET;
    try {
      await expect(
        t.action(anyApi.hermesOnboarding.listInvitationCandidates, { secret: SECRET }),
      ).resolves.toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            profileId: String(profileId),
            memberStatus: "verified_member",
            reconciliationState: "WAITING_WHATSAPP_RECONCILIATION",
          }),
        ]),
      );
    } finally {
      if (previous === undefined) delete process.env.HERMES_HEARTBEAT_SECRET;
      else process.env.HERMES_HEARTBEAT_SECRET = previous;
    }
  });

  it("records confirmed group presence without auto-approving unknown eligibility", async () => {
    const t = createTest();
    const profileId = await seedProfile(t, "08123456789", "PendingPresence");
    await t.run(async (ctx) => {
      await ctx.db.patch(profileId, { eligibilityAttestedAt: undefined });
    });
    const previous = process.env.HERMES_HEARTBEAT_SECRET;
    process.env.HERMES_HEARTBEAT_SECRET = SECRET;
    try {
      await expect(t.action(anyApi.hermesOnboarding.syncJoined, {
        secret: SECRET,
        phone: "08123456789",
        groupId: "120363404273588697@g.us",
        idempotencyKey: "join-confirmed:pending-presence",
      })).resolves.toMatchObject({ ok: true });
      const row = await t.run((ctx) => ctx.db.get(profileId));
      expect(row?.memberStatus).toBe("pending_review");
      expect(row?.alreadyJoinedCommunityGroup).toBe("yes");
      expect(row?.whatsappMembershipProofGroupId).toBe("120363404273588697@g.us");
    } finally {
      if (previous === undefined) delete process.env.HERMES_HEARTBEAT_SECRET;
      else process.env.HERMES_HEARTBEAT_SECRET = previous;
    }
  });

  it("backfills whatsappPhoneNormalized in batches and looks up members via index without full scan", async () => {
    const t = createTest();
    const validId = await seedProfile(t, "0812-3456-789", "IndexedValid");
    const invalidId = await seedProfile(t, "not-a-phone", "IndexedInvalid");

    const batch = await t.mutation(internal.hermesOnboarding._backfillPhoneIndex, { limit: 10 });
    expect(batch).toMatchObject({ processed: 2, updated: 2, done: true });

    const validRow = await t.run((ctx) => ctx.db.get(validId));
    const invalidRow = await t.run((ctx) => ctx.db.get(invalidId));
    expect(validRow?.whatsappPhoneNormalized).toBe("628123456789");
    expect(invalidRow?.whatsappPhoneNormalized).toBe("");

    const found = await t.query(internal.hermesOnboarding._lookupMember, {
      phoneNormalized: "628123456789",
    });
    expect(found).toMatchObject({
      found: true,
      duplicate: false,
      phoneNormalized: "628123456789",
      member: { profileId: String(validId), eligibility: "eligible" },
    });

    const missing = await t.query(internal.hermesOnboarding._lookupMember, {
      phoneNormalized: "628999999999",
    });
    expect(missing).toEqual({ found: false, phoneNormalized: "628999999999" });
  });

  it("exports a complete local member-cache snapshot only when the worker secret matches", async () => {
    const t = createTest();
    const profileId = await seedProfile(t, "08123456789", "CacheOne");
    await seedProfile(t, "+628123456789", "CacheDuplicate");
    const previousSecret = process.env.HERMES_HEARTBEAT_SECRET;
    process.env.HERMES_HEARTBEAT_SECRET = SECRET;
    try {
      await expect(t.action(anyApi.hermesOnboarding.exportMemberCache, { secret: "wrong" })).rejects.toThrow();
      await expect(
        t.action(anyApi.hermesOnboarding.exportMemberCache, { secret: SECRET }),
      ).resolves.toMatchObject({
        complete: true,
        members: [
          {
            phoneNormalized: "628123456789",
            lookup: {
              found: true,
              duplicate: true,
              member: { phoneNormalized: "628123456789" },
            },
          },
        ],
      });
      await expect(t.run((ctx) => ctx.db.get(profileId))).resolves.toMatchObject({
        whatsappPhoneNormalized: "628123456789",
      });
      // The inner read is data-only so the runtime can cache it; the action stamps the time.
      expect(await t.query(anyApi.hermesOnboarding._exportMemberCache, {})).not.toHaveProperty("generatedAt");
      expect(
        (await t.action(anyApi.hermesOnboarding.exportMemberCache, { secret: SECRET })).generatedAt,
      ).toEqual(expect.any(Number));
    } finally {
      if (previousSecret === undefined) delete process.env.HERMES_HEARTBEAT_SECRET;
      else process.env.HERMES_HEARTBEAT_SECRET = previousSecret;
    }
  });

  it("keeps whatsappPhoneNormalized synced when whatsappName is updated via approval patch", () => {
    const patch = buildProfileUpdateApprovalPatch({
      request: { proposedChanges: { whatsappName: "0811-2233-4455" } },
      now: 123456,
    });
    expect(patch.whatsappName).toBe("0811-2233-4455");
    expect(patch.whatsappPhoneNormalized).toBe("6281122334455");
  });
});
