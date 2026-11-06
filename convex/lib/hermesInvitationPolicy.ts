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

export function invitationPhoneIsUnique(phone: string, profiles: Array<Pick<Doc<"profiles">, "whatsappName">>) {
  if (profiles.length > 5_000) return false;
  let matches = 0;
  const unresolvedDigits = new Set<string>();
  for (const profile of profiles) {
    const normalized = normalizePlpPhone(profile.whatsappName);
    if (normalized === phone) matches += 1;
    else if (!normalized) {
      const digits = String(profile.whatsappName ?? "").replace(/\D/g, "");
      if (digits) unresolvedDigits.add(digits);
    }
  }
  return matches === 1
    && !unresolvedDigits.has(phone)
    && !unresolvedDigits.has(`0${phone.slice(2)}`);
}
