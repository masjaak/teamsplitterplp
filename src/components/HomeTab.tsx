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
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Calendar,
  ChevronRight,
  Crown,
  Megaphone,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { HomepageAutoCarousel } from "./home/HomepageAutoCarousel";
import { PushOptInBanner } from "./PushOptInBanner";
import { InstallAppPrompt } from "./InstallAppPrompt";
import { getPreferredMemberDisplayName } from "@/lib/member-display-name";
import {
  isExternalHomepageHref,
  selectPublicChampionShowcases,
  selectPublicUpcomingEvents,
} from "@/lib/homepage-slides";
import { clearPlpAppBadge, markInAppNotificationSeen } from "@/lib/in-app-notifications";

// ---------------------------------------------------------------------------
// Defaults — used when admin hasn't curated communitySettings yet.
// ---------------------------------------------------------------------------

const DEFAULT_INTRO =
  "Pak Login Pak adalah komunitas Mobile Legends buat pemain dewasa — pekerja, suami, ayah, bapak-bapak — yang masih pengen kompetitif tapi butuh tempat mabar yang lebih rapi, santai, dan gak toxic. Mabar bareng, ikut turney, cek jadwal, lihat sebaran member, dan tetap bisa login setelah urusan rumah kelar.";

const DEFAULT_SOSMED = [
  {
    platform: "discord",
    username: "pakloginpak",
    url: "https://discord.gg/pakloginpak",
  },
  {
    platform: "instagram",
    username: "pakloginpak",
    url: "https://instagram.com/pakloginpak",
  },
  {
    platform: "threads",
    username: "pakloginpak",
    url: "https://www.threads.net/@pakloginpak",
  },
  {
    platform: "youtube",
    username: "pakloginpak",
    url: "https://youtube.com/@pakloginpak",
  },
  {
    platform: "tiktok",
    username: "pakloginpak",
    url: "https://tiktok.com/@pakloginpak",
  },
];

type ChampionPlayer = {
  name: string;
  role: string;
};

type ChampionTeamDetail = {
  teamName: string;
  achievement: string;
  tournament: string;
  players: ChampionPlayer[];
};

const DEFAULT_CHAMPION_DETAIL: ChampionTeamDetail = {
  teamName: "KREDIT IMMORTAL",
  achievement: "Champion Season 2",
  tournament: "Tournament Pak Login Pak Season 2",
  players: [
    { name: "frodobagins", role: "Jungler" },
    { name: "Sirfrancis", role: "Jungler" },
    { name: "Kakacuco", role: "Midlaner" },
    { name: "Sheren12", role: "Goldlaner" },
    { name: "BEDEBAH", role: "Explaner" },
    { name: "crispyduck", role: "Roamer Cadangan" },
  ],
};

const SOSMED_META: Record<string, { label: string; bg: string; ring: string; iconColor: string }> =
  {
    discord: {
      label: "Discord",
      bg: "bg-[#5865F2]/10",
      ring: "ring-[#5865F2]/30",
      iconColor: "text-[#5865F2]",
    },
    instagram: {
      label: "Instagram",
      bg: "bg-[#E1306C]/10",
      ring: "ring-[#E1306C]/30",
      iconColor: "text-[#E1306C]",
    },
    threads: {
      label: "Threads",
      bg: "bg-[var(--ink)]/8",
      ring: "ring-[var(--ink)]/20",
      iconColor: "text-[var(--ink)]",
    },
    youtube: {
      label: "YouTube",
      bg: "bg-[#FF0000]/10",
      ring: "ring-[#FF0000]/30",
      iconColor: "text-[#FF0000]",
    },
    tiktok: {
      label: "TikTok",
      bg: "bg-[var(--ink)]/8",
      ring: "ring-[var(--ink)]/20",
      iconColor: "text-[var(--ink)]",
    },
  };

// ---------------------------------------------------------------------------

type CommunitySettings = {
  heroImageUrl: string | null;
  introText: string | null;
  sosmedLinks: Array<{ platform: string; username: string; url: string }>;
  championPhotoUrl: string | null;
  championTeamName: string | null;
  championCaption: string | null;
  upcomingEvents?: HomeUpcomingEventSlide[] | null;
  championShowcases?: HomeChampionShowcaseSlide[] | null;
};

type HomeUpcomingEventSlide = {
  id: string;
  title: string;
  subtitle: string | null;
  imageUrl: string | null;
  mobileImageUrl: string | null;
  badge: string | null;
  ctaLabel: string | null;
  ctaHref: string | null;
  isActive: boolean;
  sortOrder: number;
  startsAt: number | null;
  endsAt: number | null;
  createdAt: number;
  updatedAt: number;
  hasImage: boolean;
  willAppearOnHomepage: boolean;
};

type HomeChampionShowcaseSlide = {
  id: string;
  seasonLabel: string;
  title: string;
  subtitle: string | null;
  championTeamName: string;
  imageUrl: string | null;
  mobileImageUrl: string | null;
  ctaLabel: string | null;
  ctaHref: string | null;
  isActive: boolean;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
  hasImage: boolean;
  willAppearOnHomepage: boolean;
};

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

