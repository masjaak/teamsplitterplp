import { hasUnsafeControlCharacter } from "./internal-announcement-route";

export type NotificationType =
  | "system"
  | "announcement"
  | "verification"
  | "event"
  | "room"
  | "community_invite";

export type NotificationActionType =
  | "none"
  | "open_inbox"
  | "open_room"
  | "open_event"
  | "open_profile"
  | "community_invite";

export type NotificationListItem = {
  notificationId: string;
  type: NotificationType;
  title: string;
  bodyPreview: string;
  priority: "normal" | "high";
  actionType: NotificationActionType;
  actionReference: string | null;
  createdAt: number;
  readAt: number | null;
  expiresAt: number | null;
};

export type NotificationPage = {
  page: NotificationListItem[];
  isDone: boolean;
  continueCursor: string;
};

export type NotificationPageState =
  | { state: "initial_loading" }
  | { state: "malformed" }
  | { state: "genuine_empty"; data: NotificationPage; invalidRowCount?: number }
  | { state: "ready"; data: NotificationPage; invalidRowCount?: number }
  | { state: "complete"; data: NotificationPage; invalidRowCount?: number };

const notificationTypes = new Set<NotificationType>([
  "system",
  "announcement",
  "verification",
  "event",
  "room",
  "community_invite",
]);
const actionTypes = new Set<NotificationActionType>([
  "none",
  "open_inbox",
  "open_room",
  "open_event",
  "open_profile",
  "community_invite",
]);

function isListItem(value: unknown): value is NotificationListItem {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<NotificationListItem>;
  return (
    typeof row.notificationId === "string" &&
    typeof row.title === "string" &&
    typeof row.bodyPreview === "string" &&
    typeof row.createdAt === "number" &&
    notificationTypes.has(row.type as NotificationType) &&
    actionTypes.has(row.actionType as NotificationActionType) &&
    (row.priority === "normal" || row.priority === "high")
  );
}

export function classifyNotificationPage(value: unknown): NotificationPageState {
  if (value === undefined) return { state: "initial_loading" };
  if (!value || typeof value !== "object") return { state: "malformed" };
  const page = value as Partial<NotificationPage>;
  if (
    !Array.isArray(page.page) ||
    typeof page.isDone !== "boolean" ||
    typeof page.continueCursor !== "string"
  ) {
    return { state: "malformed" };
  }
  const validRows = page.page.filter(isListItem);
  const invalidRowCount = page.page.length - validRows.length;
  const data: NotificationPage = {
    page: validRows,
    isDone: page.isDone,
    continueCursor: page.continueCursor,
  };
  if (data.page.length === 0 && data.isDone) return { state: "genuine_empty", data };
  return {
    state: data.isDone ? "complete" : "ready",
    data,
    ...(invalidRowCount ? { invalidRowCount } : {}),
  };
}

export function mergeNotificationItems(
  current: NotificationListItem[],
  next: NotificationListItem[],
) {
  const seen = new Set(current.map((row) => row.notificationId));
  return current.concat(next.filter((row) => !seen.has(row.notificationId)));
}

const safeReference = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;

export function resolveNotificationAction(
  actionType: NotificationActionType,
  actionReference: string | null,
): { label: string; to: string } | null {
  if (actionType === "open_room") {
    if (!actionReference || !safeReference.test(actionReference)) return null;
    return { label: "Buka Room", to: `/room/${encodeURIComponent(actionReference)}` };
  }
  if (actionType === "open_event") return { label: "Lihat Event", to: "/upcoming-event" };
  if (actionType === "open_profile") return { label: "Buka Profil", to: "/profile" };
  return null;
}

export function isSafeNotificationId(value: string) {
  return /^[A-Za-z0-9_-]{10,80}$/.test(value);
}

export type UnreadSummary = { count: number; capped: boolean };

export function formatUnreadBadge(summary: UnreadSummary) {
  if (summary.count <= 0) return null;
  return summary.capped || summary.count > 99 ? "99+" : String(summary.count);
}

export function unreadInboxLabel(summary: UnreadSummary) {
  if (summary.count <= 0) return "Buka Inbox";
  if (summary.capped || summary.count > 99) {
    return "Buka Inbox, lebih dari 99 notifikasi belum dibaca";
  }
  return `Buka Inbox, ${summary.count} notifikasi belum dibaca`;
}

