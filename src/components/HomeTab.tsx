// Home tab — landing page for signed-in members. Shows the
// admin-curated content from `communitySettings` + a personalised
// greeting from Clerk.
//
// Sections rendered top-to-bottom:
//   A. Hero banner
//   B. Upcoming Event carousel
//   C. Greeting / welcome
//   D. Today snapshot when an active room exists
//   E. Compact push-notification status
//   F. Latest admin announcements
//   G. Schedule shortcut
//   H. Sosmed cards — Discord, IG, Threads, YouTube, TikTok
//   I. Champion showcase
//
// Empty / placeholder state is friendly: when admin hasn't filled
// in yet, sections still render with sensible defaults so the page
// never looks broken.

import { Link } from "@tanstack/react-router";
import { useUser } from "@clerk/tanstack-react-start";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useMemberProfileQuery } from "@/lib/use-member-profile-query";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronRight, Megaphone, Trophy } from "lucide-react";
import { HomeSupportingSections } from "./home/HomeSupportingSections";
import { HomeUpcomingEventCard } from "./home/HomeUpcomingEventCard";
import type { CommunitySettings, HomeUpcomingEventSlide } from "./home/homeTypes";
import { HomepageAutoCarousel } from "./home/HomepageAutoCarousel";
import { PushOptInBanner } from "./PushOptInBanner";
import { InstallAppPrompt } from "./InstallAppPrompt";
import { getPreferredMemberDisplayName } from "@/lib/member-display-name";
import { clearPlpAppBadge, markInAppNotificationSeen } from "@/lib/in-app-notifications";
import { RouteErrorBoundary } from "./RouteErrorBoundary";

// ---------------------------------------------------------------------------
// Defaults — used when admin hasn't curated communitySettings yet.
// ---------------------------------------------------------------------------

const DEFAULT_INTRO =
  "Pak Login Pak adalah komunitas Mobile Legends buat pemain dewasa — pekerja, suami, ayah, bapak-bapak — yang masih pengen kompetitif tapi butuh tempat mabar yang lebih rapi, santai, dan gak toxic. Mabar bareng, ikut turney, cek jadwal, lihat sebaran member, dan tetap bisa login setelah urusan rumah kelar.";

// ---------------------------------------------------------------------------

type HomeProfile = {
  ingameNickname: string;
  ingameNicknameDisplay?: string | null;
};

