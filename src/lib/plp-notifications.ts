import { isTrustedAnnouncementImageUrl } from "./announcement-image";

export type PlpNotificationType =
  | "announcement"
  | "tournament_room"
  | "match_schedule"
  | "match_reminder"
  | "tournament_new"
  | "system";

export type PlpNotificationAction = {
  action: string;
  title: string;
};

export type PlpNotificationPayload = {
  title: string;
  body: string;
  link?: string;
  url?: string;
  targetUrl?: string;
  icon?: string;
  badge?: string;
  image?: string;
  tag?: string;
  platform?: string;
  allowIosIcon?: boolean;
  renotify?: boolean;
  requireInteraction?: boolean;
  vibrate?: number[];
  actions?: PlpNotificationAction[];
  data?: {
    notificationId?: string;
    url?: string;
    targetUrl?: string;
    platform?: string;
    notificationType?: PlpNotificationType;
  };
};

export const PLP_NOTIFICATION_ASSETS = {
  icon: "/icons/plp-icon-192-v3.png",
  badge: "/icons/plp-badge-96.png",
  image: "/images/plp-notification-banner.png",
} as const;

export const PLP_ANDROID_NOTIFICATION_DEFAULTS = {
  title: "Pak, Ada Info Baru Buat Mabar",
  body: "Cek info terbaru dari PLP biar nggak ketinggalan update turney.",
  icon: PLP_NOTIFICATION_ASSETS.icon,
  badge: PLP_NOTIFICATION_ASSETS.badge,
  image: PLP_NOTIFICATION_ASSETS.image,
  tag: "plp-announcement",
  renotify: true,
  requireInteraction: true,
  vibrate: [200, 100, 200, 100, 300],
  data: {
    url: "/",
  },
} satisfies PlpNotificationPayload;

