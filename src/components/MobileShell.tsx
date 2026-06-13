// Mobile-first PWA shell with bottom tab nav.
//
// 5 tabs: Home / Jadwal / Map / History / Profile
//
// Used by member routes only. Admin routes (`/admin/*`) keep their
// existing desktop layout — bracket editor, distribution map admin
// view, etc. need wider screens.
//
// Responsive: bottom nav fixed on mobile, persists on tablet too.
// On large desktop (lg+), nav remains visible at bottom but content
// area is centered with max-width so it doesn't span ultra-wide.
//
// Accessibility: nav is <nav role="navigation"> with aria-label;
// active tab gets aria-current="page".

import { Link, useRouter } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Calendar, History, Home, MapPin, User } from "lucide-react";
import { InAppNotificationPopup } from "./InAppNotificationPopup";
import {
  clearPlpAppBadge,
  hasSeenInAppNotification,
  markInAppNotificationSeen,
  setPlpAppBadge,
} from "@/lib/in-app-notifications";

type TabSpec = {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  /** Match prefix → tab is active when pathname starts with this. */
  match: string;
};

const TABS: TabSpec[] = [
  { to: "/", label: "Home", icon: Home, match: "/" },
  { to: "/jadwal", label: "Jadwal", icon: Calendar, match: "/jadwal" },
  { to: "/map", label: "Map", icon: MapPin, match: "/map" },
  { to: "/history", label: "History", icon: History, match: "/history" },
  { to: "/profile", label: "Profil", icon: User, match: "/profile" },
];

function isActive(currentPath: string, match: string): boolean {
  if (match === "/") return currentPath === "/";
  return currentPath === match || currentPath.startsWith(match + "/");
}

export function MobileShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = router.state.location.pathname;

  return (
    <>
      <LiveAnnouncementPopup />

      {/* Content scrolls; bottom nav reserves 4rem on mobile. */}
      <div className="min-h-screen pb-[5.5rem] sm:pb-24">{children}</div>

      <nav
        role="navigation"
        aria-label="Navigasi utama"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--line)] bg-[var(--surface)]/95 px-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-2 backdrop-blur-md sm:px-4"
      >
        <ul className="mx-auto flex max-w-2xl items-stretch justify-around">
          {TABS.map((tab) => {
            const active = isActive(pathname, tab.match);
            const Icon = tab.icon;
            return (
              <li key={tab.to} className="flex-1">
                <Link
                  to={tab.to as never}
                  preload={false}
                  aria-current={active ? "page" : undefined}
                  className={
                    "flex min-h-[3.25rem] flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 transition-colors " +
                    (active
                      ? "bg-[var(--surface-frame)] text-[var(--ink)]"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]")
                  }
                >
                  <Icon
                    className={
                      "h-5 w-5 " +
                      (active ? "" : "opacity-80")
                    }
                    aria-hidden
                  />
                  <span
                    className={
                      "text-[10px] font-semibold leading-none tracking-wide " +
                      (active ? "" : "opacity-80")
                    }
                  >
                    {tab.label}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}

type LatestAnnouncement = {
  _id: string;
  title: string;
  body: string;
  link?: string;
  sentAt: number;
};

function LiveAnnouncementPopup() {
  const latest = useQuery(anyApi.push.listLatestAnnouncements, {
    limit: 1,
  }) as LatestAnnouncement[] | undefined;
  const baselineIdRef = useRef<string | null>(null);
  const [activeAnnouncement, setActiveAnnouncement] =
    useState<LatestAnnouncement | null>(null);

  useEffect(() => {
    const newest = latest?.[0];
    if (!newest) return;

    if (baselineIdRef.current === null) {
      baselineIdRef.current = newest._id;
      return;
    }
    if (baselineIdRef.current === newest._id) return;

    baselineIdRef.current = newest._id;
    const seenId = `announcement:${newest._id}`;
    void setPlpAppBadge(1);
    if (document.visibilityState !== "visible") return;
    if (hasSeenInAppNotification(seenId)) return;
    setActiveAnnouncement(newest);
  }, [latest]);

  if (!activeAnnouncement) return null;

  const seenId = `announcement:${activeAnnouncement._id}`;
  const markSeen = () => {
    markInAppNotificationSeen(seenId);
    void clearPlpAppBadge();
    setActiveAnnouncement(null);
  };

  return (
    <InAppNotificationPopup
      type="announcement"
      title="Pak! Ada info baru"
      body={
        activeAnnouncement.title ||
        "Cek announcement terbaru biar nggak kelewat update turnamen."
      }
      ctaLabel="Baca Info"
      ctaHref={activeAnnouncement.link || "/"}
      onDismiss={markSeen}
      onCtaClick={markSeen}
    />
  );
}
