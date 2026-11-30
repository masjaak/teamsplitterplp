// Home — member landing after sign-in. Layout follows Pen V01.3 frames
// Gux6j (390) … OGo6M (1440): intro → Upcoming Events + Hall of Champions
// carousels → Pengumuman PLP → Aktivitas Kamu → Tetap terhubung.
// Every section owns its own query and error boundary, so one failing
// source never blanks the page.

import { Link } from "@tanstack/react-router";
import { useUser } from "@clerk/tanstack-react-start";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { HomeChampionSection, HomeSocialLinks } from "./home/HomeSupportingSections";
import { HomeSquadInvitations } from "./home/HomeSquadInvitations";
import { HomeUpcomingEventCard } from "./home/HomeUpcomingEventCard";
import type { HomeUpcomingEventSlide } from "./home/homeTypes";
import { HomepageAutoCarousel } from "./home/HomepageAutoCarousel";
import { summarizeLatestActivity } from "./home/latestActivity";
import { PushOptInBanner } from "./PushOptInBanner";
import { InstallAppPrompt } from "./InstallAppPrompt";
import { getPreferredMemberDisplayName } from "@/lib/member-display-name";
import { clearPlpAppBadge, markInAppNotificationSeen } from "@/lib/in-app-notifications";
import { RouteErrorBoundary } from "./RouteErrorBoundary";

type HomeProfile = {
  ingameNickname: string;
  ingameNicknameDisplay?: string | null;
};

type MemberAnnouncement = {
  _id: string;
  title: string;
  body: string;
  link?: string;
  sentAt: number;
};

export function HomeTab() {
  return (
    <main className="plp-m-page plp-home-page">
      <InstallAppPrompt />
      <HomeSectionBoundary title="Home member belum berhasil dimuat.">
        <HomeCoreGreeting />
      </HomeSectionBoundary>

      <HomeSectionBoundary title="Undangan squad belum berhasil dimuat.">
        <HomeSquadInvitations />
      </HomeSectionBoundary>

      <div className="plp-m-home-carousels">
        <HomeSectionBoundary title="Upcoming Event belum berhasil dimuat.">
          <HomeUpcomingEventSection />
        </HomeSectionBoundary>
        <HomeSectionBoundary title="Hall of Champions belum berhasil dimuat.">
          <HomeChampionSection />
        </HomeSectionBoundary>
      </div>

      <HomeSectionBoundary title="Bagian ini belum berhasil dimuat.">
        <PushOptInBanner />
      </HomeSectionBoundary>
      <HomeSectionBoundary title="Pengumuman belum berhasil dimuat.">
        <HomeAnnouncementsSection />
      </HomeSectionBoundary>
      <HomeSectionBoundary title="Aktivitas belum berhasil dimuat.">
        <HomeActivitySection />
      </HomeSectionBoundary>

      <hr className="plp-m-rule" />
      <HomeSectionBoundary title="Bagian ini belum berhasil dimuat.">
        <HomeSocialLinks />
      </HomeSectionBoundary>
    </main>
  );
}

function HomeSectionBoundary({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <RouteErrorBoundary fallback={(retry) => <HomeSectionError title={title} retry={retry} />}>
      {children}
    </RouteErrorBoundary>
  );
}

// Pen feedback/error (a6cRM): plain message + secondary retry, no page reload.
function HomeSectionError({ title, retry }: { title: string; retry: () => void }) {
  return (
    <section className="plp-m-feedback plp-m-feedback--error" role="alert">
      <p className="plp-m-feedback-title">{title}</p>
      <p className="plp-m-body-secondary">Coba lagi tanpa perlu memuat ulang seluruh halaman.</p>
      <button type="button" onClick={retry} className="plp-m-btn plp-m-btn--secondary">
        Coba Lagi
      </button>
    </section>
  );
}

