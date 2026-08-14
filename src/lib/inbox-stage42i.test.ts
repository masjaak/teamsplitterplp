import { describe, expect, it } from "vitest";
import {
  classifyNotificationPage,
  parseNotificationAction,
  parseNotificationAttachments,
  resolveInboxLifecycle,
  resolveNotificationDetailState,
  type NotificationListItem,
  type NotificationPage,
} from "./notification-center";

const item: NotificationListItem = {
  notificationId: "jh76abcDEF_1234567890",
  type: "system",
  title: "Inbox",
  bodyPreview: "Pesan",
  priority: "normal",
  actionType: "none",
  actionReference: null,
  createdAt: 1,
  readAt: null,
  expiresAt: null,
};

const page: NotificationPage = {
  page: [item],
  isDone: true,
  continueCursor: "",
};

describe("Inbox Stage 4.2I reliability state machine", () => {
  it.each([
    [
      "initial_loading",
      {
        clerkLoaded: false,
        userPresent: false,
        convexAuthLoading: true,
        convexAuthenticated: false,
        isWebSocketConnected: false,
        hasEverConnected: false,
        page: undefined,
      },
    ],
    [
      "unauthenticated",
      {
        clerkLoaded: true,
        userPresent: false,
        convexAuthLoading: false,
        convexAuthenticated: false,
        isWebSocketConnected: true,
        hasEverConnected: true,
        page: undefined,
      },
    ],
    [
      "refreshing",
      {
        clerkLoaded: true,
        userPresent: true,
        convexAuthLoading: true,
        convexAuthenticated: false,
        isWebSocketConnected: true,
        hasEverConnected: true,
        page,
      },
    ],
    [
      "reconnecting",
      {
        clerkLoaded: true,
        userPresent: true,
        convexAuthLoading: false,
        convexAuthenticated: true,
        isWebSocketConnected: false,
        hasEverConnected: true,
        page,
      },
    ],
    [
      "ready",
      {
        clerkLoaded: true,
        userPresent: true,
        convexAuthLoading: false,
        convexAuthenticated: true,
        isWebSocketConnected: true,
        hasEverConnected: true,
        page,
      },
    ],
    [
      "recoverable_error",
      {
        clerkLoaded: true,
        userPresent: true,
        convexAuthLoading: false,
        convexAuthenticated: true,
        isWebSocketConnected: true,
        hasEverConnected: true,
        page: undefined,
        malformed: true,
      },
    ],
    [
      "empty",
      {
        clerkLoaded: true,
        userPresent: true,
        convexAuthLoading: false,
        convexAuthenticated: true,
        isWebSocketConnected: true,
        hasEverConnected: true,
        page: { ...page, page: [] },
      },
    ],
  ])("enters %s deterministically", (expected, input) => {
    expect(resolveInboxLifecycle(input)).toBe(expected);
  });

  it("does not authorize an owner query during Convex auth refresh", () => {
    expect(
      resolveInboxLifecycle({
        clerkLoaded: true,
        userPresent: true,
        convexAuthLoading: true,
        convexAuthenticated: false,
        isWebSocketConnected: true,
        hasEverConnected: true,
        page,
      }),
    ).toBe("refreshing");
  });

  it("isolates one malformed row instead of rejecting the whole page", () => {
    const result = classifyNotificationPage({
      ...page,
      page: [item, { ...item, notificationId: "bad", actionType: "future_action" }],
    });
    expect(result).toMatchObject({
      state: "complete",
      data: { page: [item] },
      invalidRowCount: 1,
    });
  });
});

describe("Inbox Stage 4.2I detail lifecycle", () => {
  it.each([
    [undefined, "initial_loading"],
    [{ state: "not_found" }, "not_found"],
    [{ state: "expired" }, "expired"],
    [{ state: "blocked" }, "blocked"],
    [{ state: "ready", notification: { notificationId: item.notificationId } }, "ready"],
  ])("maps detail %j to %s", (value, expected) => {
    expect(resolveNotificationDetailState(value)).toBe(expected);
  });
});

describe("Inbox Stage 4.2I safe action contract", () => {
  it("accepts only allowlisted internal routes for the effective access tier", () => {
    expect(
      parseNotificationAction(
        { kind: "internal_route", label: "Profil", target: "/profile" },
        "pending_review",
      ),
    ).toMatchObject({ kind: "internal_route", target: "/profile" });
    expect(
      parseNotificationAction(
        { kind: "internal_route", label: "Room", target: "/room/ABC" },
        "pending_review",
      ),
    ).toBeNull();
    expect(
      parseNotificationAction(
        { kind: "internal_route", label: "Room", target: "/room/ABC" },
        "verified_member",
      ),
    ).toMatchObject({ kind: "internal_route", target: "/room/ABC" });
  });

  it("allows only Member Verification for admin operational CTAs", () => {
    expect(
      parseNotificationAction(
        {
          kind: "internal_route",
          label: "Review Claim",
          target: "/admin/member-verification?section=needs&view=claims",
        },
        "admin",
      ),
    ).toMatchObject({ target: "/admin/member-verification?section=needs&view=claims" });
    expect(
      parseNotificationAction(
        { kind: "internal_route", label: "Dashboard", target: "/admin" },
        "admin",
      ),
    ).toBeNull();
  });

  it.each(["http://example.com", "javascript:alert(1)", "data:text/html,x", "file:///tmp/x"])(
    "rejects blocked external protocol %s",
    (target) => {
      expect(
        parseNotificationAction(
          { kind: "external_https", label: "Buka", target },
          "verified_member",
        ),
      ).toBeNull();
    },
  );

  it("rejects credentials and exposes only a safe HTTPS hostname", () => {
    expect(
      parseNotificationAction(
        {
          kind: "external_https",
          label: "Buka",
          target: "https://user:pass@example.com/private",
        },
        "verified_member",
      ),
    ).toBeNull();
    expect(
      parseNotificationAction(
        { kind: "external_https", label: "Buka", target: "https://docs.example.com/path" },
        "verified_member",
      ),
    ).toMatchObject({ hostname: "docs.example.com" });
  });

  it("treats unknown and malformed actions as unavailable", () => {
    expect(
      parseNotificationAction(
        { kind: "future_action", target: "https://example.com" },
        "verified_member",
      ),
    ).toBeNull();
    expect(
      parseNotificationAction({ kind: "secure_attachment", attachmentIndex: 9 }, "verified_member"),
    ).toBeNull();
  });
});

describe("Inbox Stage 4.2I attachment contract", () => {
  it("keeps valid attachments and isolates malformed or unknown entries", () => {
    expect(
      parseNotificationAttachments([
        {
          kind: "external_link",
          label: "Dokumen",
          target: "https://docs.example.com/file",
          filename: "a-very-long-filename-that-must-wrap.pdf",
        },
        { kind: "future_attachment", label: "Unknown" },
        { kind: "external_link", label: "Unsafe", target: "javascript:alert(1)" },
      ]),
    ).toEqual([
      expect.objectContaining({
        kind: "external_link",
        label: "Dokumen",
        hostname: "docs.example.com",
      }),
      expect.objectContaining({ kind: "unavailable", label: "Unknown", unavailable: true }),
      expect.objectContaining({ kind: "unavailable", label: "Unsafe", unavailable: true }),
    ]);
  });

  it("marks an expired attachment unavailable", () => {
    expect(
      parseNotificationAttachments(
        [{ kind: "secure_file", label: "Bukti", attachmentIndex: 0, expiresAt: 999 }],
        1_000,
      ),
    ).toEqual([expect.objectContaining({ unavailable: true })]);
  });
});