function normalizeHomepageSlideText(value: string | null | undefined): string {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function isSameHomepageSlideText(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  const normalizedLeft = normalizeHomepageSlideText(left);
  const normalizedRight = normalizeHomepageSlideText(right);
  return normalizedLeft.length > 0 && normalizedLeft === normalizedRight;
}

function includesHomepageSlideText(
  source: string | null | undefined,
  fragment: string | null | undefined,
): boolean {
  const normalizedSource = normalizeHomepageSlideText(source);
  const normalizedFragment = normalizeHomepageSlideText(fragment);
  return (
    normalizedSource.length > 0 &&
    normalizedFragment.length > 0 &&
    normalizedSource.includes(normalizedFragment)
  );
}

function isGenericUpcomingEventText(value: string | null | undefined): boolean {
  const normalized = normalizeHomepageSlideText(value);
  return (
    normalized === "upcoming event" ||
    normalized === "upcoming events" ||
    normalized === "event" ||
    normalized.startsWith("upcoming event ")
  );
}

function getUpcomingEventOverlayCopy(slide: HomeUpcomingEventSlide): {
  badge: string | null;
  title: string;
  subtitle: string | null;
} {
  const badge = slide.badge?.trim() || null;
  const rawTitle = slide.title.trim();
  const rawSubtitle = slide.subtitle?.trim() || null;
  const shouldPromoteSubtitle =
    Boolean(rawSubtitle) &&
    !isSameHomepageSlideText(rawSubtitle, rawTitle) &&
    ((badge && isSameHomepageSlideText(rawTitle, badge)) || isGenericUpcomingEventText(rawTitle));
  const title = shouldPromoteSubtitle && rawSubtitle ? rawSubtitle : rawTitle;
  const subtitle =
    !shouldPromoteSubtitle &&
    rawSubtitle &&
    !isSameHomepageSlideText(rawSubtitle, title) &&
    !isSameHomepageSlideText(rawSubtitle, badge)
      ? rawSubtitle
      : null;
  const compactBadge =
    badge && !isGenericUpcomingEventText(badge) && !isSameHomepageSlideText(badge, title)
      ? badge
      : null;

  return { badge: compactBadge, title, subtitle };
}

function getChampionShowcaseOverlayCopy(slide: HomeChampionShowcaseSlide): {
  seasonLabel: string;
  label: string;
  title: string;
  subtitle: string | null;
} {
  const seasonLabel = slide.seasonLabel.trim();
  const rawLabel = slide.title.trim();
  const title = slide.championTeamName.trim();
  const fallbackLabel = `Champion ${seasonLabel}`;
  const label =
    rawLabel &&
    !isSameHomepageSlideText(rawLabel, seasonLabel) &&
    !includesHomepageSlideText(rawLabel, title)
      ? rawLabel
      : fallbackLabel;
  const rawSubtitle = slide.subtitle?.trim() || null;
  const subtitle =
    rawSubtitle &&
    !isSameHomepageSlideText(rawSubtitle, title) &&
    !isSameHomepageSlideText(rawSubtitle, label)
      ? rawSubtitle
      : null;

  return { seasonLabel, label, title, subtitle };
}

export function HomeTab() {
  const { user, isLoaded } = useUser();
  const profile = useQuery(
    anyApi.profiles.getMyProfile,
    isLoaded && user ? { clerkUserId: user.id } : "skip",
  ) as HomeProfile | null | undefined;
  const settings = useQuery(anyApi.community.getCommunitySettings, {}) as
    | CommunitySettings
    | null
    | undefined;
  const stats = useQuery(anyApi.communityStats.getLiveCommunityStats, {}) as LiveStats | undefined;
  const announcements = useQuery(anyApi.push.listLatestAnnouncements, {
    limit: 3,
  }) as MemberAnnouncement[] | undefined;

  const sosmedLinks =
    settings?.sosmedLinks && settings.sosmedLinks.length > 0
      ? settings.sosmedLinks
      : DEFAULT_SOSMED;
  const upcomingEvents = selectPublicUpcomingEvents(settings?.upcomingEvents ?? []);
  const championShowcases = selectPublicChampionShowcases(settings?.championShowcases ?? []);
  const champPhoto = settings?.championPhotoUrl ?? null;
  const storedChampionTeam = settings?.championTeamName?.trim() ?? "";
  const champTeam = storedChampionTeam || "Juara Komunitas";
  const champCaption = settings?.championCaption?.trim() || null;
  const showManagedChampionShowcases = championShowcases.length > 0;
  const hasLegacyChampionFallback = Boolean(champPhoto || storedChampionTeam || champCaption);
  const championDetail = hasLegacyChampionFallback
    ? getChampionDetail(champTeam, champCaption)
    : null;
  const [isChampionDetailOpen, setIsChampionDetailOpen] = useState(false);
  // Hero banner + intro — restored after the updatehomepageUI commit
  // dropped them. Data already lives in communitySettings; admin
  // upload resolves to heroImageUrl. Fall back to default copy/visual.
  const heroUrl = settings?.heroImageUrl ?? null;
  const intro = settings?.introText?.trim() || DEFAULT_INTRO;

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
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-2xl space-y-5 py-6">
        {/* Install PWA prompt — shows on Android/iOS Safari/Desktop
            Chrome until user dismisses (30 days) or installs. Hidden
            silently for unsupported browsers + already-installed. */}
        <InstallAppPrompt />

        {/* ===== Hero banner (admin-uploaded) =====
            Renders the admin hero image from communitySettings. Falls
            back to a branded navy block when none is set, so the
            section never looks broken. */}
        <section className="overflow-hidden rounded-2xl border border-[var(--line)]">
          {heroUrl ? (
            <div className="relative aspect-[16/9] w-full">
              <img
                src={heroUrl}
                alt="Pak Login Pak"
                className="h-full w-full object-cover"
                loading="eager"
                onError={(e) => {
                  // Broken image → hide so we don't show a torn icon.
                  (e.currentTarget as HTMLImageElement).style.display = "none";
                }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent" />
              <div className="absolute bottom-0 left-0 right-0 p-4 text-white">
                <p className="text-[11px] font-semibold tracking-[0.18em] uppercase opacity-90">
                  Pak Login Pak
                </p>
                <p className="text-lg font-bold leading-tight">Basecamp mabar bapak-bapak MLBB</p>
              </div>
            </div>
          ) : (
            <div
              className="flex aspect-[16/9] w-full flex-col items-center justify-center gap-2 px-6 text-center text-white"
              style={{ backgroundColor: "#1F3A5F" }}
            >
              <p className="text-[11px] font-semibold tracking-[0.2em] uppercase opacity-80">
                Pak Login Pak
              </p>
              <p className="text-lg font-bold leading-tight sm:text-xl">
                Basecamp mabar bapak-bapak MLBB
              </p>
            </div>
          )}
        </section>

        {/* ===== A. Upcoming Event carousel ===== */}
        {upcomingEvents.length > 0 && (
          <section className="space-y-3" data-home-upcoming-section="true">
            <div className="px-1">
              <p className="eyebrow">Upcoming Event</p>
              <h2 className="text-base font-bold text-[var(--ink)]">Agenda yang lagi disiapin</h2>
            </div>
            <HomepageAutoCarousel
              slides={upcomingEvents}
              ariaLabel="Upcoming event carousel"
              getDotLabel={(slide) => `Tampilkan slide ${slide.title}`}
              renderSlide={(slide) => <HomeUpcomingEventCard slide={slide} />}
            />
          </section>
        )}

        {/* ===== B. Greeting / welcome ===== */}
        <section className="px-1 pt-1">
          <p className="eyebrow">Home PLP</p>
          <h1 className="mt-1 text-2xl font-extrabold leading-tight text-[var(--ink)] sm:text-3xl">
            Halo, {displayName}
          </h1>
          <p className="mt-1 text-sm leading-relaxed text-[var(--ink-secondary)]">
            Siap mabar hari ini, pak? Cek info turney, jadwal, dan room terbaru di sini.
          </p>
        </section>

        {/* ===== C. Apa itu PLP + community stats =====
            Warm intro (admin copy first, default fallback) + live
            stats from getLiveCommunityStats. Stats degrade to "—"
            when a value is zero/unavailable so the grid never looks
            broken. */}
        <section className="soft-card p-5 sm:p-6">
          <p className="eyebrow">Tentang</p>
          <h2 className="mt-1 text-lg font-bold text-[var(--ink)]">Apa itu Pak Login Pak?</h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">{intro}</p>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            <HomeStat
              label="Member"
              value={
                stats?.totalMembers && stats.totalMembers > 0 ? String(stats.totalMembers) : "—"
              }
            />
            <HomeStat
              label="Provinsi"
              value={
                stats?.totalProvinces && stats.totalProvinces > 0
                  ? String(stats.totalProvinces)
                  : "—"
              }
            />
            <HomeStat
              label="Kota"
              value={stats?.totalCities && stats.totalCities > 0 ? String(stats.totalCities) : "—"}
            />
          </div>
        </section>

        {/* ===== B. Today snapshot =====
            Live data — render the latest active room as a featured
            CTA when one exists. */}
        {stats?.latestActiveRoom && (
          <section className="soft-card overflow-hidden p-0">
            <div className="px-5 py-4 sm:px-6 sm:py-5">
              <div className="flex items-start gap-3">
                <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-700">
                  <Trophy className="h-5 w-5" aria-hidden />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="eyebrow text-emerald-700">Room Turney Aktif</p>
                  <h2 className="text-base font-bold text-[var(--ink)]">
                    {stats.latestActiveRoom.title}
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                    Match {stats.latestActiveRoom.matchTime} WIB · max{" "}
                    {stats.latestActiveRoom.maxPlayers} player
                  </p>
                  <span
                    className={
                      "mt-2 inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wider uppercase " +
                      (stats.latestActiveRoom.status === "Open"
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700"
                        : "border-amber-500/40 bg-amber-500/10 text-amber-700")
                    }
                  >
                    {stats.latestActiveRoom.status}
                  </span>
                </div>
              </div>
              <Link
                to="/room/$roomCode"
                params={{ roomCode: stats.latestActiveRoom.roomCode }}
                className="soft-button-primary mt-4 inline-flex w-full items-center justify-between"
              >
                <span>
                  {stats.latestActiveRoom.status === "Open" ? "Masuk Turney" : "Masuk Room"}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          </section>
        )}

        {/* Push opt-in banner — display only. Permission/subscription logic
            remains in the component. */}
        <PushOptInBanner />

        {/* ===== D. Latest admin announcements ===== */}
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
                <p className="text-sm font-semibold text-[var(--ink)]">Lagi cek info terbaru...</p>
              </div>
            ) : announcements.length > 0 ? (
              announcements.map((announcement) => {
                const content = (
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 transition-colors hover:bg-[var(--surface)]">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="min-w-0 text-sm font-bold leading-snug text-[var(--ink)]">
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
            ) : (
              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
                <p className="text-sm font-semibold text-[var(--ink)]">
                  Belum ada announcement baru.
                </p>
                <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                  Kalau ada info turney, nanti muncul di sini.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* ===== E. Schedule shortcut ===== */}
        <section className="soft-card p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--ink)]/8 text-[var(--ink)]">
              <Calendar className="h-5 w-5" aria-hidden />
            </div>
            <div className="min-w-0 flex-1">
              <p className="eyebrow">Jadwal mabar</p>
              <h2 className="mt-0.5 text-base font-bold text-[var(--ink)]">Cek jadwal dan room</h2>
              <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                Lihat match, reminder turney, dan room yang lagi jalan.
              </p>
            </div>
          </div>
          <Link
            to="/jadwal"
            className="soft-button-secondary mt-4 inline-flex w-full items-center justify-between"
          >
            <span>Buka Jadwal</span>
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </section>

        {/* ===== F. Sosmed cards ===== */}
        <section>
          <div className="mb-3 flex items-center justify-between px-1">
            <div>
              <p className="eyebrow">Komunitas PLP</p>
              <h2 className="text-base font-bold text-[var(--ink)]">Channel bapak-bapak</h2>
            </div>
            <span className="text-[11px] text-[var(--ink-muted)]">@pakloginpak</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {sosmedLinks.map((s) => {
              const meta = SOSMED_META[s.platform] ?? SOSMED_META.threads;
              return (
                <a
                  key={s.platform + s.url}
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={
                    "flex min-h-20 items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 ring-1 ring-transparent transition-colors hover:bg-[var(--surface-frame)] hover:" +
                    meta.ring
                  }
                >
                  <div
                    className={
                      "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg " +
                      meta.bg
                    }
                  >
                    <SosmedIcon platform={s.platform} className={"h-5 w-5 " + meta.iconColor} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--ink-muted)]">{meta.label}</p>
                    <p className="truncate text-sm font-bold text-[var(--ink)]">@{s.username}</p>
                  </div>
                </a>
              );
            })}
          </div>
        </section>

        {/* ===== G. Champion showcase ===== */}
        {showManagedChampionShowcases ? (
          <section className="space-y-3" data-home-champion-section="true">
            <div className="mb-1 flex items-center justify-between px-1">
              <div>
                <p className="eyebrow">Champion Showcase</p>
                <h2 className="text-base font-bold text-[var(--ink)]">
                  Hall of fame lintas season
                </h2>
              </div>
              <span className="text-[11px] text-[var(--ink-muted)]">
                {championShowcases.length} season
              </span>
            </div>
            <HomepageAutoCarousel
              slides={championShowcases}
              ariaLabel="Champion showcase carousel"
              getDotLabel={(slide) => `Tampilkan showcase ${slide.seasonLabel}`}
              renderSlide={(slide) => <HomeChampionShowcaseCard slide={slide} />}
            />
          </section>
        ) : hasLegacyChampionFallback ? (
          <section>
            <LegacyChampionShowcaseCard
              champPhoto={champPhoto}
              champTeam={champTeam}
              champCaption={champCaption}
              onOpen={() => setIsChampionDetailOpen(true)}
            />
          </section>
        ) : null}

        {championDetail && (
          <ChampionDetailDialog
            open={isChampionDetailOpen}
            detail={championDetail}
            photoUrl={champPhoto}
            onClose={() => setIsChampionDetailOpen(false)}
          />
        )}

        <footer className="pt-2 text-center text-xs text-[var(--ink-muted)]">
          Pak Login Pak — komunitas mabar Mobile Legends.
        </footer>
      </div>
    </main>
  );
}

function HomeUpcomingEventCard({ slide }: { slide: HomeUpcomingEventSlide }) {
  const copy = getUpcomingEventOverlayCopy(slide);

  return (
    <article className="overflow-hidden rounded-[24px] border border-[var(--line)] bg-[#132537] shadow-[0_14px_28px_rgba(15,23,42,0.12)] sm:rounded-[26px]">
      <div className="relative aspect-[16/9] w-full">
        <HomepageSlideMedia
          imageUrl={slide.imageUrl}
          mobileImageUrl={slide.mobileImageUrl}
          alt={slide.title}
          fallbackLabel={slide.title}
          kind="event"
        />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(8,13,20,0.03)_0%,rgba(8,13,20,0.08)_34%,rgba(8,13,20,0.34)_58%,rgba(8,13,20,0.82)_100%)]" />
        <div className="absolute inset-x-0 bottom-0 h-[56%] bg-[radial-gradient(circle_at_bottom,rgba(15,23,42,0.18),transparent_68%)]" />
        <div
          className="relative z-10 flex h-full flex-col justify-end p-3 pb-9 text-white sm:p-4 sm:pb-10 md:p-5 md:pb-11"
          data-home-slide-copy="event"
        >
          <div className="flex max-w-[74%] flex-col gap-1 sm:max-w-[70%] sm:gap-1.5 md:max-w-[68%]">
            {copy.badge && (
              <span
                className="inline-flex w-fit rounded-full bg-white/10 px-2 py-1 text-[10px] font-semibold leading-none tracking-[0.14em] uppercase text-white/82 ring-1 ring-white/16 backdrop-blur-[2px] sm:px-2.5 sm:text-[11px]"
                data-home-slide-badge="event"
              >
                {copy.badge}
              </span>
            )}
            <h3
              className="line-clamp-2 max-w-[18ch] text-[1rem] font-extrabold leading-[1.12] tracking-[-0.015em] sm:text-[1.3rem] md:text-[1.55rem]"
              data-home-slide-title="event"
            >
              {copy.title}
            </h3>
            {copy.subtitle && (
              <p
                className="hidden max-w-[26ch] line-clamp-2 text-[12px] leading-[1.2] text-white/72 min-[390px]:block sm:max-w-[30ch] sm:text-[13px] md:text-[14px]"
                data-home-slide-subtitle="event"
              >
                {copy.subtitle}
              </p>
            )}
          </div>
          {slide.ctaHref && slide.ctaLabel && (
            <HomepageSlideCta href={slide.ctaHref} label={slide.ctaLabel} />
          )}
        </div>
      </div>
    </article>
  );
}

