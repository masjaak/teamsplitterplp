import { useState, useRef } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { Loader2, Upload, Trash2, ImageIcon } from "lucide-react";
import { getAdminToken } from "@/lib/admin-auth";
import { extractErrorMessage } from "@/lib/errors";

// ---------------------------------------------------------------------------
// Media Tab
// ---------------------------------------------------------------------------

export function MediaTab({ productId }: { productId: Id<"merchProducts"> }) {
  const adminToken = getAdminToken() ?? "";
  const [uploading, setUploading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const product = useQuery(api.merch.getProductWithImages, { adminToken, id: productId });
  const generateUploadUrl = useMutation(api.merch.generateUploadUrl);
  const attachImage = useMutation(api.merch.attachImage);
  const removeImage = useMutation(api.merch.removeImage);
  const reorderImages = useMutation(api.merch.reorderImages);

  const handleUpload = async (file: File, role: "cover" | "gallery") => {
    if (!file.type.startsWith("image/")) {
      setToast("File harus berupa gambar.");
      setTimeout(() => setToast(null), 3000);
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setToast("Ukuran gambar maksimal 5MB.");
      setTimeout(() => setToast(null), 3000);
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
      if (!res.ok) throw new Error("Upload gagal.");
      const { storageId } = (await res.json()) as { storageId: Id<"_storage"> };
      await attachImage({ adminToken, productId, storageId, role });
      setToast("Gambar berhasil diupload");
    } catch (err) {
      setToast(extractErrorMessage(err, "Upload gagal"));
    } finally {
      setUploading(false);
      setTimeout(() => setToast(null), 3000);
    }
  };

  const handleRemove = async (imageId: Id<"merchProductImages">) => {
    try {
      await removeImage({ adminToken, imageId });
      setToast("Gambar dihapus");
    } catch (err) {
      setToast(extractErrorMessage(err, "Gagal menghapus"));
    }
    setTimeout(() => setToast(null), 3000);
  };

  const handleReorder = async (imageIds: Id<"merchProductImages">[]) => {
    try {
      await reorderImages({ adminToken, productId, imageIds });
    } catch (err) {
      setToast(extractErrorMessage(err, "Gagal mengatur urutan"));
      setTimeout(() => setToast(null), 3000);
    }
  };

  const coverImages = product?.images?.filter((img) => img.role === "cover") ?? [];
  const galleryImages = product?.images?.filter((img) => img.role === "gallery") ?? [];

  return (
    <div className="space-y-6">
      {toast && (
        <div className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white">{toast}</div>
      )}

      {/* Cover */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
        <div className="flex items-center justify-between mb-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">Cover Image</p>
          {!product && <Loader2 className="h-4 w-4 animate-spin text-[var(--ink-muted)]" />}
        </div>
        <div className="flex flex-wrap gap-3">
          {coverImages.length > 0 ? coverImages.map((img) => (
            <div key={String(img._id)} className="relative h-32 w-32 overflow-hidden rounded-xl border border-[var(--line)]">
              {img.url ? (
                <img src={img.url} alt={img.alt} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center bg-[var(--surface-frame)]">
                  <ImageIcon className="h-6 w-6 text-[var(--ink-muted)]" />
                </div>
              )}
              <button
                type="button"
                onClick={() => handleRemove(img._id)}
                className="absolute right-1 top-1 rounded-lg bg-black/50 p-1 text-white hover:bg-black/70"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          )) : (
            <div className="flex h-32 w-32 items-center justify-center rounded-xl border border-dashed border-[var(--line-strong)] bg-[var(--surface-frame)]">
              <p className="text-[11px] text-[var(--ink-muted)]">Cover belum tersedia</p>
            </div>
          )}
          <UploadButton
            uploading={uploading}
            onClick={() => fileInputRef.current?.click()}
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleUpload(file, "cover");
              e.target.value = "";
            }}
          />
        </div>
      </div>

      {/* Gallery */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
        <div className="flex items-center justify-between mb-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">Gallery</p>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => {
                const ids = [...galleryImages, ...coverImages].map((img) => img._id);
                if (ids.length > 0) handleReorder(ids);
              }}
              className="rounded-lg border border-[var(--line)] px-2 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-frame)]"
            >
              Atur Urutan
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          {galleryImages.map((img, index) => (
            <div key={String(img._id)} className="relative h-24 w-24 overflow-hidden rounded-xl border border-[var(--line)]">
              <span className="absolute left-1 top-1 rounded bg-black/50 px-1.5 py-0.5 text-[10px] text-white">
                {index + 1}
              </span>
              {img.url ? (
                <img src={img.url} alt={img.alt} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center bg-[var(--surface-frame)]">
                  <ImageIcon className="h-5 w-5 text-[var(--ink-muted)]" />
                </div>
              )}
              <button
                type="button"
                onClick={() => handleRemove(img._id)}
                className="absolute right-1 top-1 rounded-lg bg-black/50 p-1 text-white hover:bg-black/70"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
          <UploadButton
            uploading={uploading}
            onClick={() => {
              const input = document.createElement("input");
              input.type = "file";
              input.accept = "image/*";
              input.onchange = (e) => {
                const file = (e.target as HTMLInputElement).files?.[0];
                if (file) handleUpload(file, "gallery");
              };
              input.click();
            }}
          />
        </div>
      </div>
    </div>
  );
}

function UploadButton({
  uploading,
  onClick,
}: {
  uploading: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={uploading}
      className="inline-flex h-32 w-32 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--line-strong)] bg-[var(--surface-frame)] text-[var(--ink-muted)] transition-colors hover:border-[var(--ink-muted)] hover:text-[var(--ink-secondary)] disabled:opacity-50"
    >
      {uploading ? (
        <Loader2 className="h-6 w-6 animate-spin" />
      ) : (
        <>
          <Upload className="h-6 w-6" />
          <span className="text-[11px] font-medium">Upload</span>
        </>
      )}
    </button>
  );
}
