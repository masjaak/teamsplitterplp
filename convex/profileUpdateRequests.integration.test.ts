import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { createTestAdmin } from "./test_admin_helpers";
import { convexModules } from "./test.setup";

const ADMIN_TOKEN = "profile-update-contract-admin";
const MEMBER = "profile-update-contract-member";

async function setup() {
  const t = convexTest(schema, convexModules);
  const profileId = await t.run(async (ctx) => {
    await createTestAdmin(ctx, ADMIN_TOKEN, ["member_review"], { label: "Review Admin" });
    return ctx.db.insert("profiles", {
      clerkUserId: MEMBER,
      displayName: "Original Member",
      whatsappName: "081234567890",
      ingameNickname: "original member",
      mobileLegendId: "123456789",
      mainRole: "Mid",
      currentRank: "Mythic",
      memberStatus: "verified_member",
      participationStatus: "active",
      allowNotifications: true,
      calendarConnected: false,
      registrationMode: "solo",
      createdAt: 1_000,
      updatedAt: 1_000,
    });
  });
  const member = t.withIdentity({ subject: MEMBER, issuer: "https://clerk.test" });
  const edit = (displayName: string) => member.mutation(api.profiles.updateProfile, {
    clerkUserId: "forged-client-owner",
    patch: { displayName },
  });
  const read = () => t.run(async (ctx) => ({
    profile: await ctx.db.get(profileId),
    requests: await ctx.db.query("profileUpdateRequests").collect(),
    notifications: await ctx.db.query("userNotifications").collect(),
    outbound: await ctx.db.query("hermesOutboundEvents").collect(),
  }));
  return { t, profileId, member, edit, read };
}

describe("verified profile update request compatibility", () => {
  it("replaces a pending proposal in place and notifies once before approval", async () => {
    const { t, profileId, member, edit, read } = await setup();
    const before = await read();
    await edit("First Proposal");
    const first = await read();
    expect(first.requests).toHaveLength(1);
    expect(first.notifications).toHaveLength(1);
    expect(first.outbound).toHaveLength(1);
    expect(first.profile).toEqual(before.profile);

    await edit("Latest Proposal");
    const replaced = await read();
    expect(replaced.requests).toHaveLength(1);
    expect(replaced.requests[0]).toMatchObject({
      _id: first.requests[0]._id,
      createdAt: first.requests[0].createdAt,
      status: "pending",
      currentSnapshot: { displayName: "Original Member" },
      proposedChanges: { displayName: "Latest Proposal" },
      changedFields: ["displayName"],
    });
    expect(replaced.notifications).toEqual(first.notifications);
    expect(replaced.outbound).toEqual(first.outbound);
    expect(replaced.profile).toEqual(before.profile);
    expect(await member.query(api.profiles.getMyPendingProfileUpdate, { clerkUserId: "forged" }))
      .toMatchObject({ requestId: first.requests[0]._id, status: "pending" });

    await t.mutation(api.profiles.approveProfileUpdateRequest, {
      adminToken: ADMIN_TOKEN,
      requestId: first.requests[0]._id,
    });
    const approved = await read();
    expect(approved.profile).toMatchObject({ _id: profileId, displayName: "Latest Proposal", memberStatus: "verified_member" });
    expect(approved.requests[0]).toMatchObject({ status: "approved", reviewedBy: "Review Admin" });
    expect(approved.notifications.every(row => row.resolvedAt !== undefined)).toBe(true);
  });

  it("does not write or notify for an unchanged proposal", async () => {
    const { edit, read } = await setup();
    const before = await read();
    await edit("Original Member");
    expect(await read()).toEqual(before);
  });

  it("keeps an existing pending request when an edit matches the approved profile", async () => {
    const { edit, read } = await setup();
    await edit("Pending Proposal");
    const before = await read();
    await edit("Original Member");
    expect(await read()).toEqual(before);
  });
});
