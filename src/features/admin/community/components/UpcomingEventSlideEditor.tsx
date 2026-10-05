import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, ArrowDown, ArrowUp, CalendarClock, Eye, EyeOff, Link as LinkIcon, Trash2, Upload } from "lucide-react";
import { extractErrorMessage } from "@/lib/errors";
import type { AdminUpcomingEventSlide } from "../model";
import { SlidePreview, StatusPill } from "./SlidePreview";

export function UpcomingEventSlideEditor({
  slide,
  isFirst,
  isLast,
  onSave,
  onDelete,
  onUpload,
  onToggle,
  onMove,
}: {
  slide: AdminUpcomingEventSlide;
  isFirst: boolean;
  isLast: boolean;
  onSave: (patch: {
    title: string;
    subtitle: string | null;
    badge: string | null;
    ctaLabel: string | null;
    ctaHref: string | null;
    sortOrder: number;
    startsAt: number | null;
    endsAt: number | null;
  }) => Promise<unknown>;
  onDelete: () => Promise<unknown>;
  onUpload: (file: File, target: "desktop" | "mobile") => Promise<unknown>;
  onToggle: (isActive: boolean) => Promise<unknown>;
  onMove: (direction: "up" | "down") => Promise<unknown>;
}) {
  const [title, setTitle] = useState(slide.title);
  const [subtitle, setSubtitle] = useState(slide.subtitle ?? "");
  const [badge, setBadge] = useState(slide.badge ?? "");
  const [ctaLabel, setCtaLabel] = useState(slide.ctaLabel ?? "");
  const [ctaHref, setCtaHref] = useState(slide.ctaHref ?? "");
  const [sortOrder, setSortOrder] = useState(String(slide.sortOrder));
  const [startsAt, setStartsAt] = useState(formatDateTimeLocalInput(slide.startsAt));
  const [endsAt, setEndsAt] = useState(formatDateTimeLocalInput(slide.endsAt));
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    setTitle(slide.title);
    setSubtitle(slide.subtitle ?? "");
    setBadge(slide.badge ?? "");
    setCtaLabel(slide.ctaLabel ?? "");
    setCtaHref(slide.ctaHref ?? "");
    setSortOrder(String(slide.sortOrder));
    setStartsAt(formatDateTimeLocalInput(slide.startsAt));
    setEndsAt(formatDateTimeLocalInput(slide.endsAt));
  }, [slide]);

  const runAction = async (
    action: string,
    fn: () => Promise<unknown>,
    success: string,
    failure: string,
  ) => {
    setBusyAction(action);
    try {
      await fn();
      toast.success(success);
    } catch (error) {
      toast.error(extractErrorMessage(error, failure));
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
            title={slide.title}
            subtitle={slide.subtitle}
            badge={slide.badge}
            fallbackIcon={<CalendarClock className="h-6 w-6" />}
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
                    void runAction(
                      "desktop-upload",
                      () => onUpload(file, "desktop"),
                      "Image upcoming event diupdate.",
                      "Gagal upload image upcoming event.",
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
                    void runAction(
                      "mobile-upload",
                      () => onUpload(file, "mobile"),
                      "Mobile image upcoming event diupdate.",
                      "Gagal upload mobile image.",
                    );
                  }
                  event.target.value = "";
                }}
              />
            </label>
          </div>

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
                  slide.isActive ? "Slide dinonaktifkan." : "Slide diaktifkan.",
                  "Gagal ubah status slide.",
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
                  "Urutan slide diupdate.",
                  "Gagal ubah urutan slide.",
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
                  "Urutan slide diupdate.",
                  "Gagal ubah urutan slide.",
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
                if (!confirm("Hapus slide upcoming event ini?")) return;
                void runAction(
                  "delete",
                  () => onDelete(),
                  "Slide upcoming event dihapus.",
                  "Gagal hapus slide.",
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
              <p className="text-xs font-semibold text-[var(--ink-muted)]">Title</p>
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                className="soft-input mt-1.5 w-full"
              />
            </label>
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">Badge</p>
              <input
                value={badge}
                onChange={(event) => setBadge(event.target.value)}
                placeholder="Finals, Season 3, dst"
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
                placeholder="Lihat detail"
                className="soft-input mt-1.5 w-full"
              />
            </label>
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">CTA Href</p>
              <input
                value={ctaHref}
                onChange={(event) => setCtaHref(event.target.value)}
                placeholder="/jadwal atau https://..."
                className="soft-input mt-1.5 w-full"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">Sort Order</p>
              <input
                value={sortOrder}
                onChange={(event) => setSortOrder(event.target.value)}
                inputMode="numeric"
                className="soft-input mt-1.5 w-full"
              />
            </label>
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">Starts At</p>
              <input
                type="datetime-local"
                value={startsAt}
                onChange={(event) => setStartsAt(event.target.value)}
                className="soft-input mt-1.5 w-full"
              />
            </label>
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">Ends At</p>
              <input
                type="datetime-local"
                value={endsAt}
                onChange={(event) => setEndsAt(event.target.value)}
                className="soft-input mt-1.5 w-full"
              />
            </label>
          </div>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() =>
              void runAction(
                "save",
                () =>
                  onSave({
                    title,
                    subtitle: subtitle.trim() || null,
                    badge: badge.trim() || null,
                    ctaLabel: ctaLabel.trim() || null,
                    ctaHref: ctaHref.trim() || null,
                    sortOrder: Number.parseInt(sortOrder, 10) || 0,
                    startsAt: parseDateTimeLocalInput(startsAt),
                    endsAt: parseDateTimeLocalInput(endsAt),
                  }),
                "Slide upcoming event disimpan.",
                "Gagal simpan slide upcoming event.",
              )
            }
            className="soft-button-primary w-full disabled:opacity-50 sm:w-auto"
          >
            {busyAction === "save" ? "Nyimpen..." : "Simpan Slide"}
          </button>
        </div>
      </div>
    </article>
  );
}

function formatDateTimeLocalInput(value: number | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function parseDateTimeLocalInput(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
}
