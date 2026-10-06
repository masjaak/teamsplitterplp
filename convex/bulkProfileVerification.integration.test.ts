import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { createTestAdmin } from "./test_admin_helpers";
import { convexModules } from "./test.setup";

const ADMIN_TOKEN = "bulk-verification-safety-admin";

// Explicit false is the only write event. Omitted/true remain projection only.
const cases = [
  { name: "omitted", input: {}, dryRun: true, writes: 0 },
  { name: "true", input: { dryRun: true }, dryRun: true, writes: 0 },
  { name: "false", input: { dryRun: false }, dryRun: false, writes: 1 },
] as const;

describe("legacy bulk verification write consent", () => {
  it.each(cases)("handles dryRun $name consistently with persisted state", async ({ input, dryRun, writes }) => {
    const t = convexTest(schema, convexModules);
    const profileId = await t.run(async (ctx) => {
      await createTestAdmin(ctx, ADMIN_TOKEN, ["member_review"], { label: "Bulk Review Admin" });
      return ctx.db.insert("profiles", {
        clerkUserId: "legacy-bulk-candidate",
        whatsappName: "Legacy Member",
        ingameNickname: "legacy member",
        mobileLegendId: "123456789",
        mainRole: "Gold",
        currentRank: "Mythical Glory",
        participationStatus: "active",
        allowNotifications: true,
        calendarConnected: false,
        registrationMode: "solo",
        createdAt: 1_000,
        updatedAt: 1_000,
      });
    });
    const read = () => t.run(async (ctx) => ({
      profile: await ctx.db.get(profileId),
      audits: await ctx.db.query("profileVerificationAuditLogs").collect(),
    }));
    const before = await read();
    const result = await t.mutation(api.profiles.bulkVerifyExistingProfiles, { adminToken: ADMIN_TOKEN, ...input });
    const after = await read();
    if (!writes) expect(after).toEqual(before);
    expect(result).toMatchObject({ ok: true, dryRun, verifiedCount: writes, eligible: 1, processed: 1 });
    expect(result.affectedProfileIds).toEqual(writes ? [profileId] : []);
    if (writes) {
      expect(after.profile).toMatchObject({ memberStatus: "verified_member", approvedBy: "Bulk Review Admin" });
      expect(after.audits).toHaveLength(1);
      expect(after.audits[0]).toMatchObject({ profileId, action: "legacy_profile_bulk_verified", actorLabel: "Bulk Review Admin" });
    }
  });
});