function HomeChampionShowcaseCard({ slide }: { slide: HomeChampionShowcaseSlide }) {
  const copy = getChampionShowcaseOverlayCopy(slide);

  return (
    <article className="overflow-hidden rounded-[24px] border border-[var(--line)] bg-[#1b1826] shadow-[0_14px_28px_rgba(15,23,42,0.12)] sm:rounded-[26px]">
      <div className="relative aspect-[16/9] w-full">
        <HomepageSlideMedia
          imageUrl={slide.imageUrl}
          mobileImageUrl={slide.mobileImageUrl}
          alt={`${slide.seasonLabel} - ${slide.championTeamName}`}
          fallbackLabel={slide.championTeamName}
          kind="champion"
        />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(14,10,21,0.03)_0%,rgba(14,10,21,0.1)_34%,rgba(14,10,21,0.38)_60%,rgba(14,10,21,0.86)_100%)]" />
        <div className="absolute inset-x-0 bottom-0 h-[58%] bg-[radial-gradient(circle_at_bottom,rgba(251,191,36,0.10),transparent_66%)]" />
        <div
          className="relative z-10 flex h-full flex-col justify-end p-3 pb-9 text-white sm:p-4 sm:pb-10 md:p-5 md:pb-11"
          data-home-slide-copy="champion"
        >
          <div className="flex max-w-[74%] flex-col gap-1 sm:max-w-[70%] sm:gap-1.5 md:max-w-[68%]">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span
                className="inline-flex rounded-full bg-amber-300/12 px-2 py-1 text-[10px] font-semibold leading-none tracking-[0.14em] uppercase text-amber-50/90 ring-1 ring-amber-200/16 backdrop-blur-[2px] sm:px-2.5 sm:text-[11px]"
                data-home-slide-badge="champion-season"
              >
                {copy.seasonLabel}
              </span>
              <Crown className="h-3 w-3 text-amber-300/90 sm:h-3.5 sm:w-3.5" aria-hidden />
            </div>
            <p
              className="line-clamp-1 text-[10px] font-semibold tracking-[0.14em] uppercase text-white/66 sm:text-[11px]"
              data-home-slide-label="champion"
            >
              {copy.label}
            </p>
            <h3
              className="line-clamp-2 max-w-[18ch] text-[1.06rem] font-extrabold leading-[1.1] tracking-[-0.015em] sm:text-[1.38rem] md:text-[1.6rem]"
              data-home-slide-title="champion"
            >
              {copy.title}
            </h3>
            {copy.subtitle && (
              <p
                className="hidden max-w-[26ch] line-clamp-1 text-[12px] leading-[1.2] text-white/72 min-[390px]:block sm:max-w-[30ch] sm:text-[13px] md:text-[14px]"
                data-home-slide-subtitle="champion"
              >
                {copy.subtitle}
              </p>
            )}
          </div>
          {slide.ctaHref && slide.ctaLabel && (
            <HomepageSlideCta href={slide.ctaHref} label={slide.ctaLabel} />
          )}
        </div>
      </div>
    </article>
  );
}

