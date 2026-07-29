// /admin/announcements — Push notification broadcast panel.
//
// Admin composes a notif (title + body + optional link), tests with a
// "send to me only" first, then broadcasts to registered members. Web
// push delivery still fans out only to devices that have opted in.

import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useAction, useConvex, useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useUser } from "@clerk/tanstack-react-start";
import {
  Bell,
  ChevronDown,
  ChevronUp,
  ImageIcon,
  Send,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { extractErrorMessage } from "@/lib/errors";
import { getAdminToken } from "@/lib/admin-auth";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { useSlowLoading } from "@/lib/use-slow-loading";
import {
  getDeliveryReason,
  getProfileDeliveryStatusLabel,
  groupAnnouncementDeliveries,
  resolveDeliveryDetailState,
} from "@/lib/announcement-delivery-display";
import { normalizeAnnouncementRoute } from "@/lib/internal-announcement-route";
import { usePushSubscriptionLifecycle } from "@/components/PushSubscriptionLifecycle";

export const Route = createFileRoute("/admin_/announcements")({
  head: () => ({ meta: [{ title: "Announcements — Admin" }] }),
  component: AdminAnnouncementsRoute,
});

function AdminAnnouncementsRoute() {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return getAdminToken() !== null;
  });
  useEffect(() => {
    const recheck = () => setUnlocked(getAdminToken() !== null);
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, []);
  if (!unlocked)
    return <AdminLoginGate pageTitle="Announcements" onUnlock={() => setUnlocked(true)} />;
  return (
    <AdminShell currentPath="/admin/announcements">
      <AnnouncementsPanel />
    </AdminShell>
  );
}

type Announcement = {
  _id: string;
  title: string;
  body: string;
  link?: string;
  imageUrl?: string;
  recipientCount: number;
  successCount: number;
  failureCount: number;
  sentAt: number;
  inboxRecipientCount?: number;
  pushReadyMemberCount?: number;
  deviceAttemptCount?: number;
  profilesWithoutSubscription?: number;
  invalidEndpointCount?: number;
  temporaryFailureCount?: number;
  configIncidentCount?: number;
  retryCount?: number;
  operationState?: string;
  legacyDeliveryDetails?: boolean;
};

type AudienceStats = {
  totalProfiles: number;
  activeMembers: number;
  notificationMembers: number;
  pushActiveMembers: number;
  activePushDevices: number;
  pushSubscribers: number;
  pushUsers: number;
  targetMembers: number;
  inboxEligibleProfiles: number;
  inactivePushDevices: number;
  vapidMismatchDevices: number;
  expiredEndpoints: number;
  lastSuccessfulPushAt: number | null;
};

type PushActionResult = {
  configured: boolean;
  reason?: "not_configured";
  recipients: number;
  pushRecipients: number;
  attempted: number;
  sent: number;
  failed: number;
  removedOrInactive: number;
  success: number;
  failure: number;
  inboxCreated: number | boolean;
  pushQueued: number | boolean;
  subscriptionsFound: number;
};

