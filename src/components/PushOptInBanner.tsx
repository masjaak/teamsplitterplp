// Phase 5 — Push Notification opt-in banner.
//
// Soft prompt for signed-in members to enable push notifications.
// Auto-shown on member shell (Home tab) when:
//   - Notifications API is supported
//   - Permission is "default" (not yet asked)
//   - User hasn't dismissed in the last 7 days
//
// Dismissal stored in localStorage so it survives page reloads but
// re-prompts after 7 days (in case context changed — new device,
// member missed the value the first time).

import { useEffect, useState } from "react";
import { useUser } from "@clerk/tanstack-react-start";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Bell, X } from "lucide-react";
import { toast } from "sonner";
import {
  getNotificationPermission,
  subscribeToPush,
} from "@/lib/push-subscription";
import { extractErrorMessage } from "@/lib/errors";

const DISMISS_KEY = "plp-push-banner-dismissed-at";
const DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function readDismissedAt(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DISMISS_KEY);
    if (!raw) return null;
    const ms = Number(raw);
    if (!Number.isFinite(ms)) return null;
    return ms;
  } catch {
    return null;
  }
}

function writeDismissedAt(ms: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DISMISS_KEY, String(ms));
  } catch {
    // Storage failure is non-fatal — banner will re-show on next mount.
  }
}

export function PushOptInBanner() {
  const { user, isLoaded } = useUser();
  const vapidKey = useQuery(anyApi.push.getVapidPublicKey, {}) as
    | string
    | null
    | undefined;
  const subscribePush = useMutation(anyApi.push.subscribePush);

  const [permission, setPermission] = useState<
    NotificationPermission | "unsupported" | "default"
  >("default");
  const [dismissedRecently, setDismissedRecently] = useState(true); // default-hide; flip on mount
  const [busy, setBusy] = useState(false);
  const [syncedGranted, setSyncedGranted] = useState(false);

  // Initial mount — read permission + dismissal state.
  useEffect(() => {
    setPermission(getNotificationPermission());
    const dismissedAt = readDismissedAt();
    if (dismissedAt && Date.now() - dismissedAt < DISMISS_TTL_MS) {
      setDismissedRecently(true);
    } else {
      setDismissedRecently(false);
    }
  }, []);

  useEffect(() => {
    if (!isLoaded || !user || !vapidKey) return;
    if (permission !== "granted" || syncedGranted) return;
    setSyncedGranted(true);
    subscribeToPush(vapidKey)
      .then((result) =>
        subscribePush({
          clerkUserId: user.id,
          endpoint: result.endpoint,
          p256dh: result.p256dh,
          auth: result.auth,
          deviceLabel: result.deviceLabel,
          userAgent: result.userAgent,
          platform: result.platform,
        }),
      )
      .catch(() => {
        setSyncedGranted(false);
      });
  }, [isLoaded, permission, subscribePush, syncedGranted, user, vapidKey]);

  if (!isLoaded || !user) return null;
  if (!vapidKey) return null; // VAPID env not configured server-side
  if (permission === "unsupported") return null;
  if (permission === "granted") return null; // already opted in
  if (dismissedRecently) return null;
  if (permission === "denied") {
    return (
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 text-xs text-[var(--ink-secondary)]">
        Notifikasi diblokir di browser ini. Kalau mau aktifin lagi, buka
        Settings browser atau Site Settings, lalu izinkan notifikasi untuk PLP.
      </section>
    );
  }

  const handleEnable = async () => {
    setBusy(true);
    try {
      const result = await subscribeToPush(vapidKey);
      await subscribePush({
        clerkUserId: user.id,
        endpoint: result.endpoint,
        p256dh: result.p256dh,
        auth: result.auth,
        deviceLabel: result.deviceLabel,
        userAgent: result.userAgent,
        platform: result.platform,
      });
      setPermission("granted");
      toast.success(
        "Notif mabar aktif. Nanti jadwal dan announcement penting bisa masuk ke HP.",
      );
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal aktifkan notifikasi."));
    } finally {
      setBusy(false);
    }
  };

  const handleDismiss = () => {
    writeDismissedAt(Date.now());
    setDismissedRecently(true);
  };

  return (
    <section className="relative rounded-2xl border border-[var(--line)] bg-gradient-to-br from-amber-50 to-orange-50 p-4 shadow-sm">
      <button
        type="button"
        onClick={handleDismiss}
        className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-black/5 hover:text-[var(--ink)]"
        aria-label="Tutup banner notifikasi"
      >
        <X className="h-4 w-4" />
      </button>
      <div className="flex items-start gap-3 pr-6">
        <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-700">
          <Bell className="h-5 w-5" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-[var(--ink)]">
            Aktifkan Notif Mabar
          </p>
          <p className="mt-1 text-xs text-[var(--ink-secondary)]">
            Biar nggak kelewat jadwal match, panggilan room, dan turnamen
            baru. Kantor boleh sibuk, match jangan lupa.
          </p>
          <button
            type="button"
            onClick={handleEnable}
            disabled={busy}
            className="soft-button-primary mt-3 inline-flex items-center gap-2 !py-2 disabled:opacity-50"
          >
            <Bell className="h-4 w-4" />
            {busy ? "Lagi proses…" : "Aktifkan Notif Mabar"}
          </button>
        </div>
      </div>
    </section>
  );
}