function HomepageSlideMedia({
  imageUrl,
  mobileImageUrl,
  alt,
  fallbackLabel,
  kind,
}: {
  imageUrl: string | null;
  mobileImageUrl: string | null;
  alt: string;
  fallbackLabel: string;
  kind: "event" | "champion";
}) {
  const [failed, setFailed] = useState(false);

  if (!imageUrl || failed) {
    return (
      <div
        className={
          "absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center " +
          (kind === "event"
            ? "bg-[radial-gradient(circle_at_top,_rgba(91,145,255,0.28),_transparent_32%),linear-gradient(135deg,#132537_0%,#25466c_100%)]"
            : "bg-[radial-gradient(circle_at_top,_rgba(255,196,107,0.24),_transparent_34%),linear-gradient(135deg,#1b1826_0%,#3a2747_100%)]")
        }
      >
        {kind === "event" ? (
          <Calendar className="h-7 w-7 text-white/88" aria-hidden />
        ) : (
          <Crown className="h-7 w-7 text-amber-200" aria-hidden />
        )}
        <p className="max-w-xs text-sm font-semibold text-white/82">{fallbackLabel}</p>
      </div>
    );
  }

  return (
    <picture>
      {mobileImageUrl && <source media="(max-width: 640px)" srcSet={mobileImageUrl} />}
      <img
        src={imageUrl}
        alt={alt}
        className="absolute inset-0 h-full w-full object-cover"
        loading="lazy"
        onError={() => setFailed(true)}
      />
    </picture>
  );
}