function HomeCoreGreeting() {
  const { user, isLoaded } = useUser();
  const profile = useQuery(
    anyApi.profiles.getMyProfile,
    isLoaded && user ? { clerkUserId: user.id } : "skip",
  ) as HomeProfile | null | undefined;
  if (!isLoaded || (user && profile === undefined)) {
    return <section className="plp-m-intro plp-m-skeleton" aria-busy="true" aria-label="Memuat" />;
  }
  const displayName = getPreferredMemberDisplayName({
    profile,
    user: user
      ? {
          fullName: user.fullName,
          firstName: user.firstName,
          username: user.username,
          email: user.primaryEmailAddress?.emailAddress,
        }
      : undefined,
  });
  return (
    <section className="plp-m-intro">
      <h1 className="plp-m-page-title">Halo, {displayName}.</h1>
      <p className="plp-m-body-secondary">Agenda, para juara, dan jejak mainmu.</p>
    </section>
  );
}

function HomeUpcomingEventSection() {
  const upcomingEvents = useQuery(anyApi.landingAssets.listUpcomingEventPublic, {}) as
    HomeUpcomingEventSlide[] | undefined;
  if (upcomingEvents === undefined) {
    return (
      <section className="plp-m-carousel plp-m-carousel--inverse plp-m-skeleton" aria-busy="true">
        <span className="sr-only">Memuat Upcoming Event…</span>
      </section>
    );
  }
  if (upcomingEvents.length === 0) return null;
  return (
    <section className="plp-m-carousel plp-m-carousel--inverse" data-home-upcoming-section="true">
      <HomepageAutoCarousel
        slides={upcomingEvents}
        ariaLabel="Upcoming Events"
        tone="inverse"
        intervalMs={7000}
        getDotLabel={(slide, index) =>
          `Tampilkan ${slide.title}, slide ${index + 1} dari ${upcomingEvents.length}`
        }
        renderSlide={(slide) => <HomeUpcomingEventCard slide={slide} />}
      />
    </section>
  );
}

function HomeAnnouncementsSection() {
  const announcements = useQuery(anyApi.push.listLatestAnnouncements, { limit: 3 }) as
    MemberAnnouncement[] | undefined;
  return (
    <section className="plp-m-section" aria-busy={announcements === undefined || undefined}>
      <h2 className="plp-m-section-title">Pengumuman PLP</h2>
      {announcements === undefined ? (
        <p className="plp-m-body-secondary">Lagi cek info terbaru…</p>
      ) : announcements.length === 0 ? (
        <p className="plp-m-body-secondary">Belum ada pengumuman di luar agenda turnamen.</p>
      ) : (
        <ul className="plp-m-list">
          {announcements.map((announcement) => (
            <li key={announcement._id}>
              <AnnouncementRow announcement={announcement} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function AnnouncementRow({ announcement }: { announcement: MemberAnnouncement }) {
  const content = (
    <>
      <span className="plp-m-list-meta">
        {new Date(announcement.sentAt).toLocaleDateString("id-ID", {
          day: "numeric",
          month: "short",
        })}
      </span>
      <span className="plp-m-subheading">{announcement.title}</span>
      <span className="plp-m-body-secondary plp-m-clamp-2">{announcement.body}</span>
    </>
  );
  if (!announcement.link) return <div className="plp-m-list-row">{content}</div>;
  return (
    <a
      href={announcement.link}
      className="plp-m-list-row plp-m-list-row--link"
      onClick={() => {
        markInAppNotificationSeen(`announcement:${announcement._id}`);
        void clearPlpAppBadge();
      }}
    >
      {content}
    </a>
  );
}

function HomeActivitySection() {
  const { user, isLoaded } = useUser();
  const response = useQuery(
    anyApi.playerHistory.getPlayerHistoryPage,
    isLoaded && user ? { limit: 1 } : "skip",
  );
  const activity = summarizeLatestActivity(response);
  return (
    <section className="plp-m-section" aria-busy={activity.state === "loading" || undefined}>
      <h2 className="plp-m-section-title">Aktivitas Kamu</h2>
      <p className="plp-m-body-secondary">
        {activity.state === "ready"
          ? activity.line
          : activity.state === "empty"
            ? "Belum ada match tercatat. Ikut room pertama dari menu Room."
            : activity.state === "error"
              ? "Riwayat belum berhasil dibaca. Buka History untuk mencoba lagi."
              : "Memuat aktivitas…"}
      </p>
      <Link to="/history" className="plp-m-btn plp-m-btn--tertiary plp-m-btn--fixed">
        Buka History
      </Link>
    </section>
  );
}
