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
import type React from "react";
import { useUser } from "@clerk/tanstack-react-start";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Bell, CheckCircle2, Info, X } from "lucide-react";
import { toast } from "sonner";
import { getNotificationPermission, subscribeToPush } from "@/lib/push-subscription";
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
  const userId = isLoaded && user ? user.id : null;
  const vapidKey = useQuery(anyApi.push.getVapidPublicKey, {}) as string | null | undefined;
  const subscriptions = useQuery(
    anyApi.push.getMySubscriptions,
    userId ? { clerkUserId: userId } : "skip",
  ) as Array<{ _id: string; endpoint: string }> | undefined;
  const subscribePush = useMutation(anyApi.push.subscribePush);

  const [permission, setPermission] = useState<NotificationPermission | "unsupported" | "default">(
    "default",
  );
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
    if (!userId || !vapidKey) return;
    if (permission !== "granted" || syncedGranted) return;
    setSyncedGranted(true);
    subscribeToPush(vapidKey)
      .then((result) =>
        subscribePush({
          clerkUserId: userId,
          endpoint: result.endpoint,
          p256dh: result.p256dh,
          auth: result.auth,
          deviceLabel: result.deviceLabel,
          userAgent: result.userAgent,
          platform: result.platform,
          environment: result.environment,
        }),
      )
      .catch(() => {
        setSyncedGranted(false);
      });
  }, [permission, subscribePush, syncedGranted, userId, vapidKey]);

  const handleEnable = async () => {
    if (!vapidKey || !userId) return;
    setBusy(true);
    try {
      const result = await subscribeToPush(vapidKey);
      await subscribePush({
        clerkUserId: userId,
        endpoint: result.endpoint,
        p256dh: result.p256dh,
        auth: result.auth,
        deviceLabel: result.deviceLabel,
        userAgent: result.userAgent,
        platform: result.platform,
        environment: result.environment,
      });
      setPermission("granted");
      toast.success("Notif mabar aktif. Nanti jadwal dan announcement penting bisa masuk ke HP.");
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

  if (!isLoaded || !user) return null;

  const platformHint = (() => {
    if (typeof navigator === "undefined") return null;
    const ua = navigator.userAgent;
    if (/Android/.test(ua)) {
      return "Kalau notif cuma geter, cek setting notifikasi Chrome/PakLoginPak dan aktifkan pop-up/alert.";
    }
    if (/iPhone|iPad|iPod/.test(ua)) {
      return "Untuk iPhone, buka PLP dari icon Home Screen agar push bisa aktif.";
    }
    return "Final tampilan notif tetap ikut setting OS, browser, dan permission device.";
  })();

  const supportLabel = permission === "unsupported" ? "Browser belum dukung" : "Browser dukung";
  const permissionLabel =
    permission === "unsupported"
      ? "unsupported"
      : permission === "granted"
        ? "granted"
        : permission === "denied"
          ? "denied"
          : "default";
  const subscriptionCount = subscriptions?.length ?? 0;
  const pushReady = Boolean(vapidKey);
  const shouldShowPrompt =
    pushReady &&
    permission !== "unsupported" &&
    permission !== "granted" &&
    permission !== "denied" &&
    !dismissedRecently;

  if (permission === "unsupported") {
    return (
      <NotificationStatusCard
        icon={<Info className="h-5 w-5" aria-hidden />}
        title="Notif mabar belum bisa di browser ini"
        body="Native push belum didukung di browser/device ini. Info penting tetap muncul di Home PLP."
        supportLabel={supportLabel}
        permissionLabel={permissionLabel}
        subscriptionLabel="Tidak tersedia"
        platformHint={platformHint}
      />
    );
  }

  if (!pushReady) {
    return (
      <NotificationStatusCard
        icon={<Info className="h-5 w-5" aria-hidden />}
        title="Push native belum siap"
        body="Announcement tetap tersimpan dan muncul di Home member. Admin perlu melengkapi VAPID environment sebelum push native aktif."
        supportLabel={supportLabel}
        permissionLabel={permissionLabel}
        subscriptionLabel="Belum dikonfigurasi"
        platformHint={platformHint}
      />
    );
  }

  if (permission === "granted") {
    return (
      <NotificationStatusCard
        icon={<CheckCircle2 className="h-5 w-5" aria-hidden />}
        title="Notif mabar aktif"
        body={
          subscriptionCount > 0
            ? `${subscriptionCount} device tersimpan. Room udah siap, waktunya login pak.`
            : "Permission sudah granted. PLP lagi sinkronin subscription device ini."
        }
        supportLabel={supportLabel}
        permissionLabel={permissionLabel}
        subscriptionLabel={
          subscriptions === undefined
            ? "Mengecek..."
            : subscriptionCount > 0
              ? `${subscriptionCount} device`
              : "Belum tersinkron"
        }
        platformHint={platformHint}
      />
    );
  }

  if (permission === "denied") {
    return (
      <NotificationStatusCard
        icon={<Info className="h-5 w-5" aria-hidden />}
        title="Notif diblokir di browser ini"
        body="Buka pengaturan browser, lalu izinkan notifikasi untuk PLP."
        supportLabel={supportLabel}
        permissionLabel={permissionLabel}
        subscriptionLabel="Diblokir"
        platformHint={platformHint}
        actionLabel="Cek Ulang Status"
        onAction={() => setPermission(getNotificationPermission())}
      />
    );
  }

  if (!shouldShowPrompt) {
    return (
      <NotificationStatusCard
        icon={<Bell className="h-5 w-5" aria-hidden />}
        title="Aktifkan notif mabar"
        body="Biar nggak kelewat jadwal match, room, dan info turney."
        supportLabel={supportLabel}
        permissionLabel={permissionLabel}
        subscriptionLabel="Belum aktif"
        platformHint={platformHint}
        actionLabel={busy ? "Lagi proses..." : "Aktifkan Notif"}
        onAction={handleEnable}
        actionDisabled={busy || !vapidKey || !userId}
      />
    );
  }

  return (
    <NotificationStatusCard
      icon={<Bell className="h-5 w-5" aria-hidden />}
      title="Aktifkan notif mabar"
      body="Biar nggak kelewat jadwal match, room, dan info turney."
      supportLabel={supportLabel}
      permissionLabel={permissionLabel}
      subscriptionLabel="Belum aktif"
      platformHint={platformHint}
      actionLabel={busy ? "Lagi proses..." : "Aktifkan Notif"}
      onAction={handleEnable}
      actionDisabled={busy || !vapidKey || !userId}
      onDismiss={handleDismiss}
    />
  );
}

function NotificationStatusCard({
  icon,
  title,
  body,
  supportLabel,
  permissionLabel,
  subscriptionLabel,
  platformHint,
  actionLabel,
  onAction,
  actionDisabled,
  onDismiss,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
  supportLabel: string;
  permissionLabel: string;
  subscriptionLabel: string;
  platformHint: string | null;
  actionLabel?: string;
  onAction?: () => void | Promise<void>;
  actionDisabled?: boolean;
  onDismiss?: () => void;
}) {
  return (
    <section className="relative rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-sm">
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-black/5 hover:text-[var(--ink)]"
          aria-label="Tutup banner notifikasi"
        >
          <X className="h-4 w-4" />
        </button>
      )}
      <div className="flex items-start gap-3 pr-7">
        <div className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1F3A5F]/10 text-[#1F3A5F]">
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-[var(--ink)]">{title}</p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">{body}</p>
          <div className="mt-3 flex flex-wrap gap-1.5 text-[10px]">
            <StatusPill value={supportLabel} />
            <StatusPill value={permissionLabel} />
            <StatusPill value={subscriptionLabel} />
          </div>
          {platformHint && (
            <p className="mt-2 text-[11px] leading-relaxed text-[var(--ink-muted)]">
              {platformHint}
            </p>
          )}
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              disabled={actionDisabled}
              className="soft-button-primary mt-3 inline-flex items-center gap-2 disabled:opacity-50"
            >
              <Bell className="h-4 w-4" />
              {actionLabel}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

function StatusPill({ value }: { value: string }) {
  return (
    <span className="rounded-full border border-[var(--line)] bg-[var(--surface-frame)] px-2 py-1 font-semibold text-[var(--ink-muted)]">
      {value}
    </span>
  );
}
