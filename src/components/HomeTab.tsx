// Home tab — landing page for signed-in members. Shows the
// admin-curated content from `communitySettings` + a personalised
// greeting from Clerk.
//
// Sections rendered top-to-bottom:
//   A. Greeting / welcome
//   B. Today snapshot when an active room exists
//   C. Compact push-notification status
//   D. Latest admin announcements
//   E. Schedule shortcut
//   F. Sosmed cards — Discord, IG, Threads, YouTube, TikTok
//   G. Champion showcase
//
// Empty / placeholder state is friendly: when admin hasn't filled
// in yet, sections still render with sensible defaults so the page
// never looks broken.

import { Link } from "@tanstack/react-router";
import { useUser } from "@clerk/tanstack-react-start";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { ArrowRight, Calendar, ChevronRight, Crown, Megaphone, Trophy } from "lucide-react";
import { PushOptInBanner } from "./PushOptInBanner";
import { InstallAppPrompt } from "./InstallAppPrompt";
import { getPreferredMemberDisplayName } from "@/lib/member-display-name";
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
  const champPhoto = settings?.championPhotoUrl ?? null;
  const champTeam = settings?.championTeamName ?? "Push Rank RT";
  const champCaption = settings?.championCaption ?? "Juara Season 1 komunitas PLP.";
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
                <p className="text-lg font-bold leading-tight">
                  Basecamp mabar bapak-bapak MLBB
                </p>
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

        {/* ===== A. Greeting / welcome ===== */}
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
          <h2 className="mt-1 text-lg font-bold text-[var(--ink)]">
            Apa itu Pak Login Pak?
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
            {intro}
          </p>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            <HomeStat
              label="Member"
              value={
                stats?.totalMembers && stats.totalMembers > 0
                  ? String(stats.totalMembers)
                  : "—"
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
              value={
                stats?.totalCities && stats.totalCities > 0
                  ? String(stats.totalCities)
                  : "—"
              }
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
        <section className="soft-card overflow-hidden p-0 sm:p-0">
          {champPhoto ? (
            <div className="relative aspect-[16/9] w-full">
              <img
                src={champPhoto}
                alt={`Juara — ${champTeam}`}
                className="h-full w-full object-cover"
                loading="lazy"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
              <div className="absolute bottom-0 left-0 right-0 p-4 text-white">
                <div className="flex items-center gap-2">
                  <Crown className="h-4 w-4 text-amber-400" />
                  <p className="text-[11px] font-semibold tracking-wider uppercase">
                    Juara Komunitas
                  </p>
                </div>
                <p className="mt-1 text-lg font-bold leading-tight">{champTeam}</p>
                {champCaption && <p className="mt-1 text-xs text-white/80">{champCaption}</p>}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 p-5">
              <div className="flex items-center gap-3">
                <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-600">
                  <Crown className="h-6 w-6" />
                </div>
                <div>
                  <p className="eyebrow">Hall of Fame</p>
                  <h2 className="text-base font-bold text-[var(--ink)]">{champTeam}</h2>
                </div>
              </div>
              <p className="text-sm text-[var(--ink-secondary)]">{champCaption}</p>
            </div>
          )}
        </section>

        <footer className="pt-2 text-center text-xs text-[var(--ink-muted)]">
          Pak Login Pak — komunitas mabar Mobile Legends.
        </footer>
      </div>
    </main>
  );
}

function HomeStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3">
      <p className="text-base font-bold leading-none text-[var(--ink)]">
        {value}
      </p>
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
