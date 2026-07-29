import { describe, expect, it } from "vitest";
import { buildExistingPushSubscriptionPatch } from "./push";

describe("push subscription endpoint upsert patch", () => {
  it("updates an existing endpoint for the same user", () => {
    const patch = buildExistingPushSubscriptionPatch({
      existing: {
        clerkUserId: "user_1",
        deviceLabel: "Old Device",
        userAgent: "old ua",
        environment: "production",
      },
      clerkUserId: "user_1",
      p256dh: "new-p256dh",
      auth: "new-auth",
      platform: "android",
      vapidKeyVersion: "vapid:current-key",
      now: 1234,
    });

    expect(patch).toMatchObject({
      clerkUserId: "user_1",
      p256dh: "new-p256dh",
      auth: "new-auth",
      deviceLabel: "Old Device",
      userAgent: "old ua",
      platform: "android",
      environment: "production",
      vapidKeyVersion: "vapid:current-key",
      isActive: true,
      lastSeenAt: 1234,
      updatedAt: 1234,
    });
    expect("previousClerkUserId" in patch).toBe(false);
  });

  it("reassigns an existing endpoint to the current logged-in user", () => {
    const patch = buildExistingPushSubscriptionPatch({
      existing: {
        clerkUserId: "admin_user",
        deviceLabel: "Admin Browser",
        userAgent: "old ua",
        platform: "macos",
        environment: "staging",
      },
      clerkUserId: "member_user",
      p256dh: "member-p256dh",
      auth: "member-auth",
      deviceLabel: "Member Browser",
      userAgent: "new ua",
      environment: "production",
      vapidKeyVersion: "vapid:current-key",
      now: 5678,
    });

    expect(patch).toMatchObject({
      clerkUserId: "member_user",
      previousClerkUserId: "admin_user",
      p256dh: "member-p256dh",
      auth: "member-auth",
      deviceLabel: "Member Browser",
      userAgent: "new ua",
      platform: "macos",
      environment: "production",
      vapidKeyVersion: "vapid:current-key",
      isActive: true,
      lastSeenAt: 5678,
      updatedAt: 5678,
    });
  });
});
