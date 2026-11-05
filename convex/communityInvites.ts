/// <reference lib="dom" />

import { getMissingMemberVerificationFields, type MemberStatusProfile } from "../src/lib/member-status";

export const COMMUNITY_INVITE_CAMPAIGN_STATES = [
  "draft",
  "ready",
  "queued",
  "sending",
  "completed",
  "partial_failed",
  "cancelled",
  "expired",
] as const;

export type CommunityInviteCampaignState = (typeof COMMUNITY_INVITE_CAMPAIGN_STATES)[number];
export type CommunityInviteGateMode = "disabled" | "controlled_test" | "production_enabled";
export type CommunityInviteRecipientPolicy = "controlled_allowlist" | "admin_selected";
export const DEFAULT_COMMUNITY_INVITE_MAX_RECIPIENTS = 500;
export const MAX_COMMUNITY_INVITE_RECIPIENTS = 500;

export function normalizeCommunityInviteMaxRecipients(value: number | undefined) {
  const maximum = value ?? DEFAULT_COMMUNITY_INVITE_MAX_RECIPIENTS;
  return Number.isSafeInteger(maximum) &&
    maximum > 0 &&
    maximum <= MAX_COMMUNITY_INVITE_RECIPIENTS
    ? maximum
    : DEFAULT_COMMUNITY_INVITE_MAX_RECIPIENTS;
}

export function normalizeCommunityInviteSettings(
  settings:
    | {
        mode?: CommunityInviteGateMode;
        recipientPolicy?: CommunityInviteRecipientPolicy;
        controlledProfileIds?: Array<string | { toString(): string }>;
        maxRecipients?: number;
      }
    | null
    | undefined,
) {
  return {
    mode: settings?.mode === "disabled" ? ("disabled" as const) : ("controlled_test" as const),
    recipientPolicy:
      settings?.recipientPolicy === "controlled_allowlist"
        ? ("controlled_allowlist" as const)
        : ("admin_selected" as const),
    controlledProfileIds: (settings?.controlledProfileIds ?? []).map(String),
    maxRecipients: normalizeCommunityInviteMaxRecipients(settings?.maxRecipients),
    productionEnabled: false as const,
  };
}

const campaignTransitions: Record<
  CommunityInviteCampaignState,
  readonly CommunityInviteCampaignState[]
> = {
  draft: ["ready", "cancelled", "expired"],
  ready: ["draft", "queued", "cancelled", "expired"],
  queued: ["sending", "cancelled", "expired"],
  sending: ["completed", "partial_failed", "cancelled", "expired"],
  completed: ["expired"],
  partial_failed: ["queued", "cancelled", "expired"],
  cancelled: [],
  expired: [],
};

export function campaignCanTransition(
  from: CommunityInviteCampaignState,
  to: CommunityInviteCampaignState,
) {
  return campaignTransitions[from].includes(to);
}

export function isValidCommunityInviteUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    const code = url.pathname.slice(1);
    return (
      url.protocol === "https:" &&
      url.hostname === "chat.whatsapp.com" &&
      url.port === "" &&
      url.username === "" &&
      url.password === "" &&
      url.search === "" &&
      url.hash === "" &&
      /^[A-Za-z0-9]+$/.test(code) &&
      !code.includes("/")
    );
  } catch {
    return false;
  }
}

export function maskCommunityInviteUrl(value: string) {
  try {
    const url = new URL(value);
    const code = url.pathname.slice(1);
    return `https://chat.whatsapp.com/${code.slice(0, 4)}…${code.slice(-3)}`;
  } catch {
    return "Tautan tidak valid";
  }
}

type CommunityInviteProfile = MemberStatusProfile & {
  _id?: string;
  participationStatus?: string | null;
  moderationStatus?: string | null;
  alreadyJoinedCommunityGroup?: string | null;
};

export type CommunityInviteSkipReason =
  | "missing_identity"
  | "already_approved"
  | "rejected"
  | "banned"
  | "suspended"
  | "not_needs_review"
  | "incomplete_profile"
  | "deactivated"
  | "already_invited"
  | "already_joined";

export type CommunityInviteRecipientDecision =
  | { status: "eligible" }
  | { status: "skipped_missing_identity" }
  | { status: "skipped_ineligible"; reason: CommunityInviteSkipReason };