function AnnouncementsPanel() {
  const { user } = useUser();
  const pushLifecycle = usePushSubscriptionLifecycle();
  const adminToken = getAdminToken();

  const audience = useQuery(
    anyApi.push.getAnnouncementAudienceStats,
    adminToken ? { adminToken } : "skip",
  ) as AudienceStats | undefined;

  const history = useQuery(
    anyApi.push.listAnnouncementHistory,
    adminToken ? { adminToken, limit: 50 } : "skip",
  ) as Announcement[] | undefined;

  const sendToAll = useAction(anyApi.pushActions.sendPushToAllMembers);
  const sendAdminTestToSelf = useAction(anyApi.pushActions.sendAdminTestPushToSelf);
  const loading = audience === undefined || history === undefined;
  const slowLoading = useSlowLoading(loading);

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  // The client keeps the resolved URL for preview and sends only the
  // storage ID; the server validates bytes and resolves the push URL.
  const [imageUrl, setImageUrl] = useState("");
  const [imageStorageId, setImageStorageId] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const pendingTestKey = useRef<string | null>(null);
  const pendingBroadcastKey = useRef<string | null>(null);

  const generateUploadUrl = useMutation(anyApi.push.generateAnnouncementImageUploadUrl);
  // Convex client for the imperative `query()` call inside the upload
  // handler — useQuery is reactive and we only need the resolved URL
  // once, right after upload commits.
  const convex = useConvex();
  const normalizedLink =
    !link.trim() || typeof window === "undefined"
      ? null
      : normalizeAnnouncementRoute(link, window.location.origin);

  const reset = () => {
    setTitle("");
    setBody("");
    setLink("");
    setImageUrl("");
    setImageStorageId(null);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleImageFile = async (file: File) => {
    if (!adminToken) {
      toast.error("Sesi admin habis. Login lagi pak.");
      return;
    }
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) {
      toast.error("Format harus PNG, JPG, atau WEBP.");
      return;
    }
    const MAX_BYTES = 2 * 1024 * 1024;
    if (file.size > MAX_BYTES) {
      toast.error("Ukuran gambar maksimum 2MB.");
      return;
    }
    setUploading(true);
    try {
      const uploadUrl = (await generateUploadUrl({ adminToken })) as string;
      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!res.ok) throw new Error("Upload gagal: " + res.status);
      const { storageId } = (await res.json()) as { storageId: string };
      // One-shot query to resolve storageId → public URL.
      const resolved = (await convex.query(anyApi.push.getAnnouncementImageUrl, {
        adminToken,
        storageId,
      })) as string | null;
      if (!resolved) throw new Error("Gak dapet URL image");
      setImageUrl(resolved);
      setImageStorageId(storageId);
      setPreviewUrl(resolved);
      toast.success("Gambar siap dikirim.");
    } catch (e) {
      toast.error(extractErrorMessage(e, "Upload gambar gagal."));
      setImageUrl("");
      setImageStorageId(null);
      setPreviewUrl(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } finally {
      setUploading(false);
    }
  };

  const handleClearImage = () => {
    setImageUrl("");
    setImageStorageId(null);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleTest = async () => {
    if (!user) {
      toast.error("Lu belum sign-in dengan Clerk.");
      return;
    }
    if (!adminToken) return;
    if (!title.trim() || !body.trim()) {
      toast.error("Judul + pesan wajib diisi untuk self-test.");
      return;
    }
    setBusy(true);
    try {
      const reconciliation = await pushLifecycle?.reconcileCurrentDevice(true);
      pendingTestKey.current ??= crypto.randomUUID();
      const result = (await sendAdminTestToSelf({
        adminToken,
        currentDeviceEndpoint:
          reconciliation?.subscription?.endpoint ??
          pushLifecycle?.currentDeviceEndpoint ??
          undefined,
        idempotencyKey: pendingTestKey.current,
        title: title.trim(),
        body: body.trim(),
        imageStorageId: imageStorageId ?? undefined,
      })) as Omit<PushActionResult, "pushRecipients">;
      if (result.sent === 1) {
        toast.success("Push berhasil dikirim ke perangkat ini.");
      } else if (pushLifecycle?.permission === "denied") {
        toast.error("Push diblokir oleh browser. Aktifkan notification di pengaturan browser.");
      } else if (reconciliation?.subscription?.replacedEndpoint) {
        toast.info("Subscription lama diperbarui setelah pergantian VAPID key. Coba test kembali.");
      } else if (!result.configured) {
        toast.error("Konfigurasi push server bermasalah. Inbox tetap terkirim.");
      } else {
        toast.info(
          "Inbox berhasil dibuat, tetapi perangkat ini belum memiliki subscription aktif.",
        );
      }
      pendingTestKey.current = null;
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal test notifikasi."));
    } finally {
      setBusy(false);
    }
  };

  const handleBroadcast = async () => {
    if (!adminToken) return;
    if (!title.trim() || !body.trim()) {
      toast.error("Judul + pesan wajib diisi.");
      return;
    }
    if (link.trim() && !normalizedLink) {
      toast.error("Tujuan announcement harus berupa route internal PLP yang didukung.");
      return;
    }
    if (
      !confirm(
        `Buat ${audience?.inboxEligibleProfiles ?? 0} Inbox dan antrekan push ke ${audience?.activePushDevices ?? 0} device aktif? Tidak bisa di-undo.`,
      )
    )
      return;
    setBusy(true);
    try {
      pendingBroadcastKey.current ??= crypto.randomUUID();
      const result = (await sendToAll({
        adminToken,
        title: title.trim(),
        body: body.trim(),
        link: normalizedLink ?? undefined,
        imageStorageId: imageStorageId ?? undefined,
        idempotencyKey: pendingBroadcastKey.current,
      })) as PushActionResult;
      toast.success(
        `Inbox dibuat: ${result.inboxCreated}. Push dijadwalkan untuk ${result.subscriptionsFound} device aktif.`,
      );
      pendingBroadcastKey.current = null;
      reset();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Broadcast gagal."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <p className="eyebrow">Admin Panel</p>
        <h1 className="hero-display-md mt-1">Push Announcements</h1>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          Kirim announcement berdasarkan profil app dan device push yang aktif.
          {audience !== undefined && (
            <>
              {" "}
              <span className="font-semibold text-[var(--ink)]">
                {audience.totalProfiles} signed-in app profiles
              </span>{" "}
              <Users className="inline h-3.5 w-3.5" aria-hidden />
              <span className="ml-1 text-[var(--ink-muted)]">
                {audience.inboxEligibleProfiles} Inbox-eligible · {audience.pushActiveMembers}{" "}
                push-ready members · {audience.activePushDevices} active devices
              </span>
            </>
          )}
        </p>
        <p className="mt-1 text-xs text-[var(--ink-muted)]">
          Database Members tetap dikelola di Database Member. Angka di sini bukan total import,
          tetapi profil app, member yang push-ready, dan device aktif.
        </p>
        {audience !== undefined && audience.activePushDevices > audience.pushActiveMembers && (
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Device bisa lebih dari member karena satu member bisa login di beberapa browser atau
            perangkat.
          </p>
        )}
        {audience !== undefined && (
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {audience.inactivePushDevices} inactive · {audience.vapidMismatchDevices} VAPID mismatch
            · {audience.expiredEndpoints} expired · perangkat admin:{" "}
            {pushLifecycle?.state ?? "checking"} / {pushLifecycle?.permission ?? "unsupported"}
          </p>
        )}
        {loading && (
          <p className="mt-2 text-xs text-[var(--ink-muted)]">
            {slowLoading
              ? "Data audience atau history belum kebaca dari staging."
              : "Memuat audience dan history..."}
          </p>
        )}
        {slowLoading && loading && (
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-3 text-xs font-semibold text-[var(--ink-secondary)] underline-offset-2 hover:underline"
          >
            Refresh halaman
          </button>
        )}
      </header>

      {/* ===== Compose form ===== */}
      <section className="soft-card space-y-4 p-5 sm:p-6">
        <h2 className="text-base font-bold text-[var(--ink)]">Compose</h2>

        <label className="block">
          <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Judul (max 100)
          </p>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Contoh: Mabar Sabtu Malam — Yuk Daftar"
            maxLength={100}
            className="soft-input mt-1.5 w-full"
          />
          <p className="mt-1 text-right text-[10px] text-[var(--ink-muted)]">{title.length}/100</p>
        </label>

        <label className="block">
          <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Pesan (max 300)
          </p>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={3}
            maxLength={300}
            placeholder="Contoh: Tournament S3 dibuka jam 8 malam. Slot terbatas, daftar sekarang."
            className="soft-input mt-1.5 w-full resize-none"
          />
          <p className="mt-1 text-right text-[10px] text-[var(--ink-muted)]">{body.length}/300</p>
        </label>

        <label className="block">
          <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Route internal (opsional)
          </p>
          <input
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="/room/pakloginpakseason3, /upcoming-event, atau /profile"
            className="soft-input mt-1.5 w-full"
          />
          <p className="mt-1 text-[10px] text-[var(--ink-muted)]">
            Hanya route internal terkontrol. Push tetap membuka detail Inbox terlebih dahulu.
          </p>
          {link.trim() ? (
            <p
              className={`mt-1 text-[11px] ${normalizedLink ? "text-emerald-700" : "text-red-700"}`}
            >
              {normalizedLink
                ? `Tujuan tersimpan: ${normalizedLink}`
                : "URL bukan route internal PLP yang didukung."}
            </p>
          ) : null}
        </label>

        <div className="block">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            <ImageIcon className="h-3.5 w-3.5" aria-hidden />
            Gambar Android (opsional)
          </p>
          {previewUrl ? (
            <div className="relative mt-1.5 overflow-hidden rounded-xl border border-[var(--line)]">
              <img src={previewUrl} alt="Preview" className="aspect-[2/1] w-full object-cover" />
              <button
                type="button"
                onClick={handleClearImage}
                disabled={uploading || busy}
                className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-red-600/90 px-3 py-1.5 text-xs font-bold text-white shadow hover:bg-red-700 disabled:opacity-50"
                aria-label="Hapus gambar"
              >
                <Trash2 className="h-3.5 w-3.5" /> Hapus
              </button>
            </div>
          ) : (
            <label
              className={
                "mt-1.5 flex aspect-[2/1] w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed text-sm transition-colors " +
                (uploading
                  ? "border-[var(--line)] bg-[var(--surface-frame)] text-[var(--ink-muted)]"
                  : "border-[var(--line)] bg-[var(--surface-frame)] text-[var(--ink-muted)] hover:border-[var(--ink-muted)]")
              }
            >
              {uploading ? (
                <span className="text-xs font-bold">Lagi upload pak…</span>
              ) : (
                <>
                  <Upload className="h-5 w-5" />
                  <span className="text-xs font-bold">
                    Pilih gambar (PNG / JPG / WEBP, max 2MB)
                  </span>
                </>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                disabled={uploading || busy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleImageFile(f);
                }}
              />
            </label>
          )}
          <p className="mt-1 text-[10px] text-[var(--ink-muted)]">
            Dipakai pada announcement di aplikasi. Payload push tetap ringkas.
          </p>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={handleBroadcast}
            disabled={
              busy ||
              uploading ||
              !audience ||
              audience.targetMembers === 0 ||
              Boolean(link.trim() && !normalizedLink)
            }
            className="soft-button-primary inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {busy ? "Lagi kirim…" : "Kirim ke Semua Member"}
          </button>
          <button
            type="button"
            onClick={handleTest}
            disabled={busy || uploading}
            className="soft-button-secondary inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Bell className="h-4 w-4" />
            {busy ? "…" : "Test ke Gue Doang"}
          </button>
        </div>
      </section>

      {/* ===== History ===== */}
      <section className="soft-card p-5 sm:p-6">
        <h2 className="text-base font-bold text-[var(--ink)]">History (50 terakhir)</h2>
        {history === undefined ? (
          <div className="mt-2 text-sm text-[var(--ink-muted)]">
            {slowLoading ? "History announcement belum kebaca dari staging." : "Memuat history..."}
          </div>
        ) : history.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--ink-muted)]">Belum ada announcement.</p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface-frame)]">
            {history.map((a) => (
              <AnnouncementHistoryItem key={a._id} a={a} adminToken={adminToken} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// AnnouncementHistoryItem — one row in the history list with an
// expandable per-recipient delivery report. Failed entries surface
// first (sorted server-side) so admin's eye lands on what needs
// attention.
// ---------------------------------------------------------------------------

type DeliveryRow = {
  _id: string;
  profileKey: string;
  memberName: string | null;
  deviceLabel: string | null;
  status: "delivered" | "failed" | "skipped";
  resultCategory: string;
  errorCode: string | null;
  errorMessage: string | null;
  retryCount: number;
  createdAt: number;
};

function AnnouncementHistoryItem({
  a,
  adminToken,
}: {
  a: Announcement;
  adminToken: string | null;
}) {
  const [expanded, setExpanded] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deliveries, setDeliveries] = useState<DeliveryRow[] | undefined>();
  const [deliveryError, setDeliveryError] = useState(false);
  const [deliveryRetry, setDeliveryRetry] = useState(0);
  const convex = useConvex();
  const deleteAnnouncement = useMutation(anyApi.push.deleteAnnouncement);
  useEffect(() => {
    if (!expanded || !adminToken) return;
    let active = true;
    setDeliveries(undefined);
    setDeliveryError(false);
    convex
      .query(anyApi.push.listDeliveriesForAnnouncement, {
        adminToken,
        announcementId: a._id,
      })
      .then((rows) => {
        if (active) setDeliveries(rows as DeliveryRow[]);
      })
      .catch(() => {
        if (active) setDeliveryError(true);
      });
    return () => {
      active = false;
    };
  }, [a._id, adminToken, convex, deliveryRetry, expanded]);

  const handleDelete = async () => {
    if (!adminToken || deleting) return;
    if (
      !confirm(
        `Hapus announcement "${a.title}" dari history? Notif yang udah terkirim ke device gak bisa ditarik balik — ini cuma hapus catatannya.`,
      )
    )
      return;
    setDeleting(true);
    try {
      await deleteAnnouncement({ adminToken, announcementId: a._id });
      toast.success("Announcement dihapus dari history.");
      // Reactive query refreshes the list automatically.
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal hapus announcement."));
      setDeleting(false);
    }
  };

  return (
    <li className="p-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="truncate text-sm font-bold text-[var(--ink)]">{a.title}</p>
        <div className="flex shrink-0 items-center gap-2">
          <p className="text-[10px] text-[var(--ink-muted)]">
            {new Date(a.sentAt).toLocaleString("id-ID", {
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
          <button
            type="button"
            onClick={handleDelete}
            disabled={deleting || !adminToken}
            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-red-500/10 hover:text-red-700 disabled:opacity-40"
            aria-label={`Hapus announcement ${a.title}`}
            title="Hapus dari history"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      <p className="mt-1 line-clamp-2 text-xs text-[var(--ink-secondary)]">{a.body}</p>
      {a.link && <p className="mt-1 truncate text-[11px] text-[var(--ink-muted)]">→ {a.link}</p>}
      {a.imageUrl && (
        <a
          href={a.imageUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-flex truncate text-[11px] text-[var(--ink-muted)] underline-offset-2 hover:underline"
        >
          🖼 Lihat gambar
        </a>
      )}
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <p className="text-[11px] leading-5">
          <span className="text-[var(--ink-muted)]">
            Inbox {a.inboxRecipientCount ?? a.recipientCount} · push-ready{" "}
            {a.pushReadyMemberCount ?? "—"} · attempt {a.deviceAttemptCount ?? "—"}
          </span>
          <br />
          <span className="text-emerald-700">✓ {a.successCount}</span>
          {a.failureCount > 0 && <span className="ml-2 text-red-700">✗ {a.failureCount}</span>}
          <span className="ml-2 text-[var(--ink-muted)]">
            no-sub {a.profilesWithoutSubscription ?? "—"} · invalid {a.invalidEndpointCount ?? "—"}{" "}
            · transient {a.temporaryFailureCount ?? "—"} · retry {a.retryCount ?? "—"} ·{" "}
            {a.operationState ?? "legacy"}
          </span>
        </p>
        {!a.legacyDeliveryDetails || (a.deviceAttemptCount ?? 0) > 0 || a.failureCount > 0 ? (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-[10px] font-bold text-[var(--ink)] hover:bg-[var(--surface-frame)]"
          >
            {expanded ? (
              <>
                <ChevronUp className="h-3 w-3" /> Tutup
              </>
            ) : (
              <>
                <ChevronDown className="h-3 w-3" /> Detail device
              </>
            )}
          </button>
        ) : null}
      </div>

      {expanded && (
        <div className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2">
          {(() => {
            if (deliveryError) {
              return (
                <div className="flex items-center justify-between gap-2 p-2 text-xs text-red-700">
                  <span>Detail pengiriman gagal dimuat.</span>
                  <button
                    type="button"
                    className="font-bold underline"
                    onClick={() => setDeliveryRetry((value) => value + 1)}
                  >
                    Coba lagi
                  </button>
                </div>
              );
            }
            const state = resolveDeliveryDetailState({
              deliveriesLoaded: deliveries !== undefined,
              rowCount: deliveries?.length ?? 0,
              failureCount: a.failureCount ?? 0,
              legacyDeliveryDetails: a.legacyDeliveryDetails,
              expectedDeviceAttempts: a.deviceAttemptCount,
            });
            if (state.kind === "loading") {
              return (
                <p className="p-2 text-xs text-[var(--ink-muted)]">Memuat detail pengiriman…</p>
              );
            }
            if (
              state.kind === "legacy" ||
              state.kind === "none" ||
              state.kind === "recording-error"
            ) {
              return <p className="p-2 text-xs text-[var(--ink-muted)]">{state.message}</p>;
            }
            const profiles = groupAnnouncementDeliveries(deliveries ?? []);
            return (
              <ul className="divide-y divide-[var(--line)]">
                {profiles.map((profile) => (
                  <li key={profile.profileKey} className="break-words px-2 py-2 text-[11px]">
                    <p className="font-bold text-[var(--ink)]">
                      {profile.memberName || "Unknown member/device"}
                    </p>
                    <p className="text-[var(--ink-muted)]">
                      {getProfileDeliveryStatusLabel(profile.status)} · {profile.activeDeviceCount}{" "}
                      device · {profile.acceptedCount} accepted · {profile.failedCount} gagal
                    </p>
                    <ul className="mt-1 space-y-1 border-l border-[var(--line)] pl-2">
                      {profile.devices.map((d) => (
                        <li key={d._id}>
                          <span className="font-medium">
                            {d.deviceLabel || "Tanpa device aktif"}
                          </span>
                          {" · "}
                          {d.resultCategory} · {getDeliveryReason(d)}
                          {d.retryCount > 0 ? ` · retry ${d.retryCount}` : ""}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            );
          })()}
        </div>
      )}
    </li>
  );
}
