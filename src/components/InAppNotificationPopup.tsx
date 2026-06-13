import {
  Bell,
  CalendarClock,
  Megaphone,
  Sparkles,
  Trophy,
  X,
} from "lucide-react";
import type React from "react";
import type { PlpNotificationType } from "@/lib/in-app-notifications";

type InAppNotificationPopupProps = {
  title: string;
  body: string;
  type: PlpNotificationType;
  ctaLabel: string;
  ctaHref: string;
  onDismiss: () => void;
  onCtaClick?: () => void;
};

const TYPE_META: Record<
  PlpNotificationType,
  {
    label: string;
    Icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
    accent: string;
    bg: string;
  }
> = {
  announcement: {
    label: "Info Admin",
    Icon: Megaphone,
    accent: "text-[#1F3A5F]",
    bg: "bg-[#1F3A5F]/10",
  },
  match_schedule: {
    label: "Jadwal Match",
    Icon: CalendarClock,
    accent: "text-emerald-700",
    bg: "bg-emerald-600/10",
  },
  match_reminder: {
    label: "Match Reminder",
    Icon: Bell,
    accent: "text-amber-700",
    bg: "bg-amber-500/15",
  },
  tournament_new: {
    label: "Turnamen Baru",
    Icon: Trophy,
    accent: "text-purple-700",
    bg: "bg-purple-600/10",
  },
  system: {
    label: "PLP Update",
    Icon: Sparkles,
    accent: "text-sky-700",
    bg: "bg-sky-600/10",
  },
};

export function InAppNotificationPopup({
  title,
  body,
  type,
  ctaLabel,
  ctaHref,
  onDismiss,
  onCtaClick,
}: InAppNotificationPopupProps) {
  const meta = TYPE_META[type];
  const Icon = meta.Icon;

  return (
    <div
      className="fixed inset-x-0 bottom-[5.75rem] z-50 px-3 sm:bottom-24 sm:px-4"
      role="status"
      aria-live="polite"
    >
      <div className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-[0_18px_60px_rgba(15,23,42,0.22)]">
        <div className="flex items-start gap-3 p-4">
          <div
            className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${meta.bg} ${meta.accent}`}
          >
            <Icon className="h-5 w-5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold tracking-wider text-[var(--ink-muted)] uppercase">
              {meta.label}
            </p>
            <h2 className="mt-0.5 text-sm font-extrabold leading-snug text-[var(--ink)]">
              {title}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
              {body}
            </p>
            <div className="mt-3 flex items-center gap-2">
              <a
                href={ctaHref}
                onClick={onCtaClick}
                className="soft-button-primary inline-flex min-h-0 items-center justify-center !rounded-xl !px-3 !py-2 text-xs"
              >
                {ctaLabel}
              </a>
              <button
                type="button"
                onClick={onDismiss}
                className="inline-flex min-h-9 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] px-3 text-xs font-bold text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink)]"
              >
                Nanti dulu
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            className="-mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-frame)] hover:text-[var(--ink)]"
            aria-label="Tutup notifikasi"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