type LiveStats = {
  totalMembers: number;
  totalProvinces: number;
  totalCities: number;
  totalRooms: number;
  openRooms: number;
  closedRooms: number;
  finishedTournaments: number;
  latestActiveRoom: {
    _id: string;
    roomCode: string;
    title: string;
    status: string;
    matchTime: string;
    maxPlayers: number;
  } | null;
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
    <main className="page-shell calm member-v2 plp-home-page">
      <div className="page-frame plp-home-frame member-v2-frame mx-auto max-w-[1240px] space-y-6 py-6">
        <InstallAppPrompt />
        <section className="member-v2-command">
          <HomeSectionBoundary title="Bagian ini belum berhasil dimuat.">
            <HomeHeroSection />
          </HomeSectionBoundary>
          <div className="member-v2-command-copy">
            <div className="member-v2-inline-event">
              <HomeSectionBoundary title="Upcoming Event belum berhasil dimuat.">
                <HomeUpcomingEventSection />
              </HomeSectionBoundary>
            </div>
            <HomeSectionBoundary title="Home member belum berhasil dimuat.">
              <HomeCoreGreeting />
            </HomeSectionBoundary>
            <div className="member-v2-command-links" aria-label="Akses cepat PLP">
              <Link to="/jadwal">
                Jadwal mabar <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link to="/map">
                Lihat sebaran <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          </div>
        </section>

        <section className="member-v2-pulse" aria-label="Community pulse">
          <HomeSectionBoundary title="Statistik komunitas belum berhasil dimuat.">
            <HomeCommunityStatsSection />
          </HomeSectionBoundary>
          <HomeSectionBoundary title="Room terbaru belum berhasil dimuat.">
            <HomeRoomSummarySection />
          </HomeSectionBoundary>
        </section>

        <section className="member-v2-feature-rail" aria-label="Fitur PLP">
          <div>
            <p className="eyebrow">What happens after login</p>
            <h2>Semua yang dibutuhkan untuk tetap nyambung.</h2>
          </div>
          <div className="member-v2-feature-links">
            <Link to="/history">
              <span>History turnamen</span>
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <Link to="/profile">
              <span>Profil member</span>
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <Link to="/merch">
              <span>Official merch</span>
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </section>

        <HomeSectionBoundary title="Bagian ini belum berhasil dimuat.">
          <PushOptInBanner />
        </HomeSectionBoundary>
        <section className="member-v2-community-stage">
          <HomeSectionBoundary title="Pengumuman belum berhasil dimuat.">
            <HomeAnnouncementsSection />
          </HomeSectionBoundary>
          <HomeSectionBoundary title="Bagian ini belum berhasil dimuat.">
            <HomeSupportingSections />
          </HomeSectionBoundary>
        </section>

        <footer className="pt-2 text-center text-xs text-[var(--ink-muted)]">
          Pak Login Pak — komunitas mabar Mobile Legends.
        </footer>
      </div>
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

function HomeSectionError({ title, retry }: { title: string; retry: () => void }) {
  return (
    <section className="soft-card p-5 text-sm text-[var(--ink-secondary)]">
      <p className="font-semibold text-[var(--ink)]">{title}</p>
      <p className="mt-1">Coba lagi tanpa perlu memuat ulang seluruh halaman.</p>
      <button type="button" onClick={retry} className="soft-button-secondary mt-3 text-xs">
        Coba Lagi
      </button>
    </section>
  );
}

function HomeHeroSection() {
  const settings = useQuery(anyApi.community.getCommunitySettings, {}) as
    | CommunitySettings
    | null
    | undefined;
  if (settings === undefined) {
    return (
      <section className="aspect-[16/9] animate-pulse rounded-2xl bg-[var(--surface-frame)]" />
    );
  }
  const heroUrl = settings?.heroImageUrl ?? null;
  return (
    <section className="plp-home-hero member-v2-hero-media overflow-hidden rounded-2xl border border-[var(--line)]">
      {heroUrl ? (
        <div className="relative aspect-[16/9] w-full">
          <img
            src={heroUrl}
            alt="Pak Login Pak"
            className="h-full w-full object-cover"
            loading="eager"
            onError={(event) => {
              event.currentTarget.style.display = "none";
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent" />
          <div className="absolute right-0 bottom-0 left-0 p-4 text-white">
            <p className="text-[11px] font-semibold tracking-[0.18em] uppercase opacity-90">
              Pak Login Pak
            </p>
            <p className="text-lg font-bold leading-tight">Basecamp mabar bapak-bapak MLBB</p>
          </div>
        </div>
      ) : (
        <div className="flex aspect-[16/9] w-full flex-col items-center justify-center gap-2 bg-[#1F3A5F] px-6 text-center text-white">
          <p className="text-[11px] font-semibold tracking-[0.2em] uppercase opacity-80">
            Pak Login Pak
          </p>
          <p className="text-lg font-bold leading-tight sm:text-xl">
            Basecamp mabar bapak-bapak MLBB
          </p>
        </div>
      )}
    </section>
  );
}

function HomeUpcomingEventSection() {
  const upcomingEvents = useQuery(anyApi.landingAssets.listUpcomingEventPublic, {}) as
    | HomeUpcomingEventSlide[]
    | undefined;
  if (upcomingEvents === undefined) {
    return <p className="px-1 text-sm text-[var(--ink-muted)]">Memuat Upcoming Event…</p>;
  }
  if (upcomingEvents.length === 0) return null;
  return (
    <section className="plp-home-upcoming space-y-3" data-home-upcoming-section="true">
      <div className="px-1">
        <p className="eyebrow">Upcoming Event</p>
        <h2 className="text-base font-bold text-[var(--ink)]">Agenda yang lagi disiapin</h2>
      </div>
      <HomepageAutoCarousel
        slides={upcomingEvents}
        ariaLabel="Upcoming event carousel"
        getDotLabel={(slide) => `Tampilkan slide ${slide.title}`}
        indicatorVariant="memberHomeEvent"
        renderSlide={(slide) => <HomeUpcomingEventCard slide={slide} />}
      />
    </section>
  );
}

function HomeCoreGreeting() {
  const { user, isLoaded } = useUser();
  const profile = useMemberProfileQuery(user?.id, isLoaded && Boolean(user)) as
    | HomeProfile
    | null
    | undefined;
  if (!isLoaded || (user && profile === undefined)) {
    return <section className="h-20 animate-pulse rounded-xl bg-[var(--surface-frame)]" />;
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
    <section className="plp-home-greeting px-1 pt-1">
      <p className="eyebrow">Home PLP</p>
      <h1 className="mt-1 text-2xl leading-tight font-extrabold text-[var(--ink)] sm:text-3xl">
        Halo, {displayName}
      </h1>
      <p className="mt-1 text-sm leading-relaxed text-[var(--ink-secondary)]">
        Siap mabar hari ini, pak? Cek info turney, jadwal, dan room terbaru di sini.
      </p>
    </section>
  );
}

function HomeCommunityStatsSection() {
  const settings = useQuery(anyApi.community.getCommunitySettings, {}) as
    | CommunitySettings
    | null
    | undefined;
  const stats = useQuery(anyApi.communityStats.getLiveCommunityStats, {}) as LiveStats | undefined;
  const loading = settings === undefined || stats === undefined;
  return (
    <section className="soft-card member-v2-pulse-card p-5 sm:p-6">
      <p className="eyebrow">Tentang</p>
      <h2 className="mt-1 text-lg font-bold text-[var(--ink)]">Apa itu Pak Login Pak?</h2>
      <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
        {settings?.introText?.trim() || DEFAULT_INTRO}
      </p>
      {loading && (
        <p className="mt-4 text-xs text-[var(--ink-muted)]">Memuat statistik komunitas…</p>
      )}
      <div className="member-v2-stat-list mt-4 grid grid-cols-3 gap-2 text-center">
        <HomeStat label="Member" value={stats?.totalMembers ? String(stats.totalMembers) : "—"} />
        <HomeStat
          label="Provinsi"
          value={stats?.totalProvinces ? String(stats.totalProvinces) : "—"}
        />
        <HomeStat label="Kota" value={stats?.totalCities ? String(stats.totalCities) : "—"} />
      </div>
    </section>
  );
}

function HomeRoomSummarySection() {
  const stats = useQuery(anyApi.communityStats.getLiveCommunityStats, {}) as LiveStats | undefined;
  if (stats === undefined) {
    return <section className="h-24 animate-pulse rounded-2xl bg-[var(--surface-frame)]" />;
  }
  if (!stats.latestActiveRoom) return null;
  const room = stats.latestActiveRoom;
  return (
    <section className="soft-card member-v2-room-card overflow-hidden p-0">
      <div className="px-5 py-4 sm:px-6 sm:py-5">
        <div className="flex items-start gap-3">
          <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-700">
            <Trophy className="h-5 w-5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <p className="eyebrow text-emerald-700">Room Turney Aktif</p>
            <h2 className="text-base font-bold text-[var(--ink)]">{room.title}</h2>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              Match {room.matchTime} WIB · max {room.maxPlayers} player
            </p>
          </div>
        </div>
        <Link
          to="/room/$roomCode"
          params={{ roomCode: room.roomCode }}
          className="soft-button-primary mt-4 inline-flex w-full items-center justify-between"
        >
          <span>{room.status === "Open" ? "Masuk Turney" : "Masuk Room"}</span>
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
    </section>
  );
}

function HomeAnnouncementsSection() {
  const announcements = useQuery(anyApi.push.listLatestAnnouncements, { limit: 3 }) as
    | MemberAnnouncement[]
    | undefined;
  return (
    <section className="soft-card p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1F3A5F]/10 text-[#1F3A5F]">
          <Megaphone className="h-5 w-5" />
        </div>
        <div>
          <p className="eyebrow">Announcement</p>
          <h2 className="text-lg font-bold text-[var(--ink)]">Info terbaru admin</h2>
        </div>
      </div>
      <div className="mt-4 space-y-3">
        {announcements === undefined ? (
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
            Lagi cek info terbaru...
          </div>
        ) : announcements.length === 0 ? (
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
            <p className="text-sm font-semibold text-[var(--ink)]">Belum ada announcement baru.</p>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              Kalau ada info turney, nanti muncul di sini.
            </p>
          </div>
        ) : (
          announcements.map((announcement) => {
            const content = (
              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 transition-colors hover:bg-[var(--surface)]">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="min-w-0 text-sm leading-snug font-bold text-[var(--ink)]">
                    {announcement.title}
                  </h3>
                  <span className="shrink-0 text-[10px] font-semibold text-[var(--ink-muted)]">
                    {new Date(announcement.sentAt).toLocaleDateString("id-ID", {
                      day: "numeric",
                      month: "short",
                    })}
                  </span>
                </div>
                <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
                  {announcement.body}
                </p>
                {announcement.link && (
                  <p className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#1F3A5F]">
                    Buka link <ChevronRight className="h-3.5 w-3.5" />
                  </p>
                )}
              </div>
            );
            return announcement.link ? (
              <a
                key={announcement._id}
                href={announcement.link}
                className="block"
                onClick={() => {
                  markInAppNotificationSeen(`announcement:${announcement._id}`);
                  void clearPlpAppBadge();
                }}
              >
                {content}
              </a>
            ) : (
              <div key={announcement._id}>{content}</div>
            );
          })
        )}
      </div>
    </section>
  );
}

function HomeStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3">
      <p className="text-base font-bold leading-none text-[var(--ink)]">{value}</p>
      <p className="mt-1 text-[10px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
        {label}
      </p>
    </div>
  );
}