export type InboxLifecycle =
  | "initial_loading"
  | "ready"
  | "empty"
  | "refreshing"
  | "reconnecting"
  | "recoverable_error"
  | "unauthenticated";

export function resolveInboxLifecycle(input: {
  clerkLoaded: boolean;
  userPresent: boolean;
  convexAuthLoading: boolean;
  convexAuthenticated: boolean;
  isWebSocketConnected: boolean;
  hasEverConnected: boolean;
  page: NotificationPage | undefined;
  malformed?: boolean;
}): InboxLifecycle {
  if (!input.clerkLoaded) return "initial_loading";
  if (!input.userPresent) return "unauthenticated";
  if (input.convexAuthLoading) return input.page ? "refreshing" : "initial_loading";
  if (!input.convexAuthenticated) return "unauthenticated";
  if (!input.isWebSocketConnected) {
    return input.hasEverConnected ? "reconnecting" : "initial_loading";
  }
  if (input.malformed) return "recoverable_error";
  if (!input.page) return "initial_loading";
  return input.page.page.length === 0 && input.page.isDone ? "empty" : "ready";
}

export type NotificationDetailLifecycle =
  | "initial_loading"
  | "ready"
  | "blocked"
  | "not_found"
  | "expired"
  | "recoverable_error";

export function resolveNotificationDetailState(value: unknown): NotificationDetailLifecycle {
  if (value === undefined) return "initial_loading";
  if (!value || typeof value !== "object") return "recoverable_error";
  const state = (value as { state?: unknown }).state;
  if (state === "ready" || state === "blocked" || state === "not_found" || state === "expired") {
    return state;
  }
  return "recoverable_error";
}

export type NotificationAccessTier = "pending_review" | "verified_member" | "admin";

export type SafeNotificationAction =
  | { kind: "internal_route"; label: string; target: string }
  | { kind: "secure_invite"; label: string }
  | { kind: "external_https"; label: string; target: string; hostname: string }
  | { kind: "secure_attachment"; label: string; attachmentIndex: number };

const reviewSafeRoutes = ["/home", "/inbox", "/profile", "/community-invite", "/complete-profile"];
const verifiedSafeRoutes = [
  ...reviewSafeRoutes,
  "/room",
  "/history",
  "/map",
  "/jadwal",
  "/upcoming-event",
  "/turnamen",
];
const adminSafeRoutes = ["/admin/member-verification"];

export function isAllowedNotificationRoute(target: string, accessTier: NotificationAccessTier) {
  if (!target.startsWith("/") || target.startsWith("//") || target.length > 500) return false;
  try {
    const url = new URL(target, "https://pakloginpak.web.id");
    if (
      url.origin !== "https://pakloginpak.web.id" ||
      url.username ||
      url.password ||
      hasUnsafeControlCharacter(decodeURIComponent(url.pathname))
    ) {
      return false;
    }
    const pathname = decodeURIComponent(url.pathname);
    if (accessTier === "admin") {
      return adminSafeRoutes.some((root) => pathname === root || pathname.startsWith(`${root}/`));
    }
    if (accessTier === "pending_review") {
      return reviewSafeRoutes.some(
        (root) => pathname === root || pathname.startsWith(`${root}/`),
      );
    }
    if (pathname === "/room" || pathname.startsWith("/room/")) {
      return (
        pathname === "/room" ||
        /^\/room\/[A-Za-z0-9][A-Za-z0-9._:-]{0,119}(?:\/bracket)?$/.test(pathname)
      );
    }
    return verifiedSafeRoutes.some(
      (root) => pathname === root || pathname.startsWith(`${root}/`),
    );
  } catch {
    return false;
  }
}

export function safeExternalHttpsUrl(value: unknown) {
  if (typeof value !== "string" || value.length > 2_000) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || !url.hostname) return null;
    return { target: url.toString(), hostname: url.hostname };
  } catch {
    return null;
  }
}

function safeLabel(value: unknown) {
  if (typeof value !== "string") return null;
  const label = value.trim();
  return label && label.length <= 80 ? label : null;
}

