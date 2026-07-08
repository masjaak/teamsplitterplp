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
  province?: string | null;
  cityOrRegency?: string | null;
};

export function getCanonicalMemberStatus(
  profile: MemberStatusProfile | null | undefined,
): MemberStatus {
  const status = profile?.memberStatus;
  if (status && (MEMBER_STATUSES as readonly string[]).includes(status)) {
    return status as MemberStatus;
  }
  return "pending_review";
}

export function canAccessMemberFeature(profile: MemberStatusProfile | null | undefined): boolean {
  return getCanonicalMemberStatus(profile) === "verified_member";
}

export function needsDomisili(profile: MemberStatusProfile | null | undefined): boolean {
  return !profile?.province?.trim() || !profile?.cityOrRegency?.trim();
}
