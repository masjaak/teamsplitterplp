// Mobile-first PWA shell with bottom tab nav.
//
// 5 tabs: Home / Room / Map / History / Profile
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
import { useClerk } from "@clerk/tanstack-react-start";
import {
  Bell,
  Clock,
  GameController,
  House,
  IdentificationCard,
  MapTrifold,
} from "@phosphor-icons/react/ssr";
import { InAppNotificationPopup } from "./InAppNotificationPopup";
import { RouteErrorBoundary } from "./RouteErrorBoundary";
import {
  clearPlpAppBadge,
  hasSeenInAppNotification,
  markInAppNotificationSeen,
  setPlpAppBadge,
} from "@/lib/in-app-notifications";
import { resolveMemberTab, type MemberTab } from "@/lib/member-shell";
import { formatUnreadBadge, unreadInboxLabel, type UnreadSummary } from "@/lib/notification-center";

type TabSpec = {
  id: MemberTab;
  to: string;
  label: string;
  icon: React.ComponentType<{ size?: number; "aria-hidden"?: boolean }>;
};

const TABS: TabSpec[] = [
  { id: "home", to: "/home", label: "Home", icon: House },
  { id: "room", to: "/jadwal", label: "Room", icon: GameController },
  { id: "map", to: "/map", label: "Map", icon: MapTrifold },
  { id: "history", to: "/history", label: "History", icon: Clock },
  { id: "profile", to: "/profile", label: "Profil", icon: IdentificationCard },
];

const PENDING_REVIEW_TABS: TabSpec[] = [
  { id: "home", to: "/home", label: "Home", icon: House },
  { id: "inbox", to: "/inbox", label: "Inbox", icon: Bell },
  { id: "profile", to: "/profile", label: "Profil", icon: IdentificationCard },
];

export function MobileShell({
  children,
  pendingReview = false,
}: {
  children: ReactNode;
  pendingReview?: boolean;
}) {
  const router = useRouter();
  const pathname = router.state.location.pathname;
  const activeTab = resolveMemberTab(pathname);

  const visibleTabs = pendingReview ? PENDING_REVIEW_TABS : TABS;

  return (
    <>
      {!pendingReview && <LiveAnnouncementPopup />}

      <div className="plp-app-shell">
        {/* Content scrolls; bottom nav reserves 4rem on mobile. */}
        <div className="plp-app-content min-h-screen pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:pb-[calc(6rem+env(safe-area-inset-bottom))]">
          <header className="plp-app-header sticky top-0 z-30">
            <div className="plp-app-header-inner flex items-center">
              <Link to="/home" preload={false} className="plp-app-brand" aria-label="Pak Login Pak">
                <img src="/plp-logo.png" alt="" width={32} height={32} />
                <span>Pak Login Pak</span>
              </Link>
              <nav className="plp-desktop-nav" aria-label="Navigasi member">
                {visibleTabs.map((tab) => {
                  const active = activeTab === tab.id;
                  const Icon = tab.icon;
                  return (
                    <Link
                      key={`desktop-${tab.to}`}
                      to={tab.to as never}
                      preload={false}
                      aria-current={active ? "page" : undefined}
                    >
                      <Icon size={20} aria-hidden />
                      <span>{tab.label}</span>
                    </Link>
                  );
                })}
              </nav>
              <div className="plp-app-header-actions">
                <RouteErrorBoundary fallback={null}>
                  <InboxBell />
                </RouteErrorBoundary>
                <AccountButton />
              </div>
            </div>
          </header>
          {children}
          {/* Pen eD5RS "App footer" — present from 768 (iPcEU) upward. */}
          <footer className="plp-m-footer">Pak Login Pak · Waktu keluarga tetap utama.</footer>
        </div>

        <nav
          role="navigation"
          aria-label="Navigasi utama"
          className="plp-mobile-nav fixed inset-x-0 bottom-0 z-40"
        >
          <ul className="flex items-stretch">
            {visibleTabs.map((tab) => {
              const active = activeTab === tab.id;
              const Icon = tab.icon;
              return (
                <li key={tab.to} className="flex-1">
                  <Link
                    to={tab.to as never}
                    preload={false}
                    aria-current={active ? "page" : undefined}
                    className="flex flex-col items-center justify-center"
                  >
                    <Icon size={20} aria-hidden />
                    <span>{tab.label}</span>
                    {active && <span className="plp-m-nav-indicator" aria-hidden />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </>
  );
}

function AccountButton() {
  const clerk = useClerk();
  return (
    <button type="button" className="plp-m-btn plp-m-btn--secondary plp-m-account" onClick={() => clerk.openUserProfile()}>
      Akun
    </button>
  );
}

function InboxBell() {
  const summary = useQuery(anyApi.notifications.unreadSummary, {}) as UnreadSummary | undefined;
  const current = summary ?? { count: 0, capped: false };
  const badge = formatUnreadBadge(current);

  return (
    <Link
      to="/inbox"
      preload={false}
      aria-label={unreadInboxLabel(current)}
      className="plp-m-inbox relative inline-flex h-11 w-11 shrink-0 items-center justify-center"
    >
      <Bell size={20} aria-hidden />
      {badge ? (
        <span className="plp-m-badge">
          {badge}
        </span>
      ) : null}
    </Link>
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
  const [activeAnnouncement, setActiveAnnouncement] = useState<LatestAnnouncement | null>(null);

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
        activeAnnouncement.title || "Cek announcement terbaru biar nggak kelewat update turnamen."
      }
      ctaLabel="Baca Info"
      ctaHref={activeAnnouncement.link || "/"}
      onDismiss={markSeen}
      onCtaClick={markSeen}
    />
  );
}