function HomepageSlideCta({ href, label }: { href: string; label: string }) {
  const className =
    "mt-2.5 inline-flex w-fit items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white ring-1 ring-white/16 backdrop-blur-[2px] transition-colors hover:bg-white/16 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/55 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent sm:mt-3 sm:gap-2 sm:px-3 sm:py-1.5 sm:text-[12px] md:text-[13px]";

  if (isExternalHomepageHref(href)) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
        data-home-slide-cta="true"
      >
        <span>{label}</span>
        <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden />
      </a>
    );
  }

  return (
    <Link to={href} className={className} data-home-slide-cta="true">
      <span>{label}</span>
      <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden />
    </Link>
  );
}

function LegacyChampionShowcaseCard({
  champPhoto,
  champTeam,
  champCaption,
  onOpen,
}: {
  champPhoto: string | null;
  champTeam: string;
  champCaption: string | null;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="soft-card-flat group w-full text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_28px_rgba(15,23,42,0.12),0_3px_8px_rgba(15,23,42,0.08)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--action)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface-frame)] active:translate-y-0"
      aria-label={`Lihat detail tim juara ${champTeam}`}
    >
      {champPhoto ? (
        <div className="relative aspect-[16/9] w-full overflow-hidden">
          <img
            src={champPhoto}
            alt={`Juara — ${champTeam}`}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.015]"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
          <div className="absolute bottom-0 left-0 right-0 p-4 text-white">
            <div className="flex items-center gap-2">
              <Crown className="h-4 w-4 text-amber-400" />
              <p className="text-[11px] font-semibold tracking-wider uppercase">Juara Komunitas</p>
            </div>
            <p className="mt-1 text-lg font-bold leading-tight">{champTeam}</p>
            {champCaption && <p className="mt-1 text-xs text-white/80">{champCaption}</p>}
            <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold text-white ring-1 ring-white/20 backdrop-blur-sm transition-colors group-hover:bg-white/22">
              <Users className="h-3.5 w-3.5" aria-hidden />
              Lihat roster
            </span>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4 p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-[18px] bg-amber-500/15 text-amber-600">
              <Crown className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <p className="eyebrow">Hall of Fame</p>
              <h2 className="text-base font-bold text-[var(--ink)]">{champTeam}</h2>
            </div>
          </div>
          <p className="text-sm text-[var(--ink-secondary)]">{champCaption}</p>
          <div className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[var(--ink)]/8 px-3 py-1 text-[11px] font-semibold text-[var(--ink)] transition-colors group-hover:bg-[var(--ink)]/12">
            <Users className="h-3.5 w-3.5" aria-hidden />
            Lihat detail tim
          </div>
        </div>
      )}
    </button>
  );
}