export function trimForNotification(value: string | undefined | null, max: number): string {
  const clean = (value ?? "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, Math.max(0, max - 1)).trim()}…`;
}

export function buildInboxPushPayload(input: {
  notificationId: string;
  type?: string;
  title?: string;
  body?: string;
  imageUrl?: string | null;
}): PlpNotificationPayload {
  const targetUrl = `/inbox/${input.notificationId}`;
  const announcementContent =
    input.type === "announcement" &&
    typeof input.title === "string" &&
    input.title.trim() &&
    typeof input.body === "string" &&
    input.body.trim();
  return {
    title: announcementContent ? input.title!.trim() : "Ada pesan baru di Inbox",
    body: announcementContent ? input.body!.trim() : "Buka Pak Login Pak untuk membaca pesan.",
    icon: PLP_NOTIFICATION_ASSETS.icon,
    badge: PLP_NOTIFICATION_ASSETS.badge,
    image:
      announcementContent && isTrustedAnnouncementImageUrl(input.imageUrl)
        ? input.imageUrl.trim()
        : undefined,
    tag: `plp-notification:${input.notificationId}`,
    data: {
      notificationId: input.notificationId,
      url: targetUrl,
      targetUrl,
      notificationType: input.type === "announcement" ? "announcement" : undefined,
    },
  };
}

export function isIosLike(userAgent?: string | null, platform?: string | null) {
  const value = `${userAgent ?? ""} ${platform ?? ""}`.toLowerCase();
  return /iphone|ipad|ipod|ios/.test(value);
}

export function isValidNotificationImageUrl(value?: string | null): value is string {
  const clean = value?.trim();
  if (!clean) return false;
  if (clean.startsWith("/") && !clean.startsWith("//")) return true;
  return /^https?:\/\/\S+$/i.test(clean);
}

export function pickNotificationImageUrl(...candidates: Array<string | null | undefined>) {
  return candidates.find(isValidNotificationImageUrl) ?? PLP_NOTIFICATION_ASSETS.image;
}

export function buildPlpNotificationCopy(input: {
  type: PlpNotificationType;
  title?: string;
  body?: string;
  teamName?: string;
  matchTime?: string;
  roomName?: string;
  reminderLeadMinutes?: number;
}) {
  const announcementExcerpt = trimForNotification(input.body || input.title, 160);
  const roomName = trimForNotification(input.roomName, 56);
  const matchTime = trimForNotification(input.matchTime, 40);
  const teamName = trimForNotification(input.teamName, 40);

  switch (input.type) {
    case "announcement":
      return {
        title: "Pak, Ada Info Baru Buat Mabar",
        body:
          announcementExcerpt || "Cek info terbaru dari PLP biar nggak ketinggalan update turney.",
      };
    case "tournament_room":
      return {
        title: "Pak, Room Turney Sudah Siap",
        body: roomName
          ? `${roomName} udah kebuka. Cek room dulu pak, jangan sampai telat masuk lobby.`
          : "Cek room dulu pak, jangan sampai telat masuk lobby.",
      };
    case "match_schedule":
      return {
        title: "Pak, Jadwal Match Lu Keluar",
        body:
          teamName || matchTime
            ? `${teamName ? `${teamName} ` : ""}${matchTime ? `main ${matchTime}. ` : ""}Siapin draft, sinyal, dan mental. Jangan AFK dulu.`
            : "Siapin draft, sinyal, dan mental. Jangan AFK dulu.",
      };
    case "match_reminder":
      if (input.reminderLeadMinutes && input.reminderLeadMinutes >= 90) {
        return {
          title: "Pak, H-2 Jam Menuju Match",
          body: "Mulai kumpulin team pak, jangan baru nyari orang pas lobby dibuka.",
        };
      }
      return {
        title: "Pak, 30 Menit Lagi Match",
        body: "Siapin draft, sinyal, dan mental. Jangan AFK dulu.",
      };
    case "tournament_new":
      return {
        title: "Pak, Turney Baru Udah Dibuka",
        body: "Gas cek detailnya, mau ikut solo atau bareng temen mabar.",
      };
    case "system":
    default:
      return {
        title: trimForNotification(input.title, 80) || "Waktunya Login Pak",
        body: trimForNotification(input.body, 160) || "Ada update baru dari PLP.",
      };
  }
}

export function buildNotificationActions(type: PlpNotificationType): PlpNotificationAction[] {
  switch (type) {
    case "announcement":
      return [
        { action: "open_announcement", title: "Baca Info" },
        { action: "open_home", title: "Buka PLP" },
      ];
    case "tournament_room":
      return [
        { action: "open_room", title: "Masuk Room" },
        { action: "open_home", title: "Buka PLP" },
      ];
    case "match_schedule":
      return [
        { action: "open_schedule", title: "Cek Jadwal" },
        { action: "open_home", title: "Buka PLP" },
      ];
    case "match_reminder":
      return [
        { action: "open_match", title: "Cek Match" },
        { action: "open_home", title: "Buka PLP" },
      ];
    case "tournament_new":
      return [
        { action: "open_schedule", title: "Cek Turney" },
        { action: "open_home", title: "Buka PLP" },
      ];
    case "system":
    default:
      return [{ action: "open_home", title: "Buka PLP" }];
  }
}

export function buildAndroidNotificationPayload(input: {
  type: PlpNotificationType;
  title?: string;
  body?: string;
  targetUrl: string;
  imageUrl?: string | null;
  tagId?: string;
  roomName?: string;
  teamName?: string;
  matchTime?: string;
  reminderLeadMinutes?: number;
}): PlpNotificationPayload {
  const copy = buildPlpNotificationCopy(input);
  const tagId = input.tagId?.trim();
  const targetUrl = input.targetUrl || "/";
  return {
    title: copy.title,
    body: copy.body,
    link: targetUrl,
    url: targetUrl,
    targetUrl,
    icon: PLP_NOTIFICATION_ASSETS.icon,
    badge: PLP_NOTIFICATION_ASSETS.badge,
    image: pickNotificationImageUrl(input.imageUrl),
    tag: tagId ? `plp-${input.type}-${tagId}` : `plp-${input.type}`,
    renotify: true,
    requireInteraction: true,
    vibrate: [200, 100, 200, 100, 300],
    actions: buildNotificationActions(input.type),
    data: {
      url: targetUrl,
      targetUrl,
      notificationType: input.type,
    },
  };
}

export function buildIosNotificationPayload(
  payload: PlpNotificationPayload,
): PlpNotificationPayload {
  const targetUrl =
    payload.data?.targetUrl ??
    payload.data?.url ??
    payload.targetUrl ??
    payload.url ??
    payload.link ??
    "/";
  return {
    title: payload.title,
    body: payload.body,
    link: targetUrl,
    url: targetUrl,
    targetUrl,
    tag: payload.tag,
    platform: "ios",
    data: {
      ...payload.data,
      url: targetUrl,
      targetUrl,
      platform: "ios",
    },
  };
}
