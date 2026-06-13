// /admin/announcements — Push notification broadcast panel.
//
// Admin composes a notif (title + body + optional link), tests with a
// "send to me only" first, then broadcasts to registered members. Web
// push delivery still fans out only to devices that have opted in.

import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useAction, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useUser } from "@clerk/tanstack-react-start";
import { ArrowLeft, Bell, ImageIcon, Send, Users } from "lucide-react";
import { toast } from "sonner";
import { extractErrorMessage } from "@/lib/errors";
import { getAdminToken } from "@/lib/admin-auth";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { useSlowLoading } from "@/lib/use-slow-loading";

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
  const [imageUrl, setImageUrl] = useState("");
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setTitle("");
    setBody("");
    setLink("");
    setImageUrl("");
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
                  ({audience.pushSubscribers} device push aktif)
                </span>
              </>
            )}
          </p>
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

          <label className="block">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              <ImageIcon className="h-3.5 w-3.5" aria-hidden />
              Gambar Android (opsional)
            </p>
            <input
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="/images/plp-notification-banner.png atau https://..."
              className="soft-input mt-1.5 w-full"
            />
            <p className="mt-1 text-[10px] text-[var(--ink-muted)]">
              Dipakai sebagai banner rich notification Android. iOS tetap payload bersih.
            </p>
          </label>

          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleBroadcast}
              disabled={busy || !audience || audience.targetMembers === 0}
              className="soft-button-primary inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              {busy ? "Lagi kirim…" : "Kirim ke Semua Member"}
            </button>
            <button
              type="button"
              onClick={handleTest}
              disabled={busy}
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
                <li key={a._id} className="p-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="truncate text-sm font-bold text-[var(--ink)]">{a.title}</p>
                    <p className="shrink-0 text-[10px] text-[var(--ink-muted)]">
                      {new Date(a.sentAt).toLocaleString("id-ID", {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-[var(--ink-secondary)]">{a.body}</p>
                  {a.link && (
                    <p className="mt-1 truncate text-[11px] text-[var(--ink-muted)]">→ {a.link}</p>
                  )}
                  {a.imageUrl && (
                    <p className="mt-1 truncate text-[11px] text-[var(--ink-muted)]">
                      Image: {a.imageUrl}
                    </p>
                  )}
                  <p className="mt-1.5 text-[11px]">
                    <span className="text-emerald-700">✓ {a.successCount}</span>
                    {a.failureCount > 0 && (
                      <span className="ml-2 text-red-700">✗ {a.failureCount}</span>
                    )}
                    <span className="ml-2 text-[var(--ink-muted)]">
                      / {a.recipientCount} member target
                    </span>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
