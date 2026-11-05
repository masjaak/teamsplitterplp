import type { Doc } from "../_generated/dataModel";
import { evaluateCommunityInviteRecipient } from "../communityInvites";
import { normalizePlpPhone } from "../hermesOnboarding";
import { isEligibleMaritalStatus } from "../../src/lib/onboarding-eligibility";

declare const process: { env: Record<string, string | undefined> };

export const INVITATION_GROUP_ID = "120363404273588697@g.us";

export function whatsappInvitationEnabled() {
  return process.env.PLP_WHATSAPP_INVITATIONS_ENABLED === "true"
    && process.env.PLP_WHATSAPP_INVITATION_GROUP_JID === INVITATION_GROUP_ID;
}

export function invitationPhone(profile: Doc<"profiles"> | null) {
  if (!profile || evaluateCommunityInviteRecipient(profile).status !== "eligible"
    || !isEligibleMaritalStatus(profile.maritalStatus)
    || !(typeof profile.eligibilityAttestedAt === "number" && profile.eligibilityAttestedAt > 0)) return null;
  return normalizePlpPhone(profile.whatsappName);
}
