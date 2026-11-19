export const MEMBER_STATUSES = [
  "pending_review",
  "verified_member",
  "needs_review",
  "rejected",
  "banned",
] as const;

export type MemberStatus = (typeof MEMBER_STATUSES)[number];
export type MemberVerificationState = MemberStatus | "needs_update";
export type EffectiveAccessTier =
  | "anonymous"
  | "pending_review"
  | "verified_member"
  | "admin"
  | "blocked";

export type MemberStatusProfile = {
  memberStatus?: string | null;
  clerkUserId?: string | null;
  displayName?: string | null;
  whatsappName?: string | null;
  ingameNickname?: string | null;
  ingameNicknameDisplay?: string | null;
  mobileLegendId?: string | null;
  mlbbId?: string | null;
  mlbbServerId?: string | null;
  mainRole?: string | null;
  currentRank?: string | null;
  participationStatus?: string | null;
  moderationStatus?: string | null;
  membershipDeactivatedAt?: number | null;
  membershipDeletedAt?: number | null;
  province?: string | null;
  cityOrRegency?: string | null;
  reasonToJoin?: string | null;
  cultureConsent?: boolean | null;
  createdAt?: number | null;
  updatedAt?: number | null;
  submittedAt?: number | null;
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

function hasText(value: string | null | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

function storedMemberStatus(
  profile: MemberStatusProfile | null | undefined,
): MemberStatus | null {
  const status = profile?.memberStatus;
  if (status && (MEMBER_STATUSES as readonly string[]).includes(status)) {
    return status as MemberStatus;
  }
  return null;
}

function hasVerificationSubmissionSignals(
  profile: MemberStatusProfile | null | undefined,
): boolean {
  const createdAt = profile?.createdAt ?? 0;
  const updatedAt = profile?.updatedAt ?? createdAt;
  return (
    updatedAt > createdAt ||
    hasText(profile?.province) ||
    hasText(profile?.cityOrRegency) ||
    hasText(profile?.reasonToJoin) ||
    profile?.cultureConsent === true ||
    (profile?.submittedAt ?? 0) > 0
  );
}

export function getCanonicalMemberStatus(
  profile: MemberStatusProfile | null | undefined,
): MemberVerificationState {
  const status = storedMemberStatus(profile);
  if (profile?.moderationStatus === "blocked" || status === "banned") {
    return "banned";
  }
  if (
    status === "pending_review" &&
    (getMissingMemberVerificationFields(profile).length > 0 || !(profile?.submittedAt ?? 0))
  ) {
    return "needs_update";
  }
  if (status) {
    return status;
  }
  if (hasVerificationSubmissionSignals(profile)) {
    return "needs_update";
  }
  return "needs_update";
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
  if (profile?.moderationStatus === "blocked" || profile?.membershipDeactivatedAt || profile?.membershipDeletedAt) return false;
  return storedMemberStatus(profile) === "verified_member";
}

export function getEffectiveAccessTier(
  profile: MemberStatusProfile | null | undefined,
  isAdmin = false,
): EffectiveAccessTier {
  if (!profile) return "anonymous";
  if (
    profile.moderationStatus === "blocked" ||
    profile.moderationStatus === "security_review" ||
    profile.memberStatus === "rejected" ||
    profile.memberStatus === "banned" ||
    Boolean(profile.membershipDeactivatedAt) ||
    Boolean(profile.membershipDeletedAt)
  ) {
    return "blocked";
  }
  if (isAdmin) return "admin";
  if (profile.memberStatus === "verified_member") return "verified_member";
  return "pending_review";
}

export function needsDomisili(profile: MemberStatusProfile | null | undefined): boolean {
  return !profile?.province?.trim() || !profile?.cityOrRegency?.trim();
}

export function getMissingMemberVerificationFields(
  profile: MemberStatusProfile | null | undefined,
): string[] {
  if (!profile) {
    return [
      "Display name",
      "Nomor WhatsApp Grup",
      "Nickname MLBB",
      "ID MLBB",
      "Role",
      "Rank",
      "Provinsi",
      "Kota/Kabupaten",
      "Alasan join",
      "Consent kultur PLP",
    ];
  }

  const missing: string[] = [];
  if (!profile.displayName?.trim()) missing.push("Display name");
  if (!profile.whatsappName?.trim()) missing.push("Nomor WhatsApp Grup");
  if (!profile.ingameNicknameDisplay?.trim() && !profile.ingameNickname?.trim()) {
    missing.push("Nickname MLBB");
  }
  if (!profile.mobileLegendId?.trim() && !profile.mlbbId?.trim()) missing.push("ID MLBB");
  if (!profile.mainRole?.trim()) missing.push("Role");
  if (!profile.currentRank?.trim()) missing.push("Rank");
  if (!profile.province?.trim()) missing.push("Provinsi");
  if (!profile.cityOrRegency?.trim()) missing.push("Kota/Kabupaten");
  if (!profile.reasonToJoin?.trim()) missing.push("Alasan join");
  if (profile.cultureConsent !== true) missing.push("Consent kultur PLP");
  return missing;
}
