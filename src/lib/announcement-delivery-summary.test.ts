import { describe, expect, it } from "vitest";
import { summarizeAnnouncementDelivery } from "./announcement-delivery-summary";

describe("announcement delivery summary", () => {
  it("keeps Inbox, profile, and device counts separate", () => {
    expect(
      summarizeAnnouncementDelivery({
        inboxRecipients: [
          { pushDeliveryStatus: "sent", pushSubscriptionsFound: 2 },
          { pushDeliveryStatus: "no_subscription", pushSubscriptionsFound: 0 },
        ],
        deviceDeliveries: [
          { status: "sent", attemptCount: 1 },
          { status: "failed", failureCategory: "server_error", attemptCount: 3 },
        ],
      }),
    ).toEqual({
      inboxRecipientCount: 2,
      pushReadyMemberCount: 1,
      profilesWithoutSubscription: 1,
      deviceAttemptCount: 2,
      sentCount: 1,
      invalidEndpointCount: 0,
      temporaryFailureCount: 1,
      configIncidentCount: 0,
      permanentFailureCount: 0,
      retryCount: 2,
      operationState: "partial_failed",
    });
  });

  it("does not classify no-subscription as a technical failure", () => {
    const summary = summarizeAnnouncementDelivery({
      inboxRecipients: [{ pushDeliveryStatus: "no_subscription", pushSubscriptionsFound: 0 }],
      deviceDeliveries: [],
    });
    expect(summary.profilesWithoutSubscription).toBe(1);
    expect(summary.temporaryFailureCount).toBe(0);
    expect(summary.permanentFailureCount).toBe(0);
    expect(summary.operationState).toBe("completed");
  });

  it("distinguishes invalid endpoints, VAPID incidents, and pending retries", () => {
    const summary = summarizeAnnouncementDelivery({
      inboxRecipients: [{ pushDeliveryStatus: "queued", pushSubscriptionsFound: 3 }],
      deviceDeliveries: [
        {
          status: "subscription_expired",
          failureCategory: "subscription_expired",
          attemptCount: 1,
        },
        { status: "failed", failureCategory: "vapid_auth", attemptCount: 1 },
        {
          status: "failed",
          failureCategory: "rate_limited",
          attemptCount: 2,
          nextRetryAt: 2_000,
        },
      ],
      now: 1_000,
    });
    expect(summary).toMatchObject({
      invalidEndpointCount: 1,
      configIncidentCount: 1,
      temporaryFailureCount: 1,
      operationState: "retrying",
    });
  });
});
