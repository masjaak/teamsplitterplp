import type { ReactNode } from "react";

export function EmptySliderState({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return (
    <div className="mt-4 rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--surface-frame)] px-4 py-5 text-sm text-[var(--ink-secondary)]">
      <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--ink-muted)]">
        {icon}
      </div>
      <p className="font-semibold text-[var(--ink)]">{title}</p>
      <p className="mt-1">{body}</p>
    </div>
  );
}

export function SlidePreview({
  imageUrl,
  title,
  subtitle,
  badge,
  fallbackIcon,
  onImageLoad,
  onImageError,
}: {
  imageUrl: string | null;
  title: string;
  subtitle?: string | null;
  badge?: string | null;
  fallbackIcon: React.ReactNode;
  onImageLoad?: () => void;
  onImageError?: () => void;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)]">
      <div className="relative aspect-[4/5] w-full">
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={title}
            className="h-full w-full object-cover"
            onLoad={onImageLoad}
            onError={onImageError}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[var(--surface)] px-4 text-center text-[var(--ink-muted)]">
            {fallbackIcon}
            <span className="text-xs font-semibold">Image belum diisi</span>
          </div>
        )}
      </div>
      <div className="space-y-1 px-3 py-3">
        {badge && (
          <span className="inline-flex rounded-full bg-[var(--ink)]/8 px-2.5 py-1 text-[10px] font-semibold tracking-wider uppercase text-[var(--ink-secondary)]">
            {badge}
          </span>
        )}
        <p className="text-sm font-bold leading-tight text-[var(--ink)]">{title}</p>
        {subtitle && (
          <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">{subtitle}</p>
        )}
      </div>
    </div>
  );
}

export function StatusPill({ active, visible }: { active: boolean; visible: boolean }) {
  const className = active
    ? visible
      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700"
      : "border-amber-500/35 bg-amber-500/10 text-amber-700"
    : "border-slate-300 bg-slate-100 text-slate-600";

  return (
    <span
      className={
        "inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-semibold tracking-wider uppercase " +
        className
      }
    >
      {active ? (visible ? "Live di homepage" : "Aktif tapi tertahan") : "Nonaktif"}
    </span>
  );
}
