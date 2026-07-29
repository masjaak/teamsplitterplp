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

import { useCallback, useEffect, useRef, useState } from "react";
import type React from "react";
import { useUser } from "@clerk/tanstack-react-start";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Bell, CheckCircle2, Info, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import {
  getNotificationPermission,
  PushActivationError,
  runManagedPushSubscriptionSync,
  unsubscribeFromPush,
  type PushActivationDiagnostics,
  type PushSubscriptionSyncResult,
  type SubscribeResult,
} from "@/lib/push-subscription";
import { extractErrorMessage } from "@/lib/errors";

const DISMISS_KEY = "plp-push-banner-dismissed-at";
const DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

type PushUiState =
  | "idle"
  | "checking"
  | "active"
  | "needs_permission"
  | "blocked"
  | "syncing"
  | "failed"
  | "unsupported";

const AUTO_SYNCING_VISIBLE_DELAY_MS = 400;
const AUTO_SYNC_TIMEOUT_MS = 10_000;
const MANUAL_SYNC_TIMEOUT_MS = 15_000;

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
  const pushStatus = useQuery(
    anyApi.push.getMyPushStatus,
    userId ? { clerkUserId: userId } : "skip",
  ) as
    | {
        hasActiveSubscription: boolean;
        activeDeviceCount: number;
        currentUserActiveDevices: number;
        environment: string | null;
        updatedAt: number | null;
      }
    | undefined;
  const subscribePush = useMutation(anyApi.push.subscribePush);
  const deactivatePushSubscription = useMutation(anyApi.push.deactivatePushSubscriptionByEndpoint);

  const [permission, setPermission] = useState<NotificationPermission | "unsupported" | "default">(
    "default",
  );
  const [dismissedRecently, setDismissedRecently] = useState(true); // default-hide; flip on mount
  const [busy, setBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [lastErrorMessage, setLastErrorMessage] = useState<string | null>(null);
  const [syncAttemptKey, setSyncAttemptKey] = useState<string | null>(null);
  const [uiState, setUiState] = useState<PushUiState>("idle");
  const hasBootSyncedRef = useRef(false);
  const isMountedRef = useRef(false);
  const visibleSyncingTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    let cancelled = false;
    const updateRegistration = async () => {
      try {
        const registration = await navigator.serviceWorker.ready;
        if (!cancelled) await registration.update();
      } catch {
        // Best-effort only. Push sync below still handles SW readiness errors.
      }
    };
    void updateRegistration();
    const onFocus = () => void updateRegistration();
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  const clearVisibleSyncingTimer = useCallback(() => {
    if (visibleSyncingTimerRef.current === null) return;
    window.clearTimeout(visibleSyncingTimerRef.current);
    visibleSyncingTimerRef.current = null;
  }, []);

  const applyPermissionState = useCallback((currentPermission = getNotificationPermission()) => {
    setPermission(currentPermission);
    if (currentPermission === "unsupported") setUiState("unsupported");
    else if (currentPermission === "denied") setUiState("blocked");
    else if (currentPermission === "granted") setUiState("checking");
    else setUiState("needs_permission");
    return currentPermission;
  }, []);

  // Initial mount — read permission + dismissal state.
  useEffect(() => {
    isMountedRef.current = true;
    applyPermissionState();
    const dismissedAt = readDismissedAt();
    if (dismissedAt && Date.now() - dismissedAt < DISMISS_TTL_MS) {
      setDismissedRecently(true);
    } else {
      setDismissedRecently(false);
    }
    return () => {
      isMountedRef.current = false;
      clearVisibleSyncingTimer();
    };
  }, [applyPermissionState, clearVisibleSyncingTimer]);

  const saveSubscriptionForCurrentUser = useCallback(
    async (result: SubscribeResult) => {
      if (!userId) throw new Error("User belum siap.");
      const response = (await subscribePush({
        clerkUserId: userId,
        endpoint: result.endpoint,
        p256dh: result.p256dh,
        auth: result.auth,
        ...(typeof result.expirationTime === "number"
          ? { expirationTime: result.expirationTime }
          : {}),
        deviceLabel: result.deviceLabel,
        platform: result.platform,
        environment: result.environment,
        ...(result.replacedEndpoint ? { replacedEndpoint: result.replacedEndpoint } : {}),
      })) as { ok?: boolean; code?: string } | null | undefined;
      if (!response?.ok) {
        const message =
          response?.code === "UNAUTHENTICATED"
            ? "Sesi login belum siap. Coba refresh atau login ulang."
            : response?.code === "INVALID_SUBSCRIPTION_PAYLOAD"
              ? "Subscription dari browser tidak valid. Coba reset notifikasi lalu aktifkan ulang."
              : "Subscription berhasil dibuat, tapi belum tersimpan ke server. Coba tekan Sync Notifikasi lagi.";
        throw new PushActivationError("unknown_error", message, result.diagnostics);
      }
    },
    [subscribePush, userId],
  );

  const finishSync = useCallback(
    (syncResult: PushSubscriptionSyncResult, fallbackState: PushUiState = "failed") => {
      if (!isMountedRef.current) return;
      clearVisibleSyncingTimer();
      setPermission(getNotificationPermission());
      if (syncResult.state === "active") {
        setUiState("active");
        setLastErrorMessage(null);
        return;
      }
      if (syncResult.state === "needsPermission") {
        setUiState("needs_permission");
        setLastErrorMessage(null);
        return;
      }
      if (syncResult.state === "blocked") {
        setUiState("blocked");
        setLastErrorMessage(null);
        return;
      }
      if (syncResult.state === "unsupported") {
        setUiState("unsupported");
        setLastErrorMessage(null);
        return;
      }
      setUiState(fallbackState);
      setLastErrorMessage(
        syncResult.message ?? "App belum berhasil menyambungkan notifikasi di device ini.",
      );
    },
    [clearVisibleSyncingTimer],
  );

  const runPushSync = useCallback(
    async (trigger: "auto" | "manual") => {
      if (!userId || !vapidKey) return;
      const currentPermission = getNotificationPermission();
      if (currentPermission !== "granted" && trigger === "auto") {
        applyPermissionState(currentPermission);
        return;
      }

      setLastErrorMessage(null);
      if (trigger === "manual") {
        setBusy(true);
        setUiState("syncing");
      } else {
        setUiState("checking");
        clearVisibleSyncingTimer();
        visibleSyncingTimerRef.current = window.setTimeout(() => {
          if (isMountedRef.current) setUiState("syncing");
        }, AUTO_SYNCING_VISIBLE_DELAY_MS);
      }

      const syncResult = await runManagedPushSubscriptionSync({
        vapidPublicKey: vapidKey,
        trigger,
        requestPermission: trigger === "manual",
        timeoutMs: trigger === "manual" ? MANUAL_SYNC_TIMEOUT_MS : AUTO_SYNC_TIMEOUT_MS,
        saveSubscription: saveSubscriptionForCurrentUser,
        coordinatorKey: `${userId}:${vapidKey}`,
      });
      finishSync(syncResult);
      if (trigger === "manual" && syncResult.state === "active") {
        toast.success("Notif mabar aktif. Nanti jadwal dan announcement penting bisa masuk ke HP.");
      }
      if (syncResult.state === "syncFailed" && trigger === "manual") {
        toast.error(
          syncResult.message ?? "App belum berhasil menyambungkan notifikasi di device ini.",
        );
      }
      if (trigger === "manual") setBusy(false);
    },
    [
      applyPermissionState,
      clearVisibleSyncingTimer,
      finishSync,
      saveSubscriptionForCurrentUser,
      userId,
      vapidKey,
    ],
  );

  useEffect(() => {
    if (!userId || !vapidKey) return;
    if (permission !== "granted") return;
    if (hasBootSyncedRef.current) return;
    const attemptKey = `${userId}:${vapidKey}`;
    if (syncAttemptKey === attemptKey) return;
    hasBootSyncedRef.current = true;
    setSyncAttemptKey(attemptKey);
    void runPushSync("auto");
  }, [permission, runPushSync, syncAttemptKey, userId, vapidKey]);

  const handleEnable = async () => {
    if (!userId) return;
    if (!vapidKey) {
      const message = pushStageMessage("missing_vapid_public_key");
      setLastErrorMessage(message);
      toast.error(message);
      return;
    }
    await runPushSync("manual");
    setSyncAttemptKey(`${userId}:${vapidKey}`);
  };

  const handleReset = async () => {
    if (!userId) return;
    setResetBusy(true);
    try {
      const endpoint = await unsubscribeFromPush();
      if (endpoint) {
        try {
          await deactivatePushSubscription({ endpoint });
        } catch (e) {
          console.warn("[push] reset backend inactive mark failed", {
            stage: "reset_backend_inactive_failed",
            errorMessage: extractErrorMessage(e, "unknown"),
            endpointPresent: true,
          });
        }
      }
      hasBootSyncedRef.current = false;
      setSyncAttemptKey(null);
      setLastErrorMessage(null);
      applyPermissionState();
      toast.success("Notifikasi di-reset. Coba aktifkan ulang.");
    } catch (e) {
      const message = "Reset notifikasi gagal. Coba refresh lalu ulangi.";
      console.warn("[push] reset failed", {
        stage: "reset_failed",
        errorMessage: extractErrorMessage(e, "unknown"),
      });
      setLastErrorMessage(message);
      toast.error(message);
    } finally {
      setResetBusy(false);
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
  const subscriptionCount = pushStatus?.activeDeviceCount ?? 0;
  const pushReady = Boolean(vapidKey);
  const resetLabel = resetBusy ? "Mereset..." : "Reset Notifikasi";
  const isStandalone =
    typeof window !== "undefined" &&
    (window.matchMedia?.("(display-mode: standalone)").matches ||
      ("standalone" in window.navigator &&
        Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)));
  const installedHint = isStandalone
    ? "App ter-install akan cek update dan sync notifikasi otomatis saat dibuka."
    : null;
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

  if (uiState === "checking") return null;

  if (uiState === "syncing" && permission === "granted") {
    return (
      <NotificationStatusCard
        icon={<Bell className="h-5 w-5" aria-hidden />}
        title="Menyinkronkan notifikasi..."
        body="Sebentar pak, app lagi nyambungin ulang device ini."
        supportLabel={supportLabel}
        permissionLabel={permissionLabel}
        subscriptionLabel="Menyinkronkan"
        platformHint={installedHint ?? platformHint}
      />
    );
  }

  if (uiState === "active") {
    return (
      <NotificationStatusCard
        icon={<CheckCircle2 className="h-5 w-5" aria-hidden />}
        title="Notifikasi aktif"
        body="Device ini sudah tersambung untuk menerima update PLP."
        supportLabel={supportLabel}
        permissionLabel={permissionLabel}
        subscriptionLabel={
          pushStatus === undefined
            ? "Mengecek..."
            : subscriptionCount > 0
              ? `${subscriptionCount} device`
              : "Device ini aktif"
        }
        platformHint={installedHint ?? platformHint}
        secondaryActionLabel={resetLabel}
        onSecondaryAction={handleReset}
        secondaryActionDisabled={busy || resetBusy || !userId}
      />
    );
  }

  if (uiState === "blocked" || permission === "denied") {
    return (
      <NotificationStatusCard
        icon={<Info className="h-5 w-5" aria-hidden />}
        title="Notifikasi diblokir"
        body="Permission notifikasi untuk pakloginpak.web.id sedang diblokir. Aktifkan dulu dari setting browser/app."
        supportLabel={supportLabel}
        permissionLabel={permissionLabel}
        subscriptionLabel="Diblokir"
        platformHint={platformHint}
        actionLabel="Cek Ulang Status"
        onAction={() => {
          const currentPermission = getNotificationPermission();
          applyPermissionState(currentPermission);
        }}
      />
    );
  }

  if (lastErrorMessage) {
    return (
      <NotificationStatusCard
        icon={<Info className="h-5 w-5" aria-hidden />}
        title="Notifikasi belum sync"
        body="App belum berhasil menyambungkan notifikasi di device ini."
        supportLabel={supportLabel}
        permissionLabel={permissionLabel}
        subscriptionLabel="Belum sync"
        platformHint={
          lastErrorMessage ||
          "Pakai reset kalau sebelumnya pernah aktif di browser lain, akun lain, atau sebelum update terbaru."
        }
        actionLabel={busy ? "Menyinkronkan..." : "Sync Notifikasi"}
        onAction={handleEnable}
        actionDisabled={busy || resetBusy || !vapidKey || !userId}
        secondaryActionLabel={resetLabel}
        onSecondaryAction={handleReset}
        secondaryActionDisabled={busy || resetBusy || !userId}
      />
    );
  }

  if (!shouldShowPrompt) {
    return (
      <NotificationStatusCard
        icon={<Bell className="h-5 w-5" aria-hidden />}
        title="Aktifkan notifikasi"
        body="Aktifkan supaya info mabar, announcement, dan turnamen bisa masuk ke device ini."
        supportLabel={supportLabel}
        permissionLabel={permissionLabel}
        subscriptionLabel="Belum aktif"
        platformHint={platformHint}
        actionLabel={busy ? "Menyinkronkan..." : "Aktifkan Notifikasi"}
        onAction={handleEnable}
        actionDisabled={busy || !vapidKey || !userId}
        secondaryActionLabel={resetLabel}
        onSecondaryAction={handleReset}
        secondaryActionDisabled={busy || resetBusy || !userId}
      />
    );
  }

  return (
    <NotificationStatusCard
      icon={<Bell className="h-5 w-5" aria-hidden />}
      title="Aktifkan notifikasi"
      body="Aktifkan supaya info mabar, announcement, dan turnamen bisa masuk ke device ini."
      supportLabel={supportLabel}
      permissionLabel={permissionLabel}
      subscriptionLabel="Belum aktif"
      platformHint={platformHint}
      actionLabel={busy ? "Menyinkronkan..." : "Aktifkan Notifikasi"}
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
  secondaryActionLabel,
  onSecondaryAction,
  secondaryActionDisabled,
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
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void | Promise<void>;
  secondaryActionDisabled?: boolean;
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
          {(actionLabel || secondaryActionLabel) && (
            <div className="mt-3 flex flex-wrap gap-2">
              {actionLabel && onAction && (
                <button
                  type="button"
                  onClick={onAction}
                  disabled={actionDisabled}
                  className="soft-button-primary inline-flex items-center gap-2 disabled:opacity-50"
                >
                  <Bell className="h-4 w-4" />
                  {actionLabel}
                </button>
              )}
              {secondaryActionLabel && onSecondaryAction && (
                <button
                  type="button"
                  onClick={onSecondaryAction}
                  disabled={secondaryActionDisabled}
                  className="soft-button inline-flex items-center gap-2 disabled:opacity-50"
                >
                  <RotateCcw className="h-4 w-4" />
                  {secondaryActionLabel}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function pushStageMessage(stage: string, fallback = "Gagal aktifkan notifikasi."): string {
  if (stage === "permission_denied") {
    return "Notifikasi diblokir di browser. Aktifkan permission notifikasi untuk pakloginpak.web.id dulu.";
  }
  if (stage === "missing_vapid_public_key") {
    return "Konfigurasi push belum aktif di server production.";
  }
  if (stage === "save_subscription_failed") {
    return "Subscription berhasil dibuat, tapi gagal disimpan ke server. Coba logout-login atau refresh.";
  }
  if (stage === "unsupported_browser") {
    return "Browser ini belum mendukung native push notification.";
  }
  if (stage === "service_worker_not_ready") {
    return "Service worker belum siap. Coba refresh lalu aktifkan ulang.";
  }
  if (stage === "subscription_failed") {
    return "Browser gagal membuat subscription push. Coba reset notifikasi lalu aktifkan ulang.";
  }
  return fallback || "Gagal aktifkan notifikasi. Coba refresh dan aktifkan ulang.";
}

function getDiagnosticsFromError(error: unknown): PushActivationDiagnostics | null {
  return error instanceof PushActivationError ? error.diagnostics : null;
}

function logPushActivation(
  stage: string,
  diagnostics: PushActivationDiagnostics | null,
  error?: unknown,
) {
  const errorMessage = error ? extractErrorMessage(error, "unknown") : null;
  console.info("[push] activation", {
    stage,
    errorMessage,
    hasVapidPublicKey: diagnostics?.hasVapidPublicKey ?? null,
    hasExistingSubscription: diagnostics?.hasExistingSubscription ?? null,
    vapidMatched: diagnostics?.vapidMatched ?? null,
    endpointPresent: diagnostics?.endpointPresent ?? null,
    environment: diagnostics?.environment ?? null,
  });
}

function StatusPill({ value }: { value: string }) {
  return (
    <span className="rounded-full border border-[var(--line)] bg-[var(--surface-frame)] px-2 py-1 font-semibold text-[var(--ink-muted)]">
      {value}
    </span>
  );
}
