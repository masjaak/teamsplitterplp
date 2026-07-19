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
  | { state: "genuine_empty"; data: NotificationPage }
  | { state: "ready"; data: NotificationPage }
  | { state: "complete"; data: NotificationPage };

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
    !page.page.every(isListItem) ||
    typeof page.isDone !== "boolean" ||
    typeof page.continueCursor !== "string"
  ) {
    return { state: "malformed" };
  }
  const data = page as NotificationPage;
  if (data.page.length === 0 && data.isDone) return { state: "genuine_empty", data };
  return { state: data.isDone ? "complete" : "ready", data };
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
