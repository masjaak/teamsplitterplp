import { useState } from "react";
import { toast } from "sonner";
import { anyApi } from "convex/server";
import { Trash2, Upload, X } from "lucide-react";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import { extractErrorMessage } from "@/lib/errors";
import { compressImageToOgSize } from "@/lib/compress-image";
import type { Room } from "@/lib/rooms";

export function RoomWinnerPhotoField({ room }: { room: Room }) {
  const generateUploadUrl = useAdminMutation(anyApi.rooms.generateRoomOgUploadUrl);
  const setPhoto = useAdminMutation(anyApi.rooms.setRoomWinnerPhoto);
  const clearPhoto = useAdminMutation(anyApi.rooms.clearRoomWinnerPhoto);
  const [busy, setBusy] = useState<string | null>(null);

  async function upload(slot: "landscape" | "portrait", file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("File harus berupa gambar.");
      return;
    }
    if (file.size > 1024 * 1024 * 5) {
      toast.error("Ukuran foto maks 5 MB.");
      return;
    }
    setBusy(slot);
    try {
      const uploadUrl = (await generateUploadUrl({})) as string;
      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!res.ok) throw new Error(`Upload gagal (HTTP ${res.status}).`);
      const json = (await res.json()) as { storageId: string };
      await setPhoto({ roomCode: room.roomCode, slot, storageId: json.storageId });
      toast.success(`Foto juara (${slot}) diupdate.`);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal upload foto."));
    } finally {
      setBusy(null);
    }
  }

  async function clear(slot: "landscape" | "portrait") {
    if (!confirm(`Hapus foto juara (${slot})?`)) return;
    try {
      await clearPhoto({ roomCode: room.roomCode, slot });
      toast.success("Foto dihapus.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal hapus foto."));
    }
  }

  const slots = [
    {
      key: "landscape" as const,
      label: "Landscape (desktop)",
      url: room.winnerPhotoLandscapeUrl,
      box: "h-20 w-36",
    },
    {
      key: "portrait" as const,
      label: "Portrait (mobile)",
      url: room.winnerPhotoPortraitUrl,
      box: "h-28 w-20",
    },
  ];

  return (
    <div className="space-y-3">
      <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
        Foto juara tampil di bagian <strong>Juara</strong> room (saat bracket Finished). Portrait
        otomatis dipakai di HP, landscape di desktop.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {slots.map((s) => (
          <div
            key={s.key}
            className="space-y-2 rounded-[12px] border border-[var(--line)] bg-[var(--surface-frame)] p-3"
          >
            <p className="text-[11px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              {s.label}
            </p>
            {s.url ? (
              <img
                src={s.url}
                alt={s.label}
                className={`${s.box} rounded-lg border border-[var(--line)] bg-[var(--surface)] object-cover`}
              />
            ) : (
              <div
                className={`${s.box} flex items-center justify-center rounded-lg border border-dashed border-[var(--line)] text-[10px] text-[var(--ink-muted)]`}
              >
                Belum ada
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <label
                className={
                  "soft-button-secondary inline-flex cursor-pointer items-center gap-1.5 text-xs " +
                  (busy === s.key ? "pointer-events-none opacity-60" : "")
                }
              >
                <Upload className="h-3.5 w-3.5" />
                {s.url ? "Ganti" : "Upload"}
                <input
                  type="file"
                  accept="image/*"
                  disabled={busy === s.key}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) upload(s.key, f);
                    e.target.value = "";
                  }}
                  className="hidden"
                />
              </label>
              {s.url && (
                <button
                  type="button"
                  onClick={() => clear(s.key)}
                  className="soft-button-secondary inline-flex items-center gap-1.5 text-xs"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus
                </button>
              )}
              {busy === s.key && (
                <span className="text-xs text-[var(--ink-muted)]">Mengupload…</span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function RoomOgImageField({ room }: { room: Room }) {
  const generateUploadUrl = useAdminMutation(anyApi.rooms.generateRoomOgUploadUrl);
  const setOgImage = useAdminMutation(anyApi.rooms.setRoomOgImage);
  const clearOgImage = useAdminMutation(anyApi.rooms.clearRoomOgImage);
  const [uploading, setUploading] = useState(false);
  // Two-phase status indicator so admin sees what the slow part is:
  // (1) compressing on the client (canvas redraw can take ~500 ms
  // for big PNGs), then (2) uploading the compressed JPEG to Convex.
  const [compressing, setCompressing] = useState(false);
  // Filename of the most recent upload IN THIS SESSION. Lost on
  // page reload because Convex storage doesn't preserve original
  // filenames — we fall back to a generic label after refresh.
  const [recentFilename, setRecentFilename] = useState<string | null>(null);

  async function onFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("File harus berupa gambar.");
      e.target.value = "";
      return;
    }
    // 10 MB hard cap on the RAW input. The compressor downsizes any
    // image to a 1200×630 JPEG ~250-300 KB before sending to Convex,
    // but we still bound the source so the canvas doesn't OOM the
    // browser tab on a phone-camera RAW.
    if (file.size > 1024 * 1024 * 10) {
      toast.error("Ukuran source max 10 MB. Compress dulu di luar.");
      e.target.value = "";
      return;
    }
    setCompressing(true);
    let blob: Blob;
    try {
      // Auto-compress to the canonical OG size + JPEG quality so the
      // resulting URL serves <300KB to WhatsApp / Discord crawlers.
      // See `compress-image.ts` for the cover-fit math + quality
      // rationale.
      blob = await compressImageToOgSize(file);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal kompres gambar."));
      e.target.value = "";
      setCompressing(false);
      return;
    }
    setCompressing(false);
    setUploading(true);
    try {
      // 3-step Convex storage upload: generate one-shot URL, POST
      // the bytes directly, then patch the room with the returned
      // storageId. Convex docs: https://docs.convex.dev/file-storage/upload-files
      const uploadUrl = (await generateUploadUrl({})) as string;
      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": "image/jpeg" },
        body: blob,
      });
      if (!res.ok) {
        throw new Error(`Upload gagal (HTTP ${res.status}).`);
      }
      const json = (await res.json()) as { storageId: string };
      await setOgImage({
        roomCode: room.roomCode,
        storageId: json.storageId,
      });
      setRecentFilename(file.name);
      const kb = Math.round(blob.size / 1024);
      toast.success(`OG image diupdate: ${file.name} (${kb} KB).`);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal upload OG image."));
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function onClear() {
    if (!confirm("Hapus OG image custom untuk room ini?")) return;
    try {
      await clearOgImage({ roomCode: room.roomCode });
      setRecentFilename(null);
      toast.success("OG image dihapus. Room akan pakai preview default.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal hapus OG image."));
    }
  }

  const hasImage = !!room.ogImageUrl;
  // Truncate long filenames so the button doesn't blow up the form.
  // Visible in tooltip via title attribute; full name still reachable.
  const shortenName = (name: string) => (name.length > 28 ? name.slice(0, 25) + "…" : name);

  return (
    <div className="space-y-3">
      {hasImage ? (
        <div className="flex items-start gap-3 rounded-[12px] border border-[var(--line)] bg-[var(--surface-frame)] p-3">
          <img
            src={room.ogImageUrl ?? undefined}
            alt="OG preview"
            className="h-20 w-36 shrink-0 rounded-lg border border-[var(--line)] bg-[var(--surface)] object-cover"
          />
          <div className="flex-1 space-y-1.5 min-w-0">
            <p className="text-xs font-semibold text-[var(--ink)] truncate">
              {recentFilename ?? "Image custom aktif"}
            </p>
            <p className="text-[11px] leading-relaxed text-[var(--ink-secondary)]">
              WhatsApp / Discord cache preview ~7 hari — share link dengan{" "}
              <code className="rounded bg-[var(--surface)] px-1 py-0.5 text-[10px]">?v=N</code> baru
              untuk force refresh.
            </p>
          </div>
        </div>
      ) : (
        <p className="rounded-[12px] border border-dashed border-[var(--line)] bg-[var(--surface-frame)] p-3 text-xs text-[var(--ink-muted)]">
          Belum ada OG image custom untuk room ini. Upload PNG/JPG biar share preview di WhatsApp /
          Discord nyesuain banner room.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label
          title={recentFilename ?? undefined}
          className={
            "soft-button-secondary inline-flex cursor-pointer items-center gap-1.5 text-xs " +
            (uploading || compressing ? "pointer-events-none opacity-60" : "")
          }
        >
          <Upload className="h-3.5 w-3.5" />
          {hasImage
            ? recentFilename
              ? `Ganti: ${shortenName(recentFilename)}`
              : "Ganti Image"
            : "Upload OG Image"}
          <input
            type="file"
            accept="image/*"
            disabled={uploading || compressing}
            onChange={onFileSelected}
            className="hidden"
          />
        </label>
        {hasImage && (
          <button
            type="button"
            onClick={onClear}
            disabled={uploading || compressing}
            className="soft-button-secondary inline-flex items-center gap-1.5 text-xs"
            title="Hapus OG image custom (kembalikan ke preview default)"
          >
            <X className="h-3.5 w-3.5" />
            Cancel
          </button>
        )}
        {compressing && <span className="text-xs text-[var(--ink-muted)]">Mengompres…</span>}
        {uploading && <span className="text-xs text-[var(--ink-muted)]">Mengupload…</span>}
      </div>

      <p className="text-[11px] leading-relaxed text-[var(--ink-muted)]">
        Drop gambar apapun (PNG / JPG, max 10 MB). Auto-compress ke <strong>1200×630px</strong> JPG
        biar WhatsApp render preview-nya. Title &amp; description otomatis nyesuain dari{" "}
        <code className="rounded bg-[var(--surface-frame)] px-1 py-0.5">room.title</code>.
      </p>
    </div>
  );
}
