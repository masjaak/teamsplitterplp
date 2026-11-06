import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { INVITATION_GROUP_ID, invitationPhone, invitationPhoneIsUnique, whatsappInvitationEnabled } from "./hermesInvitationPolicy";

export async function enqueueNoonWhatsAppInvitations(ctx: MutationCtx, campaignId: Id<"notificationCampaigns">) {
  if (!whatsappInvitationEnabled()) return { queued: 0, held: 0, deduplicated: 0, reason: "disabled" };
  const profiles = await ctx.db.query("profiles").take(5_001);
  if (profiles.length > 5_000) {
    return { queued: 0, held: 0, deduplicated: 0, reason: "identity_inventory_incomplete" };
  }
  const recipients = await ctx.db.query("notificationCampaignRecipients")
    .withIndex("by_campaign", (q) => q.eq("campaignId", campaignId)).take(10);
  let queued = 0;
  let held = 0;
  let deduplicated = 0;
  for (const recipient of recipients) {
    if (!recipient.profileId || recipient.eligibilitySnapshot !== "eligible" || recipient.processingState === "skipped") continue;
    const profile = recipient.profileId ? await ctx.db.get(recipient.profileId) : null;
    const phone = invitationPhone(profile);
    if (!profile || !phone || !invitationPhoneIsUnique(phone, profiles)) {
      held += 1;
      continue;
    }
    const existing = await ctx.db.query("hermesInvitationOutbox")
      .withIndex("by_profile_group", (q) => q.eq("profileId", profile._id).eq("groupId", INVITATION_GROUP_ID)).unique();
    if (existing) {
      deduplicated += 1;
      continue;
    }
    const now = Date.now();
    await ctx.db.insert("hermesInvitationOutbox", { profileId: profile._id, campaignId, groupId: INVITATION_GROUP_ID, status: "pending", attemptCount: 0, createdAt: now, updatedAt: now, availableAt: now });
    queued += 1;
  }
  return { queued, held, deduplicated };
}
