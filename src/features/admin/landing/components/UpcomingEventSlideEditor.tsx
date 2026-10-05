import { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../../../../convex/_generated/api";
import { ArrowLeft, ArrowRight, Eye, EyeOff, Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { extractErrorMessage } from "@/lib/errors";
import { optimizePublicImageUpload } from "@/lib/public-image-upload";
import { readUploadedStorageId, type UpcomingEventSlideRow } from "../model";
import { AssetImagePreview, Field } from "./AssetFields";

export function UpcomingEventSlideEditor({
  adminToken,
  slide,
  disableMoveLeft,
  disableMoveRight,
  onMoveLeft,
  onMoveRight,
}: {
  adminToken: string | null;
  slide: UpcomingEventSlideRow;
  disableMoveLeft: boolean;
  disableMoveRight: boolean;
  onMoveLeft: () => void;
  onMoveRight: () => void;
}) {
  const [label, setLabel] = useState(slide.label);
  const [description, setDescription] = useState(slide.description);
  const [altText, setAltText] = useState(slide.altText);
  const [caption, setCaption] = useState(slide.caption ?? "");
  const [busy, setBusy] = useState<
    "save" | "desktop-upload" | "mobile-upload" | "active" | "delete" | null
  >(null);
  const desktopFileInputRef = useRef<HTMLInputElement>(null);
  const mobileFileInputRef = useRef<HTMLInputElement>(null);
  const generateUploadUrl = useMutation(api.landingAssets.generateUploadUrl);
  const updateSlide = useMutation(api.landingAssets.updateUpcomingEventSlide);
  const setSlideImage = useMutation(api.landingAssets.setUpcomingEventSlideImage);
  const setSlideActive = useMutation(api.landingAssets.setUpcomingEventSlideActive);
  const deleteSlide = useMutation(api.landingAssets.deleteUpcomingEventSlide);

  useEffect(() => {
    setLabel(slide.label);
    setDescription(slide.description);
    setAltText(slide.altText);
    setCaption(slide.caption ?? "");
  }, [slide.altText, slide.caption, slide.description, slide.label]);

  async function persistMetadata() {
    if (!adminToken) throw new Error("Sesi admin tidak valid.");
    const result = await updateSlide({
      adminToken,
      id: slide.id,
      label,
      description,
      altText,
      caption: caption || undefined,
    });
    if (result.ok !== true) throw new Error("Metadata slide tidak berhasil disimpan.");
  }

  async function save() {
    setBusy("save");
    try {
      await persistMetadata();
      toast.success("Slide disimpan.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal menyimpan slide."));
    } finally {
      setBusy(null);
    }
  }

  async function upload(file: File, imageSlot: 1 | 2) {
    if (!adminToken) return toast.error("Sesi admin tidak valid.");
    if (!file.type.startsWith("image/")) return toast.error("File harus berupa gambar.");
    setBusy(imageSlot === 1 ? "desktop-upload" : "mobile-upload");
    try {
      await persistMetadata();
      const uploadBody = await optimizePublicImageUpload(file);
      const uploadUrl = await generateUploadUrl({ adminToken });
      const response = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": uploadBody.type },
        body: uploadBody,
      });
      if (!response.ok) throw new Error("Upload banner gagal.");
      const storageId = readUploadedStorageId(await response.json());
      const result = await setSlideImage({
        adminToken,
        id: slide.id,
        storageId,
        imageSlot,
      });
      if (result.ok !== true) throw new Error("Banner tidak berhasil dikaitkan ke slide.");
      toast.success(imageSlot === 1 ? "Desktop banner disimpan." : "Mobile banner disimpan.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal upload banner."));
    } finally {
      setBusy(null);
      if (desktopFileInputRef.current) desktopFileInputRef.current.value = "";
      if (mobileFileInputRef.current) mobileFileInputRef.current.value = "";
    }
  }

  async function toggleActive() {
    if (!adminToken) return toast.error("Sesi admin tidak valid.");
    setBusy("active");
    try {
      await persistMetadata();
      const result = await setSlideActive({
        adminToken,
        id: slide.id,
        isActive: !slide.isActive,
      });
      if (result.ok !== true) throw new Error("Status slide tidak berubah.");
      toast.success(slide.isActive ? "Slide dinonaktifkan." : "Slide diaktifkan.");
    } catch (err) {
      toast.error(
        extractErrorMessage(
          err,
          slide.isActive ? "Gagal menonaktifkan slide." : "Gagal mengaktifkan slide.",
        ),
      );
    } finally {
      setBusy(null);
    }
  }

  async function confirmDelete() {
    if (!adminToken) return toast.error("Sesi admin tidak valid.");
    setBusy("delete");
    try {
      const result = await deleteSlide({ adminToken, id: slide.id });
      if (result.ok !== true) throw new Error("Slide tidak berhasil dihapus.");
      toast.success("Slide dihapus.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal menghapus slide."));
    } finally {
      setBusy(null);
    }
  }

  const disabled = busy !== null;
  const displayName = (label ?? "").trim() || (slide?.label ?? "").trim() || "Slide tanpa nama";

  return (
    <article className="rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
      <div className="grid gap-4 sm:grid-cols-[minmax(180px,240px)_minmax(0,1fr)]">
        <div>
          <AssetImagePreview
            label={displayName}
            imageUrl={slide.imageUrl ?? null}
            recommendedRatio="16:7"
          />
          {!slide.hasImage ? (
            <p className="mt-2 text-xs font-semibold text-amber-700">
              Banner belum ada. Slide tidak dapat diaktifkan.
            </p>
          ) : null}
        </div>
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              Upcoming Event
            </p>
            <span
              className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase ${
                slide.isActive
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700"
                  : "border-zinc-500/25 bg-zinc-500/10 text-zinc-700"
              }`}
            >
              {slide.isActive ? "Active" : "Inactive"}
            </span>
          </div>
          <h3 className="text-base font-bold text-[var(--ink)]">{displayName}</h3>
          <p className="text-[11px] font-semibold text-[var(--ink-muted)]">
            Ratio rekomendasi: 16:7 · Urutan {(slide?.sortOrder ?? 0) + 1}
          </p>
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
        </div>
      </div>

      <input
        ref={desktopFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(file, 1);
        }}
      />
      <input
        ref={mobileFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(file, 2);
        }}
      />
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => desktopFileInputRef.current?.click()}
          disabled={disabled}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-semibold text-[var(--ink)] disabled:opacity-60"
        >
          {busy === "desktop-upload" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Upload className="h-4 w-4" />
          )}
          {slide.hasImage ? "Replace Desktop Banner" : "Upload Desktop Banner"}
        </button>
        <button
          type="button"
          onClick={() => mobileFileInputRef.current?.click()}
          disabled={disabled}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-semibold text-[var(--ink)] disabled:opacity-60"
        >
          {busy === "mobile-upload" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Upload className="h-4 w-4" />
          )}
          {slide.mobileImageUrl ? "Replace Mobile Banner" : "Upload Mobile Banner"}
        </button>
        <button
          type="button"
          onClick={() => void save()}
          disabled={disabled}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--action)] px-3 text-sm font-semibold text-white disabled:opacity-60"
        >
          {busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Save
        </button>
        <button
          type="button"
          onClick={() => void toggleActive()}
          disabled={disabled}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-semibold text-[var(--ink)] disabled:opacity-60"
        >
          {busy === "active" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : slide.isActive ? (
            <EyeOff className="h-4 w-4" />
          ) : (
            <Eye className="h-4 w-4" />
          )}
          {slide.isActive ? "Deactivate" : "Activate"}
        </button>
        <button
          type="button"
          onClick={onMoveLeft}
          disabled={disabled || disableMoveLeft}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-semibold text-[var(--ink)] disabled:opacity-50"
        >
          <ArrowLeft className="h-4 w-4" /> Move Left
        </button>
        <button
          type="button"
          onClick={onMoveRight}
          disabled={disabled || disableMoveRight}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-semibold text-[var(--ink)] disabled:opacity-50"
        >
          Move Right <ArrowRight className="h-4 w-4" />
        </button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <button
              type="button"
              disabled={disabled}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 text-sm font-semibold text-rose-700 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" /> Delete Slide
            </button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete slide “{displayName}”?</AlertDialogTitle>
              <AlertDialogDescription>
                Slide akan hilang dari admin dan carousel publik. File storage tidak dihapus
                otomatis.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Batal</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => void confirmDelete()}
                className="bg-rose-600 text-white hover:bg-rose-700"
              >
                Ya, Delete Slide
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </article>
  );
}
