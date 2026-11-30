import { useRef, useState } from "react";
import { useAction, useConvex, useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useUser } from "@clerk/tanstack-react-start";
import { Bell, ImageIcon, Send, Trash2, Upload, Users } from "lucide-react";
import { toast } from "sonner";
import { extractErrorMessage } from "@/lib/errors";
import { getAdminToken } from "@/lib/admin-auth";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { normalizeAnnouncementRoute } from "@/lib/internal-announcement-route";
import { usePushSubscriptionLifecycle } from "@/components/PushSubscriptionLifecycle";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog";
import { AnnouncementHistoryItem } from "./AnnouncementHistoryItem";
import type { Announcement, AudienceStats, PushActionResult } from "./types";

export function AnnouncementsPanel() {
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
  const [reviewOpen, setReviewOpen] = useState(false);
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

  const validateBroadcast = () => {
    if (!adminToken) return false;
    if (!title.trim() || !body.trim()) {
      toast.error("Judul + pesan wajib diisi.");
      return false;
    }
    if (link.trim() && !normalizedLink) {
      toast.error("Tujuan announcement harus berupa route internal PLP yang didukung.");
      return false;
    }
    return true;
  };

  const handleBroadcast = async () => {
    if (!validateBroadcast()) return;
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
      setReviewOpen(false);
      reset();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Broadcast gagal."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <h2 className="text-[26px] font-bold sm:text-[32px]">Pengumuman</h2>
      <nav aria-label="Bagian pengumuman" className="flex flex-wrap gap-3">
        <a href="#announcement-compose" className="soft-button-secondary">
          Tulis pengumuman
        </a>
        <a href="#announcement-history" className="soft-button-secondary">
          Riwayat pengiriman
        </a>
      </nav>
      <details className="rounded-md bg-[var(--surface-subtle)] p-4">
        <summary className="cursor-pointer text-sm font-semibold">Audience dan perangkat</summary>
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
      </details>

      <section id="announcement-compose" className="scroll-mt-40 space-y-4">
        <h3 className="text-xl font-semibold text-[var(--ink)]">Tulis pengumuman</h3>
        <p className="text-sm text-[var(--ink-secondary)]">
          Audience Inbox dan perangkat push tetap dibedakan.
        </p>

        <label className="block">
          <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Judul (max 100)
          </p>
          <input
            disabled={busy}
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
            disabled={busy}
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
            disabled={busy}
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
            <div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading || busy}
                className="soft-button-secondary mt-1.5 inline-flex min-h-12 w-full items-center justify-center gap-2 sm:w-auto"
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
              </button>
              <input
                ref={fileInputRef}
                aria-label="Gambar pengumuman"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                disabled={uploading || busy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleImageFile(f);
                }}
              />
            </div>
          )}
          <p className="mt-1 text-[10px] text-[var(--ink-muted)]">
            Dipakai pada announcement di aplikasi. Payload push tetap ringkas.
          </p>
        </div>

        <div className="flex flex-col gap-4 sm:items-start">
          <button
            type="button"
            onClick={handleTest}
            disabled={busy || uploading}
            className="soft-button-secondary inline-flex w-full items-center justify-center gap-2 disabled:opacity-50 sm:!w-auto"
          >
            <Bell className="h-4 w-4" />
            {busy ? "…" : "Tes ke perangkat sendiri"}
          </button>
          <button
            type="button"
            onClick={() => {
              if (validateBroadcast()) setReviewOpen(true);
            }}
            disabled={
              busy ||
              uploading ||
              !audience ||
              audience.targetMembers === 0 ||
              Boolean(link.trim() && !normalizedLink)
            }
            className="soft-button-primary inline-flex w-full items-center justify-center gap-2 disabled:opacity-50 sm:!w-auto"
          >
            <Send className="h-4 w-4" />
            {busy ? "Lagi kirim…" : "Tinjau broadcast"}
          </button>
        </div>
      </section>

      <section id="announcement-history" className="scroll-mt-40">
        <h3 className="text-xl font-semibold text-[var(--ink)]">
          Riwayat pengiriman (50 terakhir)
        </h3>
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
      <aside className="rounded-md bg-[var(--surface-subtle)] p-4 text-sm">
        <p className="font-semibold">Sebelum mengirim</p>
        <p className="mt-1">Tinjau isi dan audience. Retry memakai kunci idempotency yang sama.</p>
      </aside>
      <AlertDialog open={reviewOpen} onOpenChange={setReviewOpen}>
        <AlertDialogContent className="plp-admin max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto bg-[var(--surface)] text-[var(--ink)]">
          <AlertDialogHeader>
            <AlertDialogTitle>Tinjau broadcast</AlertDialogTitle>
            <AlertDialogDescription>
              {audience?.inboxEligibleProfiles ?? 0} Inbox · {audience?.activePushDevices ?? 0}{" "}
              perangkat push. Pengiriman tidak dapat ditarik kembali.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <p className="break-words font-semibold">{title}</p>
          <p className="whitespace-pre-wrap break-words text-sm">{body}</p>
          {normalizedLink && <p className="break-all text-sm">Tujuan: {normalizedLink}</p>}
          {previewUrl && (
            <img
              src={previewUrl}
              alt="Gambar pengumuman"
              className="max-h-40 w-full object-contain"
            />
          )}
          <AlertDialogFooter className="flex-col gap-3 sm:flex-row">
            <AlertDialogCancel className="min-h-12" disabled={busy}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              className="min-h-12"
              disabled={busy || !audience || audience.targetMembers === 0}
              onClick={(event) => {
                event.preventDefault();
                void handleBroadcast();
              }}
            >
              {busy ? "Mengirim…" : "Kirim broadcast"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