function getChampionDetail(teamName: string, caption: string | null): ChampionTeamDetail {
  const isKnownSeasonTwoChampion =
    teamName.trim().toLowerCase() === DEFAULT_CHAMPION_DETAIL.teamName.toLowerCase();

  if (isKnownSeasonTwoChampion) {
    return {
      ...DEFAULT_CHAMPION_DETAIL,
      teamName,
      achievement: caption?.trim() || DEFAULT_CHAMPION_DETAIL.achievement,
    };
  }

  return {
    teamName,
    achievement: caption?.trim() || "Juara Komunitas",
    tournament: "Pak Login Pak",
    players: [],
  };
}

function ChampionDetailDialog({
  open,
  detail,
  photoUrl,
  onClose,
}: {
  open: boolean;
  detail: ChampionTeamDetail;
  photoUrl: string | null;
  onClose: () => void;
}) {
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    const previousOverflow = document.body.style.overflow;

    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  if (!open) return null;

  return (
    <>
      <button
        type="button"
        onClick={onClose}
        aria-label="Tutup detail tim juara"
        className="fixed inset-0 z-40 bg-black/45 transition-opacity"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="champion-detail-title"
        className="fixed inset-x-0 bottom-0 z-50 max-h-[88dvh] overflow-hidden rounded-t-[24px] border border-[var(--line)] bg-[var(--surface)] shadow-2xl sm:inset-0 sm:m-auto sm:h-fit sm:max-h-[86vh] sm:max-w-lg sm:rounded-[28px]"
      >
        <div className="flex justify-center pt-2 sm:hidden">
          <span className="h-1 w-11 rounded-full bg-[var(--line-strong)]" />
        </div>

        <div className="max-h-[88dvh] overflow-y-auto px-4 pb-5 pt-3 sm:max-h-[86vh] sm:px-5 sm:pt-5">
          <div className="flex items-start gap-3">
            {photoUrl ? (
              <div className="h-16 w-24 shrink-0 overflow-hidden rounded-[16px] border border-white/70 bg-[var(--surface-frame)] shadow-sm">
                <img
                  src={photoUrl}
                  alt={`Poster ${detail.teamName}`}
                  className="h-full w-full object-cover"
                />
              </div>
            ) : (
              <div className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-[18px] bg-amber-500/15 text-amber-700">
                <Crown className="h-7 w-7" aria-hidden />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="eyebrow">{detail.tournament}</p>
              <h2
                id="champion-detail-title"
                className="mt-1 text-lg font-extrabold leading-tight text-[var(--ink)]"
              >
                {detail.teamName}
              </h2>
              <p className="mt-1 text-sm font-semibold text-[var(--ink-secondary)]">
                {detail.achievement}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="-mr-2 -mt-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-frame)] hover:text-[var(--ink)]"
              aria-label="Tutup"
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>

          <section className="mt-5">
            <div className="flex items-center justify-between gap-3 px-1">
              <p className="text-[11px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                Roster
              </p>
              <span className="rounded-full bg-[var(--ink)]/8 px-2.5 py-1 text-[10px] font-semibold text-[var(--ink-secondary)]">
                {detail.players.length} player
              </span>
            </div>

            {detail.players.length > 0 ? (
              <ul className="mt-2 divide-y divide-[color:var(--line)] overflow-hidden rounded-2xl border border-[color:var(--line)] bg-[var(--surface-frame)]">
                {detail.players.map((player) => (
                  <li key={player.name} className="flex items-center gap-3 px-3 py-3">
                    <div className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface)] text-xs font-bold text-[var(--ink-secondary)] shadow-sm">
                      {player.name.trim()[0]?.toUpperCase() ?? "?"}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-[var(--ink)]">{player.name}</p>
                      <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{player.role}</p>
                    </div>
                    <span className="shrink-0 rounded-full bg-white/70 px-2.5 py-1 text-[10px] font-semibold text-[var(--ink-secondary)] ring-1 ring-[var(--line)]">
                      {player.role}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mt-2 rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--surface-frame)] px-4 py-5 text-sm text-[var(--ink-muted)]">
                Roster belum tersedia di data Home.
              </div>
            )}
          </section>
        </div>
      </div>
    </>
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

function SosmedIcon({ platform, className }: { platform: string; className?: string }) {
  // Inline SVG glyphs — keeps brand colours + avoids extra icon-pack
  // dependencies. Each is a 24x24 viewbox.
  switch (platform) {
    case "discord":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor">
          <path d="M19.27 5.33A19.51 19.51 0 0 0 14.5 4l-.21.42a17 17 0 0 0-4.58 0L9.5 4a19.51 19.51 0 0 0-4.77 1.33A20.25 20.25 0 0 0 1.5 14a19.81 19.81 0 0 0 6.05 3.06l.96-1.32a13.4 13.4 0 0 1-2.07-.99l.51-.4a13.7 13.7 0 0 0 11.1 0l.51.4a13.4 13.4 0 0 1-2.07.99l.96 1.32A19.81 19.81 0 0 0 22.5 14a20.25 20.25 0 0 0-3.23-8.67ZM9 13.4a1.7 1.7 0 0 1-1.6-1.78 1.7 1.7 0 0 1 1.6-1.78 1.7 1.7 0 0 1 1.6 1.78A1.7 1.7 0 0 1 9 13.4Zm6 0a1.7 1.7 0 0 1-1.6-1.78 1.7 1.7 0 0 1 1.6-1.78 1.7 1.7 0 0 1 1.6 1.78 1.7 1.7 0 0 1-1.6 1.78Z" />
        </svg>
      );
    case "instagram":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor">
          <path d="M12 2.16c3.2 0 3.58 0 4.85.07 1.17.05 1.8.25 2.23.41.56.22.96.48 1.38.9.42.42.68.82.9 1.38.16.42.36 1.06.41 2.23.07 1.27.07 1.65.07 4.85s0 3.58-.07 4.85c-.05 1.17-.25 1.8-.41 2.23-.22.56-.48.96-.9 1.38-.42.42-.82.68-1.38.9-.42.16-1.06.36-2.23.41-1.27.07-1.65.07-4.85.07s-3.58 0-4.85-.07c-1.17-.05-1.8-.25-2.23-.41a3.7 3.7 0 0 1-1.38-.9 3.7 3.7 0 0 1-.9-1.38c-.16-.42-.36-1.06-.41-2.23C2.16 15.58 2.16 15.2 2.16 12s0-3.58.07-4.85c.05-1.17.25-1.8.41-2.23.22-.56.48-.96.9-1.38.42-.42.82-.68 1.38-.9.42-.16 1.06-.36 2.23-.41C8.42 2.16 8.8 2.16 12 2.16Zm0 1.62c-3.13 0-3.5 0-4.74.07-1.07.05-1.65.23-2.04.38-.51.2-.88.44-1.27.83-.39.39-.63.76-.83 1.27-.15.39-.33.97-.38 2.04-.06 1.24-.07 1.61-.07 4.74s0 3.5.07 4.74c.05 1.07.23 1.65.38 2.04.2.51.44.88.83 1.27.39.39.76.63 1.27.83.39.15.97.33 2.04.38 1.24.06 1.61.07 4.74.07s3.5 0 4.74-.07c1.07-.05 1.65-.23 2.04-.38.51-.2.88-.44 1.27-.83.39-.39.63-.76.83-1.27.15-.39.33-.97.38-2.04.06-1.24.07-1.61.07-4.74s0-3.5-.07-4.74c-.05-1.07-.23-1.65-.38-2.04a3.4 3.4 0 0 0-.83-1.27 3.4 3.4 0 0 0-1.27-.83c-.39-.15-.97-.33-2.04-.38-1.24-.06-1.61-.07-4.74-.07Zm0 2.76a5.46 5.46 0 1 1 0 10.92 5.46 5.46 0 0 1 0-10.92Zm0 9.01a3.55 3.55 0 1 0 0-7.1 3.55 3.55 0 0 0 0 7.1Zm5.65-9.23a1.27 1.27 0 1 1-2.55 0 1.27 1.27 0 0 1 2.55 0Z" />
        </svg>
      );
    case "youtube":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor">
          <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8ZM9.6 15.6V8.4l6.2 3.6Z" />
        </svg>
      );
    case "tiktok":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor">
          <path d="M21 8.34a8.6 8.6 0 0 1-5.02-1.61V15.4a6.6 6.6 0 1 1-5.7-6.55v3.07a3.55 3.55 0 1 0 2.59 3.42V2.5h3.11a5.49 5.49 0 0 0 5.02 4.94Z" />
        </svg>
      );
    case "threads":
    default:
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor">
          <path d="M17.4 11.3c-.07-.04-.15-.07-.22-.1-.13-2.36-1.42-3.7-3.6-3.72h-.04c-1.3 0-2.39.55-3.06 1.56l1.2.82c.5-.75 1.27-.91 1.86-.91h.02c.75.01 1.31.23 1.66.65.27.32.45.78.55 1.36-.74-.13-1.54-.16-2.39-.1-2.4.14-3.94 1.54-3.84 3.5.06 1 .56 1.86 1.42 2.42.73.47 1.66.71 2.64.65 1.29-.07 2.3-.56 3-1.46.54-.7.88-1.6 1.03-2.74.61.37 1.07.86 1.32 1.45.43 1 .45 2.65-.89 3.99-1.18 1.18-2.6 1.69-4.74 1.7-2.38-.02-4.18-.78-5.36-2.27-1.1-1.39-1.67-3.4-1.69-5.99.02-2.59.59-4.6 1.69-5.99 1.18-1.49 2.98-2.25 5.36-2.27 2.4.02 4.23.79 5.45 2.28.6.74 1.05 1.66 1.34 2.74l1.41-.38c-.36-1.32-.92-2.46-1.67-3.39C18.9 1.94 16.7 1.02 13.99 1h-.01c-2.7.02-4.86.94-6.41 2.74C6.05 5.34 5.32 7.6 5.3 10.49v.02c.02 2.89.75 5.15 2.27 6.75 1.55 1.8 3.71 2.72 6.41 2.74h.01c2.4-.02 4.1-.65 5.49-2.04 1.83-1.83 1.78-4.13 1.18-5.54-.43-1.02-1.27-1.85-2.36-2.42v-.7Zm-3.74 4.37c-1.09.06-2.22-.43-2.27-1.49-.04-.78.55-1.66 2.34-1.76.2-.01.4-.02.6-.02.65 0 1.26.06 1.81.18-.2 2.55-1.4 3.03-2.48 3.09Z" />
        </svg>
      );
  }
}
