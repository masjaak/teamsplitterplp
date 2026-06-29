export type PlpNotificationType =
  | "announcement"
  | "match_schedule"
  | "match_reminder"
  | "tournament_new"
  | "system";

const SEEN_PREFIX = "plp-in-app-notification-seen:";

function storageKey(id: string): string {
  return `${SEEN_PREFIX}${id}`;
}

export function hasSeenInAppNotification(id: string): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(storageKey(id)) === "1";
  } catch {
    return false;
  }
}

export function markInAppNotificationSeen(id: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(id), "1");
  } catch {
    // Non-fatal. The popup may reappear after a reload if storage is blocked.
  }
}

export async function setPlpAppBadge(count = 1): Promise<void> {
  if (typeof navigator === "undefined") return;
  try {
    if ("setAppBadge" in navigator) {
      await navigator.setAppBadge(count);
    }
  } catch {
    // Badging is best-effort and unsupported on many browsers.
  }
}

export async function clearPlpAppBadge(): Promise<void> {
  if (typeof navigator === "undefined") return;
  try {
    if ("clearAppBadge" in navigator) {
      await navigator.clearAppBadge();
    }
  } catch {
    // Badging is best-effort and unsupported on many browsers.
  }
}