export function parseNotificationAction(
  value: unknown,
  accessTier: NotificationAccessTier,
): SafeNotificationAction | null {
  if (!value || typeof value !== "object") return null;
  const action = value as Record<string, unknown>;
  const label = safeLabel(action.label);
  if (!label) return null;
  if (action.kind === "internal_route") {
    if (
      typeof action.target !== "string" ||
      !isAllowedNotificationRoute(action.target, accessTier)
    ) {
      return null;
    }
    return { kind: "internal_route", label, target: action.target };
  }
  if (action.kind === "secure_invite") return { kind: "secure_invite", label };
  if (action.kind === "external_https") {
    const external = safeExternalHttpsUrl(action.target);
    return external ? { kind: "external_https", label, ...external } : null;
  }
  if (
    action.kind === "secure_attachment" &&
    Number.isInteger(action.attachmentIndex) &&
    Number(action.attachmentIndex) >= 0 &&
    Number(action.attachmentIndex) < 5
  ) {
    return {
      kind: "secure_attachment",
      label,
      attachmentIndex: Number(action.attachmentIndex),
    };
  }
  return null;
}

export type SafeNotificationAttachment = {
  kind:
    | "external_link"
    | "internal_resource"
    | "secure_file"
    | "image"
    | "secure_invite"
    | "unavailable";
  label: string;
  description?: string;
  target?: string;
  hostname?: string;
  attachmentIndex?: number;
  filename?: string;
  mimeType?: string;
  size?: number;
  expiresAt?: number;
  unavailable: boolean;
  unavailableReason?: "expired" | "invalid";
};

export function parseNotificationAttachments(
  value: unknown,
  now = Date.now(),
  accessTier: NotificationAccessTier = "verified_member",
): SafeNotificationAttachment[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 5).flatMap((entry, attachmentIndex) => {
    const unavailable = (label = "Lampiran"): SafeNotificationAttachment[] => [{
      kind: "unavailable",
      label,
      attachmentIndex,
      unavailable: true,
      unavailableReason: "invalid",
    }];
    if (!entry || typeof entry !== "object") return unavailable();
    const attachment = entry as Record<string, unknown>;
    const label = safeLabel(attachment.label);
    if (!label) return unavailable();
    const kind = attachment.kind;
    if (
      kind !== "external_link" &&
      kind !== "internal_resource" &&
      kind !== "secure_file" &&
      kind !== "image" &&
      kind !== "secure_invite"
    ) {
      return unavailable(label);
    }
    let target: string | undefined;
    let hostname: string | undefined;
    if (kind === "external_link") {
      const external = safeExternalHttpsUrl(attachment.target);
      if (!external) return unavailable(label);
      ({ target, hostname } = external);
    }
    if (kind === "internal_resource") {
      if (
        typeof attachment.target !== "string" ||
        !isAllowedNotificationRoute(attachment.target, accessTier)
      ) {
        return unavailable(label);
      }
      target = attachment.target;
    }
    const expiresAt =
      typeof attachment.expiresAt === "number" && Number.isFinite(attachment.expiresAt)
        ? attachment.expiresAt
        : undefined;
    return [
      {
        kind,
        label,
        ...(typeof attachment.description === "string"
          ? { description: attachment.description.slice(0, 240) }
          : {}),
        ...(target ? { target } : {}),
        ...(hostname ? { hostname } : {}),
        attachmentIndex:
          typeof attachment.attachmentIndex === "number"
            ? attachment.attachmentIndex
            : attachmentIndex,
        ...(typeof attachment.filename === "string"
          ? { filename: attachment.filename.slice(0, 160) }
          : {}),
        ...(typeof attachment.mimeType === "string"
          ? { mimeType: attachment.mimeType.slice(0, 100) }
          : {}),
        ...(typeof attachment.size === "number" && attachment.size >= 0
          ? { size: attachment.size }
          : {}),
        ...(expiresAt !== undefined ? { expiresAt } : {}),
        unavailable: expiresAt !== undefined && expiresAt <= now,
        ...(expiresAt !== undefined && expiresAt <= now
          ? { unavailableReason: "expired" as const }
          : {}),
      },
    ];
  });
}
