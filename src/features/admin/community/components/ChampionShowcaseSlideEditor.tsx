import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, ArrowDown, ArrowUp, Crown, Eye, EyeOff, Link as LinkIcon, Trash2, Upload } from "lucide-react";
import { extractErrorMessage } from "@/lib/errors";
import { logCommunityImageUploadStep } from "@/lib/community-image-upload";
import type { AdminChampionShowcaseSlide } from "../model";
import { SlidePreview, StatusPill } from "./SlidePreview";

export function ChampionShowcaseSlideEditor({
  slide,
  isFirst,
  isLast,
  onSave,
  onDelete,
  onUpload,
  onToggle,
  onMove,
  onFileSelected,
  onBannerImageRendered,
  onBannerImageFailed,
}: {
  slide: AdminChampionShowcaseSlide;
  isFirst: boolean;
  isLast: boolean;
  onSave: (patch: {
    seasonLabel: string;
    championTeamName: string;
    title: string | null;
    subtitle: string | null;
    ctaLabel: string | null;
    ctaHref: string | null;
    sortOrder: number;
    imageStorageId?: string;
    mobileImageStorageId?: string;
  }) => Promise<unknown>;
  onDelete: () => Promise<unknown>;
  onUpload: (
    file: File,
    target: "desktop" | "mobile",
    baselineUpdatedAt: number,
  ) => Promise<string>;
  onToggle: (isActive: boolean) => Promise<unknown>;
  onMove: (direction: "up" | "down") => Promise<unknown>;
  onFileSelected?: (
    file: File,
    showcaseId: string,
    imageStorageIdExists: boolean,
    baselineUpdatedAt: number,
  ) => void;
  onBannerImageRendered?: (slide: AdminChampionShowcaseSlide) => void;
  onBannerImageFailed?: (slide: AdminChampionShowcaseSlide) => void;
}) {
  const [seasonLabel, setSeasonLabel] = useState(slide.seasonLabel);
  const [championTeamName, setChampionTeamName] = useState(slide.championTeamName);
  const [title, setTitle] = useState(slide.title);
  const [subtitle, setSubtitle] = useState(slide.subtitle ?? "");
  const [ctaLabel, setCtaLabel] = useState(slide.ctaLabel ?? "");
  const [ctaHref, setCtaHref] = useState(slide.ctaHref ?? "");
  const [sortOrder, setSortOrder] = useState(String(slide.sortOrder));
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingImageStorageId, setPendingImageStorageId] = useState<string | null>(null);
  const [pendingMobileImageStorageId, setPendingMobileImageStorageId] = useState<string | null>(
    null,
  );
  const pendingImageUrlBaseline = useRef({
    desktop: slide.imageUrl,
    mobile: slide.mobileImageUrl,
  });
  const readbackBaseline = useRef(slide.updatedAt);
  const [readbackTarget, setReadbackTarget] = useState<"desktop" | "mobile" | null>(null);

  useEffect(() => {
    setSeasonLabel(slide.seasonLabel);
    setChampionTeamName(slide.championTeamName);
    setTitle(slide.title);
    setSubtitle(slide.subtitle ?? "");
    setCtaLabel(slide.ctaLabel ?? "");
    setCtaHref(slide.ctaHref ?? "");
    setSortOrder(String(slide.sortOrder));
  }, [slide]);

  useEffect(() => {
    if (
      pendingImageStorageId &&
      slide.imageUrl !== pendingImageUrlBaseline.current.desktop
    ) {
      setPendingImageStorageId(null);
    }
    if (
      pendingMobileImageStorageId &&
      slide.mobileImageUrl !== pendingImageUrlBaseline.current.mobile
    ) {
      setPendingMobileImageStorageId(null);
    }
  }, [pendingImageStorageId, pendingMobileImageStorageId, slide.imageUrl, slide.mobileImageUrl]);

  useEffect(() => {
    if (!readbackTarget || slide.updatedAt === readbackBaseline.current) return;
    const imageUrl = readbackTarget === "desktop" ? slide.imageUrl : slide.mobileImageUrl;
    if (readbackTarget === "desktop" && (!slide.hasImageStorageId || !imageUrl)) {
      logCommunityImageUploadStep(
        "readback",
        "FAIL",
        "CHAMPION_IMAGE_READBACK_MISSING",
        "Admin readback tidak menemukan imageStorageId.",
      );
      setReadbackTarget(null);
      return;
    }
    if (!imageUrl) return;
    logCommunityImageUploadStep("readback", "PASS", "CHAMPION_IMAGE_READBACK_CONFIRMED");
    setReadbackTarget(null);
  }, [
    readbackTarget,
    slide.hasImageStorageId,
    slide.id,
    slide.imageUrl,
    slide.mobileImageUrl,
    slide.updatedAt,
  ]);

  useEffect(() => {
    if (!readbackTarget) return;
    const timeout = window.setTimeout(() => {
      logCommunityImageUploadStep(
        "readback",
        "FAIL",
        "CHAMPION_IMAGE_READBACK_TIMEOUT",
        "Gambar belum terbaca kembali dari Community Settings.",
      );
      setReadbackTarget(null);
    }, 10000);
    return () => window.clearTimeout(timeout);
  }, [readbackTarget]);

  const runAction = async (
    action: string,
    fn: () => Promise<unknown>,
    success: string,
    failure: string,
  ): Promise<boolean> => {
    setBusyAction(action);
    setActionError(null);
    try {
      await fn();
      toast.success(success);
      return true;
    } catch (error) {
      const message = extractErrorMessage(error, failure);
      setActionError(message);
      toast.error(message);
      return false;
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <article className="soft-card-flat overflow-hidden p-4 sm:p-5">
      <div className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
        <div className="space-y-3">
          <SlidePreview
            imageUrl={slide.imageUrl}
            title={slide.championTeamName}
            subtitle={slide.subtitle ?? slide.title}
            badge={slide.seasonLabel}
            fallbackIcon={<Crown className="h-6 w-6" />}
            onImageLoad={onBannerImageRendered ? () => onBannerImageRendered(slide) : undefined}
            onImageError={onBannerImageFailed ? () => onBannerImageFailed(slide) : undefined}
          />
          <div className="grid grid-cols-2 gap-2">
            <label className="soft-button-secondary inline-flex cursor-pointer items-center justify-center gap-2 text-xs">
              <Upload className="h-4 w-4" />
              Banner
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={busyAction !== null}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    onFileSelected?.(file, slide.id, slide.hasImageStorageId, slide.updatedAt);
                    logCommunityImageUploadStep("file-input", "PASS", "IMAGE_FILE_SELECTED");
                    pendingImageUrlBaseline.current.desktop = slide.imageUrl;
                    readbackBaseline.current = slide.updatedAt;
                    setReadbackTarget("desktop");
                    void runAction(
                      "desktop-upload",
                      async () => {
                        const storageId = await onUpload(file, "desktop", readbackBaseline.current);
                        setPendingImageStorageId(storageId);
                      },
                      "Image champion showcase diupdate.",
                      "Gagal upload image champion showcase.",
                    ).then((ok) => {
                      if (!ok) {
                        setReadbackTarget(null);
                      }
                    });
                  } else {
                    logCommunityImageUploadStep(
                      "file-input",
                      "FAIL",
                      "IMAGE_FILE_NOT_SELECTED",
                      "Tidak ada file gambar yang dipilih.",
                    );
                  }
                  event.target.value = "";
                }}
              />
            </label>
            <label className="soft-button-secondary inline-flex cursor-pointer items-center justify-center gap-2 text-xs">
              <Upload className="h-4 w-4" />
              Mobile
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={busyAction !== null}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    logCommunityImageUploadStep("file-input", "PASS", "IMAGE_FILE_SELECTED");
                    pendingImageUrlBaseline.current.mobile = slide.mobileImageUrl;
                    readbackBaseline.current = slide.updatedAt;
                    setReadbackTarget("mobile");
                    void runAction(
                      "mobile-upload",
                      async () => {
                        const storageId = await onUpload(file, "mobile", readbackBaseline.current);
                        setPendingMobileImageStorageId(storageId);
                      },
                      "Mobile image champion showcase diupdate.",
                      "Gagal upload mobile image champion showcase.",
                    ).then((ok) => {
                      if (!ok) {
                        setReadbackTarget(null);
                      }
                    });
                  } else {
                    logCommunityImageUploadStep(
                      "file-input",
                      "FAIL",
                      "IMAGE_FILE_NOT_SELECTED",
                      "Tidak ada file gambar yang dipilih.",
                    );
                  }
                  event.target.value = "";
                }}
              />
            </label>
          </div>
          {actionError && (
            <p
              className="rounded-xl border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-700"
              role="alert"
            >
              {actionError}
            </p>
          )}

          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill active={slide.isActive} visible={slide.willAppearOnHomepage} />
              {slide.mobileImageUrl && (
                <span className="rounded-full bg-[var(--surface)] px-2.5 py-1 font-semibold text-[var(--ink-secondary)]">
                  Mobile image siap
                </span>
              )}
            </div>
            {slide.warning && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-amber-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{slide.warning}</span>
              </div>
            )}
            <p className="mt-3 font-semibold text-[var(--ink)]">CTA</p>
            <div className="mt-1 flex items-start gap-2 text-[var(--ink-secondary)]">
              <LinkIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="break-all">{slide.ctaHref ?? "Tidak ada CTA"}</span>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                void runAction(
                  "toggle",
                  () => onToggle(!slide.isActive),
                  slide.isActive ? "Showcase dinonaktifkan." : "Showcase diaktifkan.",
                  "Gagal ubah status showcase.",
                )
              }
              className={
                "inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold " +
                (slide.isActive
                  ? "bg-emerald-500/12 text-emerald-700 ring-1 ring-emerald-500/20"
                  : "bg-[var(--surface-frame)] text-[var(--ink-secondary)] ring-1 ring-[var(--line)]")
              }
            >
              {slide.isActive ? (
                <Eye className="h-3.5 w-3.5" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" />
              )}
              {slide.isActive ? "Aktif" : "Nonaktif"}
            </button>

            <button
              type="button"
              disabled={isFirst || busyAction !== null}
              onClick={() =>
                void runAction(
                  "move-up",
                  () => onMove("up"),
                  "Urutan showcase diupdate.",
                  "Gagal ubah urutan showcase.",
                )
              }
              className="soft-button-secondary inline-flex items-center gap-1.5 text-xs disabled:opacity-50"
            >
              <ArrowUp className="h-3.5 w-3.5" />
              Naik
            </button>
            <button
              type="button"
              disabled={isLast || busyAction !== null}
              onClick={() =>
                void runAction(
                  "move-down",
                  () => onMove("down"),
                  "Urutan showcase diupdate.",
                  "Gagal ubah urutan showcase.",
                )
              }
              className="soft-button-secondary inline-flex items-center gap-1.5 text-xs disabled:opacity-50"
            >
              <ArrowDown className="h-3.5 w-3.5" />
              Turun
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => {
                if (!confirm("Hapus champion showcase ini?")) return;
                void runAction(
                  "delete",
                  () => onDelete(),
                  "Champion showcase dihapus.",
                  "Gagal hapus showcase.",
                );
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-red-600/10 px-3 py-2 text-xs font-semibold text-red-700 ring-1 ring-red-600/15 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Hapus
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">Season Label</p>
              <input
                value={seasonLabel}
                onChange={(event) => setSeasonLabel(event.target.value)}
                className="soft-input mt-1.5 w-full"
              />
            </label>
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">Champion Team</p>
              <input
                value={championTeamName}
                onChange={(event) => setChampionTeamName(event.target.value)}
                className="soft-input mt-1.5 w-full"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">Title</p>
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Kosongin kalau mau auto dari nama tim"
                className="soft-input mt-1.5 w-full"
              />
            </label>
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">Sort Order</p>
              <input
                value={sortOrder}
                onChange={(event) => setSortOrder(event.target.value)}
                inputMode="numeric"
                className="soft-input mt-1.5 w-full"
              />
            </label>
          </div>

          <label className="block">
            <p className="text-xs font-semibold text-[var(--ink-muted)]">Subtitle</p>
            <textarea
              value={subtitle}
              onChange={(event) => setSubtitle(event.target.value)}
              rows={3}
              className="soft-input mt-1.5 w-full resize-none"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">CTA Label</p>
              <input
                value={ctaLabel}
                onChange={(event) => setCtaLabel(event.target.value)}
                placeholder="Lihat roster"
                className="soft-input mt-1.5 w-full"
              />
            </label>
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">CTA Href</p>
              <input
                value={ctaHref}
                onChange={(event) => setCtaHref(event.target.value)}
                placeholder="/season/1 atau https://..."
                className="soft-input mt-1.5 w-full"
              />
            </label>
          </div>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => {
              const imagePatch = {
                ...(pendingImageStorageId ? { imageStorageId: pendingImageStorageId } : {}),
                ...(pendingMobileImageStorageId
                  ? { mobileImageStorageId: pendingMobileImageStorageId }
                  : {}),
              };
              logCommunityImageUploadStep(
                "save-payload",
                "PASS",
                Object.keys(imagePatch).length > 0
                  ? "IMAGE_STORAGE_ID_INCLUDED"
                  : "IMAGE_STORAGE_ID_NOT_CHANGED",
              );
              void runAction(
                "save",
                () =>
                  onSave({
                    seasonLabel,
                    championTeamName,
                    title: title.trim() || null,
                    subtitle: subtitle.trim() || null,
                    ctaLabel: ctaLabel.trim() || null,
                    ctaHref: ctaHref.trim() || null,
                    sortOrder: Number.parseInt(sortOrder, 10) || 0,
                    ...imagePatch,
                  }),
                "Champion showcase disimpan.",
                "Gagal simpan champion showcase.",
              );
            }}
            className="soft-button-primary w-full disabled:opacity-50 sm:w-auto"
          >
            {busyAction === "save" ? "Nyimpen..." : "Simpan Showcase"}
          </button>
        </div>
      </div>
    </article>
  );
}
