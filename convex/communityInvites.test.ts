import { describe, expect, it } from "vitest";
import {
  campaignCanTransition,
  communityInviteDedupeKey,
  evaluateCommunityInviteRecipient,
  isValidCommunityInviteUrl,
  nextCommunityInviteBatch,
  resolveCampaignAvailability,
  resolveCommunityInviteGate,
  resolveRecipientSnapshot,
  setFirstTimestamp,
} from "./communityInvites";

const eligibleProfile = {
  _id: "profile_eligible",
  clerkUserId: "user_eligible",
  memberStatus: "needs_review",
  participationStatus: "active",
  moderationStatus: "normal",
  displayName: "Pak Eligible",
  whatsappName: "Pak Eligible",
  ingameNickname: "eligible",
  mobileLegendId: "123456789",
  mainRole: "Mid",
  currentRank: "Mythic",
  province: "DKI Jakarta",
  cityOrRegency: "Jakarta Selatan",
  reasonToJoin: "Mabar",
  cultureConsent: true,
};

describe("community invite campaign state machine", () => {
  it("allows only the explicit draft → ready → queued → sending lifecycle", () => {
    expect(campaignCanTransition("draft", "ready")).toBe(true);
    expect(campaignCanTransition("ready", "queued")).toBe(true);
    expect(campaignCanTransition("queued", "sending")).toBe(true);
    expect(campaignCanTransition("sending", "completed")).toBe(true);
    expect(campaignCanTransition("sending", "partial_failed")).toBe(true);
    expect(campaignCanTransition("completed", "sending")).toBe(false);
    expect(campaignCanTransition("cancelled", "queued")).toBe(false);
  });

  it("enforces the controlled-test and production blast gates", () => {
    expect(
      resolveCommunityInviteGate({
        mode: "controlled_test",
        allowedProfileIds: ["profile_eligible"],
        selectedProfileIds: ["profile_eligible"],
        recipientCount: 1,
        maximumRecipients: 50,
      }),
    ).toMatchObject({ allowed: true });
    expect(
      resolveCommunityInviteGate({
        mode: "controlled_test",
        allowedProfileIds: ["profile_eligible"],
        selectedProfileIds: ["profile_other"],
        recipientCount: 1,
        maximumRecipients: 50,
      }),
    ).toMatchObject({ allowed: false });
    expect(
      resolveCommunityInviteGate({
        mode: "production_enabled",
        allowedProfileIds: [],
        selectedProfileIds: [],
        recipientCount: 51,
        maximumRecipients: 50,
      }),
    ).toMatchObject({ allowed: false });
  });
});

