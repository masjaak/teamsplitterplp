// /admin/announcements — Push notification broadcast panel.
//
// Admin composes a notif (title + body + optional link), tests with a
// "send to me only" first, then broadcasts to registered members. Web
// push delivery still fans out only to devices that have opted in.

import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useAction, useConvex, useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useUser } from "@clerk/tanstack-react-start";
import {
  ArrowLeft,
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
import { useSlowLoading } from "@/lib/use-slow-loading";
import {
  getDeliveryDisplayName,
  getDeliveryReason,
  resolveDeliveryDetailState,
} from "@/lib/announcement-delivery-display";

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
  return <AnnouncementsPanel />;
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
};

function AnnouncementsPanel() {
  const { user } = useUser();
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
  // imageUrl is the resolved public URL after upload — that's what
  // the push payload carries. Local-only previewUrl + uploading state
  // gate the Send button while the file is in flight.
  const [imageUrl, setImageUrl] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);

  const generateUploadUrl = useMutation(anyApi.push.generateAnnouncementImageUploadUrl);
  // Convex client for the imperative `query()` call inside the upload
  // handler — useQuery is reactive and we only need the resolved URL
  // once, right after upload commits.
  const convex = useConvex();

  const reset = () => {
    setTitle("");
    setBody("");
    setLink("");
    setImageUrl("");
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
      setPreviewUrl(resolved);
      toast.success("Gambar siap dikirim.");
    } catch (e) {
      toast.error(extractErrorMessage(e, "Upload gambar gagal."));
      setImageUrl("");
      setPreviewUrl(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } finally {
      setUploading(false);
    }
  };

  const handleClearImage = () => {
    setImageUrl("");
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleTest = async () => {
    if (!user) {
      toast.error("Lu belum sign-in dengan Clerk.");
      return;
    }
    if (!adminToken) return;
    setBusy(true);
    try {
      const result = (await sendAdminTestToSelf({
        adminToken,
        clerkUserId: user.id,
      })) as Omit<PushActionResult, "pushRecipients">;
      if (!result.configured) {
        toast.warning("Push native belum aktif karena VAPID belum diset.");
      } else if (result.recipients === 0) {
        toast.warning(
          "Lu belum aktifin notifikasi di device manapun. Buka /profile dulu, opt-in, baru test.",
        );
      } else {
        toast.success(`Test sent. ${result.sent}/${result.attempted} device berhasil.`);
      }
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
    if (
      !confirm(
        "Kirim announcement ke semua member terdaftar sesuai data terbaru? Tidak bisa di-undo.",
      )
    )
      return;
    setBusy(true);
    try {
      const result = (await sendToAll({
        adminToken,
        title: title.trim(),
        body: body.trim(),
        link: link.trim() || undefined,
        imageUrl: imageUrl.trim() || undefined,
      })) as PushActionResult;
      if (!result.configured) {
        toast.success(
          "Announcement tersimpan dan muncul di Home member. Push native belum aktif karena VAPID belum diset.",
        );
      } else if (result.pushRecipients === 0) {
        toast.success("Announcement tersimpan. Belum ada device yang opt-in notifikasi.");
      } else {
        toast.success(
          `Announcement tersimpan. Push terkirim ke ${result.sent} device, gagal ${result.failed}.`,
        );
      }
      reset();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Broadcast gagal."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-3xl space-y-6 py-6">
        <Link
          to="/admin"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--ink-muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-4 w-4" /> Kembali ke Admin
        </Link>

        <header>
          <p className="eyebrow">Admin Panel</p>
          <h1 className="hero-display-md mt-1">Push Announcements</h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Kirim announcement berdasarkan data member terdaftar yang selalu realtime.
            {audience !== undefined && (
              <>
                {" "}
                <span className="font-semibold text-[var(--ink)]">
                  {audience.totalProfiles} total member
                </span>{" "}
                <Users className="inline h-3.5 w-3.5" aria-hidden />
                <span className="ml-1 text-[var(--ink-muted)]">
                  {audience.pushActiveMembers} member push aktif · {audience.activePushDevices}{" "}
                  device aktif
                </span>
              </>
            )}
          </p>
          {audience !== undefined && audience.activePushDevices > audience.pushActiveMembers && (
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Device bisa lebih dari member karena satu member bisa login di beberapa browser atau
              perangkat.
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
            <p className="mt-1 text-right text-[10px] text-[var(--ink-muted)]">
              {title.length}/100
            </p>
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
              Link (opsional)
            </p>
            <input
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="/room/pakloginpakseason3 atau https://..."
              className="soft-input mt-1.5 w-full"
            />
            <p className="mt-1 text-[10px] text-[var(--ink-muted)]">
              Member tap notif → buka link ini.
            </p>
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
              Dipakai sebagai banner rich notification Android. iOS tetap payload bersih.
            </p>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleBroadcast}
              disabled={busy || uploading || !audience || audience.targetMembers === 0}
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
              {slowLoading
                ? "History announcement belum kebaca dari staging."
                : "Memuat history..."}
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
    </main>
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
  clerkUserId: string | null;
  memberName: string | null;
  deviceLabel: string | null;
  endpointFingerprint: string | null;
  status: "delivered" | "failed" | "skipped";
  errorCode: string | null;
  errorMessage: string | null;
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
  const deleteAnnouncement = useMutation(anyApi.push.deleteAnnouncement);
  // Lazy-load delivery rows only when the row is expanded — keeps the
  // history list cheap when admin scrolls without inspecting.
  const deliveries = useQuery(
    anyApi.push.listDeliveriesForAnnouncement,
    expanded && adminToken ? { adminToken, announcementId: a._id } : "skip",
  ) as DeliveryRow[] | undefined;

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
        <p className="text-[11px]">
          <span className="text-emerald-700">✓ {a.successCount}</span>
          {a.failureCount > 0 && <span className="ml-2 text-red-700">✗ {a.failureCount}</span>}
          <span className="ml-2 text-[var(--ink-muted)]">/ {a.recipientCount} member target</span>
        </p>
        {a.failureCount > 0 ? (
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
                <ChevronDown className="h-3 w-3" /> Lihat yg gagal
              </>
            )}
          </button>
        ) : null}
      </div>

      {expanded && (
        <div className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2">
          {(() => {
            const state = resolveDeliveryDetailState({
              deliveriesLoaded: deliveries !== undefined,
              rowCount: deliveries?.length ?? 0,
              failureCount: a.failureCount ?? 0,
            });
            if (state.kind === "loading") {
              return (
                <p className="p-2 text-xs text-[var(--ink-muted)]">Memuat detail pengiriman…</p>
              );
            }
            if (state.kind === "legacy" || state.kind === "none") {
              return <p className="p-2 text-xs text-[var(--ink-muted)]">{state.message}</p>;
            }
            // has-rows — failed first (server sorts), then the rest.
            const rows = deliveries ?? [];
            const failedRows = rows.filter((d) => d.status === "failed");
            return (
              <>
                {failedRows.length > 0 && (
                  <p className="px-2 pt-1 pb-2 text-[11px] font-bold tracking-wide text-red-700 uppercase">
                    Gagal dikirim ke
                  </p>
                )}
                <ul className="divide-y divide-[var(--line)]">
                  {rows.map((d) => (
                    <li key={d._id} className="flex items-start gap-2 px-2 py-2 text-[11px]">
                      <span
                        className={
                          "mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold " +
                          (d.status === "delivered"
                            ? "bg-emerald-500/20 text-emerald-700"
                            : d.status === "failed"
                              ? "bg-red-500/15 text-red-700"
                              : "bg-amber-500/15 text-amber-700")
                        }
                        aria-label={d.status}
                      >
                        {d.status === "delivered" ? "✓" : d.status === "failed" ? "✕" : "—"}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-bold text-[var(--ink)]">
                          {getDeliveryDisplayName(d)}
                          {d.deviceLabel ? (
                            <span className="ml-1 font-normal text-[var(--ink-muted)]">
                              · {d.deviceLabel}
                            </span>
                          ) : null}
                        </p>
                        <p
                          className={
                            d.status === "failed"
                              ? "text-[var(--ink-secondary)]"
                              : "text-[var(--ink-muted)]"
                          }
                        >
                          {getDeliveryReason(d)}
                        </p>
                        {d.endpointFingerprint ? (
                          <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                            Device: {d.endpointFingerprint}
                          </p>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            );
          })()}
        </div>
      )}
    </li>
  );
}
