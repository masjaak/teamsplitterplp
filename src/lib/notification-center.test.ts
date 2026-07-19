import { describe, expect, it } from "vitest";
import {
  classifyNotificationPage,
  isSafeNotificationId,
  mergeNotificationItems,
  resolveNotificationAction,
  type NotificationListItem,
} from "./notification-center";

const item = (notificationId: string, createdAt = 1): NotificationListItem => ({
  notificationId,
  type: "system",
  title: `Notification ${notificationId}`,
  bodyPreview: "Body",
  priority: "normal",
  actionType: "none",
  actionReference: null,
  createdAt,
  readAt: null,
  expiresAt: null,
});

describe("Notification Inbox response lifecycle", () => {
  it("distinguishes loading, malformed, empty, ready, and complete", () => {
    expect(classifyNotificationPage(undefined)).toEqual({ state: "initial_loading" });
    expect(classifyNotificationPage({ page: [], isDone: false, continueCursor: null })).toEqual({
      state: "malformed",
    });
    expect(
      classifyNotificationPage({ page: [], isDone: true, continueCursor: "cursor-end" }),
    ).toMatchObject({ state: "genuine_empty" });
    expect(
      classifyNotificationPage({ page: [item("notification-valid-1")], isDone: false, continueCursor: "cursor-2" }),
    ).toMatchObject({ state: "ready" });
    expect(
      classifyNotificationPage({ page: [item("notification-valid-1")], isDone: true, continueCursor: "cursor-end" }),
    ).toMatchObject({ state: "complete" });
  });

  it("merges load-more pages without duplicate rows", () => {
    expect(
      mergeNotificationItems(
        [item("notification-valid-1", 3), item("notification-valid-2", 2)],
        [item("notification-valid-2", 2), item("notification-valid-3", 1)],
      ).map((row) => row.notificationId),
    ).toEqual(["notification-valid-1", "notification-valid-2", "notification-valid-3"]);
  });
});

describe("controlled notification actions", () => {
  it("maps only controlled internal destinations", () => {
    expect(resolveNotificationAction("open_room", "SEASON-8")).toEqual({
      label: "Buka Room",
      to: "/room/SEASON-8",
    });
    expect(resolveNotificationAction("open_event", null)).toEqual({
      label: "Lihat Event",
      to: "/upcoming-event",
    });
    expect(resolveNotificationAction("open_profile", null)).toEqual({
      label: "Buka Profil",
      to: "/profile",
    });
    expect(resolveNotificationAction("community_invite", null)).toBeNull();
    expect(resolveNotificationAction("open_room", "https://evil.example")).toBeNull();
  });

  it("accepts Convex-like ids and rejects path injection", () => {
    expect(isSafeNotificationId("jh76abcDEF_1234567890")).toBe(true);
    expect(isSafeNotificationId("../../admin")).toBe(false);
    expect(isSafeNotificationId("https://evil.example")).toBe(false);
  });
});