describe("community invite recipients", () => {
  it("revalidates canonical Needs Review profiles instead of trusting client candidate ids", () => {
    expect(evaluateCommunityInviteRecipient(eligibleProfile)).toEqual({ status: "eligible" });
    expect(
      evaluateCommunityInviteRecipient({ ...eligibleProfile, clerkUserId: "" }),
    ).toEqual({ status: "skipped_missing_identity" });
    expect(
      evaluateCommunityInviteRecipient({ ...eligibleProfile, memberStatus: "verified_member" }),
    ).toEqual({ status: "skipped_ineligible", reason: "already_approved" });
    expect(
      evaluateCommunityInviteRecipient({ ...eligibleProfile, memberStatus: "rejected" }),
    ).toEqual({ status: "skipped_ineligible", reason: "rejected" });
    expect(
      evaluateCommunityInviteRecipient({ ...eligibleProfile, memberStatus: "banned" }),
    ).toEqual({ status: "skipped_ineligible", reason: "banned" });
    expect(
      evaluateCommunityInviteRecipient({ ...eligibleProfile, participationStatus: "paused" }),
    ).toEqual({ status: "skipped_ineligible", reason: "suspended" });

    const snapshot = resolveRecipientSnapshot({
      requestedProfileIds: ["profile_eligible", "profile_eligible", "profile_unknown"],
      profiles: [eligibleProfile],
      alreadyInvitedProfileIds: [],
    });
    expect(snapshot.eligible).toEqual(["profile_eligible"]);
    expect(snapshot.skipped).toEqual(
      expect.arrayContaining([{ profileId: "profile_unknown", reason: "missing_identity" }]),
    );
  });

  it("does not treat a previously invited member who already joined as eligible", () => {
    expect(
      evaluateCommunityInviteRecipient({
        ...eligibleProfile,
        alreadyJoinedCommunityGroup: "yes",
      }),
    ).toEqual({ status: "skipped_ineligible", reason: "already_joined" });
  });

  it("accounts for a production-shaped 112-recipient snapshot without truncation", () => {
    const profiles = Array.from({ length: 112 }, (_, index) => ({
      ...eligibleProfile,
      _id: `profile_${index}`,
      clerkUserId: `user_${index}`,
    }));
    const snapshot = resolveRecipientSnapshot({
      requestedProfileIds: profiles.map((profile) => profile._id),
      profiles,
      alreadyInvitedProfileIds: [],
    });

    expect(snapshot.eligible).toHaveLength(112);
    expect(snapshot.skipped).toHaveLength(0);
  });

  it("keeps previously invited and not-joined members available for explicit re-send", () => {
    const excluded = resolveRecipientSnapshot({
      requestedProfileIds: [eligibleProfile._id],
      profiles: [eligibleProfile],
      alreadyInvitedProfileIds: [eligibleProfile._id],
    });
    expect(excluded).toEqual({
      eligible: [],
      skipped: [{ profileId: eligibleProfile._id, reason: "already_invited" }],
    });

    const included = resolveRecipientSnapshot({
      requestedProfileIds: [eligibleProfile._id],
      profiles: [eligibleProfile],
      alreadyInvitedProfileIds: [],
    });
    expect(included.eligible).toEqual([eligibleProfile._id]);
  });

  it("uses one deterministic Inbox dedupe namespace and bounded batches", () => {
    expect(communityInviteDedupeKey("campaign_1", "user_eligible")).toBe(
      "community-invite:campaign_1:user_eligible",
    );
    expect(nextCommunityInviteBatch(["a", "b", "c"], 2)).toEqual(["a", "b"]);
  });
});

describe("community invite URL and access", () => {
  it("accepts only an exact WhatsApp group URL without redirect surface", () => {
    expect(isValidCommunityInviteUrl("https://chat.whatsapp.com/AbCdEf123456")).toBe(true);
    for (const url of [
      "http://chat.whatsapp.com/AbCdEf123456",
      "https://chat.whatsapp.com.evil.example/AbCdEf123456",
      "https://user:pass@chat.whatsapp.com/AbCdEf123456",
      "https://chat.whatsapp.com/AbCdEf123456?next=https://evil.example",
      "https://chat.whatsapp.com/AbCdEf123456#redirect",
      "https://wa.me/628123",
      "javascript:alert(1)",
    ]) {
      expect(isValidCommunityInviteUrl(url)).toBe(false);
    }
  });

  it("does not reveal a cancelled, expired, approved, or cross-user invite", () => {
    expect(
      resolveCampaignAvailability({
        campaignStatus: "completed",
        expiresAt: 2_000,
        now: 1_000,
        isOwner: true,
        recipientEligible: true,
      }),
    ).toBe("active");
    expect(
      resolveCampaignAvailability({
        campaignStatus: "cancelled",
        expiresAt: undefined,
        now: 1_000,
        isOwner: true,
        recipientEligible: true,
      }),
    ).toBe("cancelled");
    expect(
      resolveCampaignAvailability({
        campaignStatus: "completed",
        expiresAt: 1_000,
        now: 1_000,
        isOwner: true,
        recipientEligible: true,
      }),
    ).toBe("expired");
    expect(
      resolveCampaignAvailability({
        campaignStatus: "completed",
        expiresAt: undefined,
        now: 1_000,
        isOwner: false,
        recipientEligible: true,
      }),
    ).toBe("unavailable");
  });

  it("tracks first open and CTA click idempotently without implying approval", () => {
    expect(setFirstTimestamp(undefined, 123)).toBe(123);
    expect(setFirstTimestamp(100, 123)).toBe(100);
  });
});