export function evaluateCommunityInviteRecipient(
  profile: CommunityInviteProfile | null | undefined,
): CommunityInviteRecipientDecision {
  if (!profile?.clerkUserId?.trim()) return { status: "skipped_missing_identity" };
  if (profile.membershipDeactivatedAt) return { status: "skipped_ineligible", reason: "deactivated" };
  if (profile.memberStatus === "verified_member") {
    return { status: "skipped_ineligible", reason: "already_approved" };
  }
  if (profile.memberStatus === "rejected") {
    return { status: "skipped_ineligible", reason: "rejected" };
  }
  if (profile.memberStatus === "banned" || profile.moderationStatus === "blocked") {
    return { status: "skipped_ineligible", reason: "banned" };
  }
  if (profile.participationStatus !== "active" || profile.moderationStatus === "security_review") {
    return { status: "skipped_ineligible", reason: "suspended" };
  }
  if (profile.alreadyJoinedCommunityGroup === "yes") {
    return { status: "skipped_ineligible", reason: "already_joined" };
  }
  if (profile.memberStatus !== "needs_review") {
    return { status: "skipped_ineligible", reason: "not_needs_review" };
  }
  if (getMissingMemberVerificationFields(profile).length > 0) {
    return { status: "skipped_ineligible", reason: "incomplete_profile" };
  }
  return { status: "eligible" };
}

export function resolveRecipientSnapshot({
  requestedProfileIds,
  profiles,
  alreadyInvitedProfileIds,
}: {
  requestedProfileIds: string[];
  profiles: Array<CommunityInviteProfile & { _id: string }>;
  alreadyInvitedProfileIds: string[];
}) {
  const byId = new Map(profiles.map((profile) => [profile._id, profile]));
  const invited = new Set(alreadyInvitedProfileIds);
  const requested = [...new Set(requestedProfileIds)];
  const eligible: string[] = [];
  const skipped: Array<{ profileId: string; reason: CommunityInviteSkipReason }> = [];
  for (const profileId of requested) {
    const profile = byId.get(profileId);
    if (!profile) {
      skipped.push({ profileId, reason: "missing_identity" });
      continue;
    }
    if (invited.has(profileId)) {
      skipped.push({ profileId, reason: "already_invited" });
      continue;
    }
    const decision = evaluateCommunityInviteRecipient(profile);
    if (decision.status === "eligible") eligible.push(profileId);
    else {
      skipped.push({
        profileId,
        reason: decision.status === "skipped_missing_identity" ? "missing_identity" : decision.reason,
      });
    }
  }
  return { eligible, skipped };
}

export function communityInviteDedupeKey(campaignId: string, clerkUserId: string) {
  return `community-invite:${campaignId}:${clerkUserId}`;
}

export function nextCommunityInviteBatch<T>(recipients: readonly T[], batchSize: number) {
  return recipients.slice(0, Math.max(1, Math.floor(batchSize)));
}

export function resolveCommunityInviteGate({
  mode,
  recipientPolicy = "controlled_allowlist",
  allowedProfileIds,
  selectedProfileIds,
  recipientCount,
  maximumRecipients,
}: {
  mode: CommunityInviteGateMode;
  recipientPolicy?: CommunityInviteRecipientPolicy;
  allowedProfileIds: string[];
  selectedProfileIds: string[];
  recipientCount: number;
  maximumRecipients: number;
}) {
  if (mode !== "controlled_test") return { allowed: false as const, reason: "disabled" as const };
  if (recipientCount < 1) return { allowed: false as const, reason: "empty" as const };
  if (recipientCount > maximumRecipients) return { allowed: false as const, reason: "limit" as const };
  if (recipientPolicy === "admin_selected") {
    if (selectedProfileIds.length !== recipientCount || selectedProfileIds.length === 0) {
      return { allowed: false as const, reason: "admin_selection_required" as const };
    }
  }
  if (mode === "controlled_test" && recipientPolicy === "controlled_allowlist") {
    const allowed = new Set(allowedProfileIds);
    if (
      selectedProfileIds.length !== recipientCount ||
      selectedProfileIds.length === 0 ||
      selectedProfileIds.some((id) => !allowed.has(id))
    ) {
      return { allowed: false as const, reason: "controlled_allowlist" as const };
    }
  }
  return { allowed: true as const };
}

export type CommunityInviteAvailability = "active" | "cancelled" | "expired" | "unavailable";

export function resolveCampaignAvailability({
  campaignStatus,
  expiresAt,
  now,
  isOwner,
  recipientEligible,
}: {
  campaignStatus: CommunityInviteCampaignState;
  expiresAt: number | undefined;
  now: number;
  isOwner: boolean;
  recipientEligible: boolean;
}): CommunityInviteAvailability {
  if (!isOwner || !recipientEligible) return "unavailable";
  if (campaignStatus === "cancelled") return "cancelled";
  if (campaignStatus === "expired" || (expiresAt !== undefined && expiresAt <= now)) return "expired";
  if (campaignStatus !== "queued" && campaignStatus !== "sending" && campaignStatus !== "completed") {
    return "unavailable";
  }
  return "active";
}

export function setFirstTimestamp(existing: number | undefined, now: number) {
  return existing ?? now;
}
