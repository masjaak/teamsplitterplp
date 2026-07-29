import { describe, expect, it } from "vitest";
import { computeAnnouncementAudienceStats } from "./push";

function profile(clerkUserId: string, opts: { participationStatus?: string } = {}) {
  return {
    clerkUserId,
    participationStatus: opts.participationStatus ?? "active",
    memberStatus: "verified_member",
    allowNotifications: true,
  };
}

function subscription(clerkUserId: string, endpoint: string, opts: { isActive?: boolean } = {}) {
  return {
    clerkUserId,
    endpoint,
    isActive: opts.isActive,
  };
}

describe("announcement audience push counts", () => {
  it("counts one eligible member with one active subscription", () => {
    const stats = computeAnnouncementAudienceStats({
      profiles: [profile("user_1")],
      subscriptions: [subscription("user_1", "https://push.example/a")],
    });

    expect(stats.totalProfiles).toBe(1);
    expect(stats.pushActiveMembers).toBe(1);
    expect(stats.activePushDevices).toBe(1);
    expect(stats.pushUsers).toBe(1);
    expect(stats.pushSubscribers).toBe(1);
  });

  it("counts multiple active devices for one member without inflating active members", () => {
    const stats = computeAnnouncementAudienceStats({
      profiles: [profile("user_1")],
      subscriptions: [
        subscription("user_1", "https://push.example/a"),
        subscription("user_1", "https://push.example/b"),
        subscription("user_1", "https://push.example/c"),
      ],
    });

    expect(stats.totalProfiles).toBe(1);
    expect(stats.pushActiveMembers).toBe(1);
    expect(stats.activePushDevices).toBe(3);
  });

  it("dedupes duplicate endpoint rows", () => {
    const stats = computeAnnouncementAudienceStats({
      profiles: [profile("user_1")],
      subscriptions: [
        subscription("user_1", "https://push.example/a"),
        subscription("user_1", " https://push.example/a "),
      ],
    });

    expect(stats.pushActiveMembers).toBe(1);
    expect(stats.activePushDevices).toBe(1);
  });

  it("excludes orphan subscriptions without an eligible current member", () => {
    const stats = computeAnnouncementAudienceStats({
      profiles: [profile("user_1")],
      subscriptions: [
        subscription("user_1", "https://push.example/a"),
        subscription("missing_user", "https://push.example/orphan"),
      ],
    });

    expect(stats.pushActiveMembers).toBe(1);
    expect(stats.activePushDevices).toBe(1);
  });

  it("excludes inactive and invalid subscriptions", () => {
    const stats = computeAnnouncementAudienceStats({
      profiles: [profile("user_1"), profile("paused_user", { participationStatus: "paused" })],
      subscriptions: [
        subscription("user_1", "https://push.example/a", { isActive: false }),
        subscription("user_1", ""),
        subscription("paused_user", "https://push.example/paused"),
      ],
    });

    expect(stats.totalProfiles).toBe(2);
    expect(stats.activeMembers).toBe(1);
    expect(stats.pushActiveMembers).toBe(0);
    expect(stats.activePushDevices).toBe(0);
  });
});
