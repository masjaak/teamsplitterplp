export const MEMBER_STATUSES = [
  "pending_review",
  "verified_member",
  "needs_review",
  "rejected",
  "banned",
] as const;

export type MemberStatus = (typeof MEMBER_STATUSES)[number];

export type MemberStatusProfile = {
  memberStatus?: string | null;
  clerkUserId?: string | null;
  whatsappName?: string | null;
  ingameNickname?: string | null;
  mobileLegendId?: string | null;
  mainRole?: string | null;
  currentRank?: string | null;
  participationStatus?: string | null;
  moderationStatus?: string | null;
  province?: string | null;
  cityOrRegency?: string | null;
};

const TRUSTED_PROFILE_ROLES = ["EXP", "Mid", "Jungle", "Gold", "Roam"] as const;
const TRUSTED_PROFILE_RANKS = [
  "Warrior",
  "Elite",
  "Master",
  "Grandmaster",
  "Epic",
  "Legend",
  "Mythic",
  "Mythical Honor",
  "Mythical Glory",
  "Mythical Immortal",
] as const;

export function getCanonicalMemberStatus(
  profile: MemberStatusProfile | null | undefined,
): MemberStatus {
  const status = profile?.memberStatus;
  if (status && (MEMBER_STATUSES as readonly string[]).includes(status)) {
    return status as MemberStatus;
  }
  return "pending_review";
}

export function isLegacyVerifiedProfile(profile: MemberStatusProfile | null | undefined): boolean {
  if (!profile || profile.memberStatus) return false;
  if (profile.moderationStatus === "blocked") return false;
  if (profile.participationStatus !== "active") return false;
  const required = [
    profile.clerkUserId,
    profile.whatsappName,
    profile.ingameNickname,
    profile.mobileLegendId,
    profile.mainRole,
    profile.currentRank,
  ];
  if (!required.every((value) => typeof value === "string" && value.trim().length > 0)) {
    return false;
  }
  if (!(TRUSTED_PROFILE_ROLES as readonly string[]).includes(profile.mainRole!)) return false;
  if (!(TRUSTED_PROFILE_RANKS as readonly string[]).includes(profile.currentRank!)) return false;
  return true;
}

export function canAccessMemberFeature(profile: MemberStatusProfile | null | undefined): boolean {
  if (profile?.moderationStatus === "blocked") return false;
  if (getCanonicalMemberStatus(profile) === "verified_member") return true;
  // TODO: Remove legacy fallback after production bulkVerifyExistingProfiles
  // has been executed and all valid profiles have memberStatus.
  return isLegacyVerifiedProfile(profile);
}

export function needsDomisili(profile: MemberStatusProfile | null | undefined): boolean {
  return !profile?.province?.trim() || !profile?.cityOrRegency?.trim();
}
