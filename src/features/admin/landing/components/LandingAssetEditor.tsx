import { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../../../../convex/_generated/api";
import type { Id } from "../../../../../convex/_generated/dataModel";
import { Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { extractErrorMessage } from "@/lib/errors";
import { optimizePublicImageUpload } from "@/lib/public-image-upload";
import { readUploadedStorageId, type LandingAssetRow } from "../model";
import { AssetImagePreview, Field } from "./AssetFields";

export function LandingAssetEditor({
  adminToken,
  asset,
}: {
  adminToken: string | null;
  asset: LandingAssetRow;
}) {
  const [label, setLabel] = useState(asset.label);
  const [description, setDescription] = useState(asset.description);
  const [altText, setAltText] = useState(asset.altText);
  const [caption, setCaption] = useState(asset.caption);
  const image2 = asset.images?.find((image) => image.sortOrder === 2);
  const [altText2, setAltText2] = useState(image2?.altText ?? asset.altText);
  const [caption2, setCaption2] = useState(image2?.caption ?? "");
  const [isActive, setIsActive] = useState(asset.isActive);
  const [saving, setSaving] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<1 | 2 | null>(null);
  const fileInputRef1 = useRef<HTMLInputElement | null>(null);
  const fileInputRef2 = useRef<HTMLInputElement | null>(null);
  const generateUploadUrl = useMutation(api.landingAssets.generateUploadUrl);
  const upsertAsset = useMutation(api.landingAssets.upsert);
  const removeImage = useMutation(api.landingAssets.removeImage);

  useEffect(() => {
    setLabel(asset.label);
    setDescription(asset.description);
    setAltText(asset.altText);
    setCaption(asset.caption);
    const nextImage2 = asset.images?.find((image) => image.sortOrder === 2);
    setAltText2(nextImage2?.altText ?? asset.altText);
    setCaption2(nextImage2?.caption ?? "");
    setIsActive(asset.isActive);
  }, [asset]);

  const supportsSlider =
    asset.slotKey === "tournament_visual" ||
    asset.slotKey === "mabar_moment_visual" ||
    asset.slotKey === "photo_story_visual";
  const primaryImageLabel = supportsSlider ? "Image 1" : asset.label;
  const primaryImageButtonLabel = asset.hasImage
    ? `Replace ${supportsSlider ? "Image 1" : asset.label}`
    : `Upload ${supportsSlider ? "Image 1" : asset.label}`;

  async function save(storageId?: Id<"_storage">, imageSlot: 1 | 2 = 1) {
    if (!adminToken) {
      toast.error("Sesi admin tidak valid.");
      return;
    }
    setSaving(true);
    try {
      await upsertAsset({
        adminToken,
        slotKey: asset.slotKey,
        label,
        description,
        altText: imageSlot === 2 ? altText2 : altText,
        caption: imageSlot === 2 ? caption2 : caption,
        isActive,
        ...(storageId ? { storageId } : {}),
        imageSlot,
      });
      toast.success(storageId ? "Image slot diganti." : "Image slot disimpan.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal simpan image slot."));
    } finally {
      setSaving(false);
    }
  }

  async function upload(file: File, imageSlot: 1 | 2) {
    if (!adminToken) {
      toast.error("Sesi admin tidak valid.");
      return;
    }
    if (!file.type.startsWith("image/")) {
      toast.error("File harus berupa gambar.");
      return;
    }
    setUploadingSlot(imageSlot);
    try {
      const uploadBody = await optimizePublicImageUpload(file);
      const uploadUrl = await generateUploadUrl({ adminToken });
      const response = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": uploadBody.type },
        body: uploadBody,
      });
      if (!response.ok) throw new Error("Upload gagal.");
      await save(readUploadedStorageId(await response.json()), imageSlot);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal upload image."));
    } finally {
      setUploadingSlot(null);
      if (fileInputRef1.current) fileInputRef1.current.value = "";
      if (fileInputRef2.current) fileInputRef2.current.value = "";
    }
  }

  async function remove() {
    if (!adminToken) {
      toast.error("Sesi admin tidak valid.");
      return;
    }
    setSaving(true);
    try {
      await removeImage({ adminToken, slotKey: asset.slotKey });
      setIsActive(false);
      toast.success("Image slot dihapus dan dinonaktifkan.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal hapus image slot."));
    } finally {
      setSaving(false);
    }
  }

  async function removeSecondImage() {
    if (!adminToken) {
      toast.error("Sesi admin tidak valid.");
      return;
    }
    setSaving(true);
    try {
      await removeImage({ adminToken, slotKey: asset.slotKey, imageSlot: 2 });
      toast.success("Image 2 dihapus. Landing kembali statis kalau hanya Image 1 aktif.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal hapus image 2."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className="rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
      <div className="grid gap-4 sm:grid-cols-[minmax(180px,240px)_minmax(0,1fr)]">
        <div className={supportsSlider ? "grid gap-2" : ""}>
          <AssetImagePreview
            label={primaryImageLabel}
            imageUrl={
              asset.images?.find((image) => image.sortOrder === 1)?.imageUrl ?? asset.imageUrl
            }
            recommendedRatio={asset.recommendedRatio}
          />
          {supportsSlider ? (
            <AssetImagePreview
              label="Image 2"
              imageUrl={image2?.imageUrl ?? null}
              recommendedRatio={asset.recommendedRatio}
            />
          ) : null}
        </div>

        <div className="min-w-0 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              {asset.section}
            </p>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--ink-secondary)]">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(event) => setIsActive(event.target.checked)}
                className="h-4 w-4 rounded border-[var(--line)]"
              />
              Active
            </label>
          </div>
          <div>
            <h3 className="text-base font-bold text-[var(--ink)]">{asset.title}</h3>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
              {asset.helperText}
            </p>
            <p className="mt-1 text-[11px] font-semibold text-[var(--ink-muted)]">
              Ratio rekomendasi: {asset.recommendedRatio}
              {asset.isRequired ? " · Required" : ""}
            </p>
            {supportsSlider ? (
              <p className="mt-1 text-[11px] font-bold text-[var(--ink-muted)]">
                {asset.sliderActive
                  ? "2 images aktif — slider aktif"
                  : asset.hasImage
                    ? "1 image aktif"
                    : "Belum ada image aktif"}
              </p>
            ) : null}
          </div>

          <Field label="Slot label">
            <input
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              className="soft-input min-h-11 text-sm"
            />
          </Field>
          <Field label="Description">
            <input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className="soft-input min-h-11 text-sm"
            />
          </Field>
          <Field label="Alt text">
            <input
              value={altText}
              onChange={(event) => setAltText(event.target.value)}
              className="soft-input min-h-11 text-sm"
            />
          </Field>
          <Field label="Caption">
            <input
              value={caption}
              onChange={(event) => setCaption(event.target.value)}
              className="soft-input min-h-11 text-sm"
            />
          </Field>
          {supportsSlider ? (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
              <p className="text-[11px] font-bold tracking-wide text-[var(--ink-muted)] uppercase">
                Image 2 metadata
              </p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <Field label="Alt text image 2">
                  <input
                    value={altText2}
                    onChange={(event) => setAltText2(event.target.value)}
                    className="soft-input min-h-10 text-sm"
                  />
                </Field>
                <Field label="Caption image 2">
                  <input
                    value={caption2}
                    onChange={(event) => setCaption2(event.target.value)}
                    className="soft-input min-h-10 text-sm"
                  />
                </Field>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <input
          ref={fileInputRef1}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file, 1);
          }}
        />
        <input
          ref={fileInputRef2}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file, 2);
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef1.current?.click()}
          disabled={uploadingSlot !== null || saving}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-semibold text-[var(--ink)] disabled:opacity-60"
        >
          {uploadingSlot === 1 ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Upload className="h-4 w-4" />
          )}
          {primaryImageButtonLabel}
        </button>
        {supportsSlider ? (
          <button
            type="button"
            onClick={() => fileInputRef2.current?.click()}
            disabled={uploadingSlot !== null || saving}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-semibold text-[var(--ink)] disabled:opacity-60"
          >
            {uploadingSlot === 2 ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            {image2?.imageUrl ? "Replace Image 2" : "Upload Image 2"}
          </button>
        ) : null}
        {supportsSlider ? (
          <button
            type="button"
            onClick={() => void save(undefined, 2)}
            disabled={saving || uploadingSlot !== null || !image2?.imageUrl}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--action)] px-3 text-sm font-semibold text-white disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Save Image 2
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || uploadingSlot !== null}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--action)] px-3 text-sm font-semibold text-white disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Save
        </button>
        <button
          type="button"
          onClick={() => void remove()}
          disabled={saving || uploadingSlot !== null || !asset.hasImage}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 text-sm font-semibold text-rose-700 disabled:opacity-50"
        >
          <Trash2 className="h-4 w-4" />
          {supportsSlider ? "Remove" : `Remove ${asset.label}`}
        </button>
        {supportsSlider ? (
          <button
            type="button"
            onClick={() => void removeSecondImage()}
            disabled={saving || uploadingSlot !== null || !image2?.imageUrl}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 text-sm font-semibold text-rose-700 disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" />
            Remove Image 2
          </button>
        ) : null}
      </div>
    </article>
  );
}
