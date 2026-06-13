// Home tab — landing page for signed-in members. Shows the
// admin-curated content from `communitySettings` + a personalised
// greeting from Clerk.
//
// Sections rendered top-to-bottom:
//   A. Greeting + hero banner (admin-uploaded image)
//   B. Apa itu PLP — intro + community stats
//   C. Tournament terkini — featured / fallback empty
//   D. Sosmed cards — Discord, IG, Threads, YouTube, TikTok
//   E. Champion showcase — photo + team name + caption
//   F. Quick actions — Edit Profil + Lapor Admin
//
// Empty / placeholder state is friendly: when admin hasn't filled
// in yet, sections still render with sensible defaults so the page
// never looks broken.

import { Link } from "@tanstack/react-router";
import { useUser } from "@clerk/tanstack-react-start";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import {
  ArrowRight,
  Calendar,
  ChevronRight,
  Crown,
  Megaphone,
  MessageCircle,
  Pencil,
  Trophy,
  Users,
} from "lucide-react";
import { PushOptInBanner } from "./PushOptInBanner";
import { InstallAppPrompt } from "./InstallAppPrompt";
import {
  clearPlpAppBadge,
  markInAppNotificationSeen,
} from "@/lib/in-app-notifications";

// ---------------------------------------------------------------------------
// Defaults — used when admin hasn't curated communitySettings yet.
// ---------------------------------------------------------------------------

const DEFAULT_INTRO =
  "Pak Login Pak (PLP) adalah komunitas mabar Mobile Legends para bapak-bapak yang masih sayang sama keluarga tapi tetep butuh push rank. Mulai dari Cilegon, sekarang anggotanya nyebar di 21 provinsi dan 62 kota se-Indonesia. Tools ini buat split team rapi, atur bracket tournament, dan pantau sebaran komunitas.";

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

const SOSMED_META: Record<
  string,
  { label: string; bg: string; ring: string; iconColor: string }
> = {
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
  adminWhatsappNumber: string | null;
  championPhotoUrl: string | null;
  championTeamName: string | null;
  championCaption: string | null;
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
  const { user } = useUser();
  const settings = useQuery(anyApi.community.getCommunitySettings, {}) as
    | CommunitySettings
    | null
    | undefined;
  const stats = useQuery(anyApi.communityStats.getLiveCommunityStats, {}) as
    | LiveStats
    | undefined;
  const announcements = useQuery(anyApi.push.listLatestAnnouncements, {
    limit: 3,
  }) as MemberAnnouncement[] | undefined;

  const intro = settings?.introText || DEFAULT_INTRO;
  const sosmedLinks =
    settings?.sosmedLinks && settings.sosmedLinks.length > 0
      ? settings.sosmedLinks
      : DEFAULT_SOSMED;
  const adminWA = settings?.adminWhatsappNumber || "";
  const heroUrl = settings?.heroImageUrl ?? null;
  const champPhoto = settings?.championPhotoUrl ?? null;
  const champTeam = settings?.championTeamName ?? "Push Rank RT";
  const champCaption =
    settings?.championCaption ?? "Juara Season 1 — set ulang via Admin Panel.";

  const greeting = (() => {
    const hour = new Date().getHours();
    if (hour < 11) return "Selamat pagi";
    if (hour < 15) return "Selamat siang";
    if (hour < 19) return "Selamat sore";
    return "Selamat malam";
  })();
  const firstName =
    user?.firstName?.trim() || user?.fullName?.trim().split(" ")[0] || "Bapak";

  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-2xl space-y-6 py-6">
        {/* Install PWA prompt — shows on Android/iOS Safari/Desktop
            Chrome until user dismisses (30 days) or installs. Hidden
            silently for unsupported browsers + already-installed. */}
        <InstallAppPrompt />

        {/* Push opt-in banner — auto-renders only when permission is
            "default" and user hasn't dismissed in the last 7 days. */}
        <PushOptInBanner />

        {announcements && announcements.length > 0 && (
          <section className="soft-card p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1F3A5F]/10 text-[#1F3A5F]">
                <Megaphone className="h-5 w-5" />
              </div>
              <div>
                <p className="eyebrow">Announcement</p>
                <h2 className="text-lg font-bold text-[var(--ink)]">
                  Info terbaru admin
                </h2>
              </div>
            </div>
            <div className="mt-4 space-y-3">
              {announcements.map((announcement) => {
                const content = (
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 transition-colors hover:bg-[var(--surface)]">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-sm font-bold text-[var(--ink)]">
                        {announcement.title}
                      </h3>
                      <span className="shrink-0 text-[10px] font-semibold text-[var(--ink-muted)]">
                        {new Date(announcement.sentAt).toLocaleDateString(
                          "id-ID",
                          { day: "numeric", month: "short" },
                        )}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-3 text-sm text-[var(--ink-secondary)]">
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
                      markInAppNotificationSeen(
                        `announcement:${announcement._id}`,
                      );
                      void clearPlpAppBadge();
                    }}
                  >
                    {content}
                  </a>
                ) : (
                  <div key={announcement._id}>{content}</div>
                );
              })}
            </div>
          </section>
        )}

        {/* ===== A. Hero greeting + banner ===== */}
        <section className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          {heroUrl ? (
            <div className="relative aspect-[16/9] w-full">
              <img
                src={heroUrl}
                alt="Pak Login Pak"
                className="h-full w-full object-cover"
                loading="eager"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-transparent" />
              <div className="absolute bottom-0 left-0 right-0 p-4 text-white">
                <p className="text-xs font-semibold tracking-wider opacity-90 uppercase">
                  {greeting}, Pak
                </p>
                <p className="text-xl font-bold leading-tight sm:text-2xl">
                  {firstName} 👋
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 px-5 py-6">
              <div>
                <p className="eyebrow">{greeting}, Pak</p>
                <h1 className="hero-display-md mt-1">{firstName}</h1>
                <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                  Selamat datang di Pak Login Pak.
                </p>
              </div>
              <div
                className="hidden h-16 w-16 shrink-0 items-center justify-center rounded-2xl text-white sm:flex"
                style={{ backgroundColor: "#1F3A5F" }}
                aria-hidden
              >
                <Trophy className="h-8 w-8" />
              </div>
            </div>
          )}
        </section>

        {/* ===== B. Apa itu PLP — intro ===== */}
        <section className="soft-card p-5 sm:p-6">
          <p className="eyebrow">Tentang</p>
          <h2 className="mt-1 text-lg font-bold text-[var(--ink)]">
            Apa itu Pak Login Pak?
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
            {intro}
          </p>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            <StatCard
              label="Provinsi"
              value={
                stats?.totalProvinces && stats.totalProvinces > 0
                  ? String(stats.totalProvinces)
                  : "—"
              }
              icon={Users}
            />
            <StatCard
              label="Kota"
              value={
                stats?.totalCities && stats.totalCities > 0
                  ? String(stats.totalCities)
                  : "—"
              }
              icon={Users}
            />
            <StatCard
              label="Member"
              value={
                stats?.totalMembers && stats.totalMembers > 0
                  ? String(stats.totalMembers)
                  : "—"
              }
              icon={Users}
            />
          </div>
        </section>

        {/* ===== C. Tournament terkini =====
            Live data — render the latest active room as a featured
            CTA when one exists. Falls back to a generic "buka jadwal"
            card when no rooms are active. */}
        {stats?.latestActiveRoom ? (
          <section className="soft-card overflow-hidden p-0">
            <div className="bg-gradient-to-br from-emerald-500/15 to-emerald-500/5 px-5 py-3">
              <p className="eyebrow text-emerald-700">Tournament Aktif</p>
            </div>
            <div className="px-5 py-4 sm:px-6 sm:py-5">
              <div className="flex items-start gap-3">
                <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-700">
                  <Trophy className="h-5 w-5" aria-hidden />
                </div>
                <div className="min-w-0 flex-1">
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
                className="soft-button-primary mt-4 inline-flex w-full items-center justify-between !py-2.5"
              >
                <span>
                  {stats.latestActiveRoom.status === "Open"
                    ? "Daftar Sekarang"
                    : "Lihat Detail"}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link
                to="/jadwal"
                className="mt-2 block text-center text-xs font-semibold text-[var(--ink-muted)] underline-offset-2 hover:underline"
              >
                Lihat semua turney →
              </Link>
            </div>
          </section>
        ) : (
          <section className="soft-card p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--ink)]/8 text-[var(--ink)]">
                <Calendar className="h-5 w-5" aria-hidden />
              </div>
              <div className="flex-1">
                <p className="eyebrow">Tournament</p>
                <h2 className="mt-0.5 text-base font-bold text-[var(--ink)]">
                  Belum ada turney aktif
                </h2>
                <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                  Admin lagi nyiapin sesi berikutnya. Cek arsip turney
                  selesai di halaman jadwal.
                </p>
              </div>
            </div>
            <Link
              to="/jadwal"
              className="soft-button-secondary mt-4 inline-flex w-full items-center justify-between !py-2.5"
            >
              <span>Buka Jadwal</span>
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </section>
        )}

        {/* ===== D. Sosmed cards ===== */}
        <section>
          <div className="mb-3 flex items-center justify-between px-1">
            <h2 className="text-sm font-bold tracking-wider text-[var(--ink-muted)] uppercase">
              Ikuti PLP
            </h2>
            <span className="text-[11px] text-[var(--ink-muted)]">
              @pakloginpak
            </span>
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
                    "flex items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 ring-1 ring-transparent transition-colors hover:bg-[var(--surface-frame)] hover:" +
                    meta.ring
                  }
                >
                  <div
                    className={
                      "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg " +
                      meta.bg
                    }
                  >
                    <SosmedIcon
                      platform={s.platform}
                      className={"h-5 w-5 " + meta.iconColor}
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--ink-muted)]">
                      {meta.label}
                    </p>
                    <p className="truncate text-sm font-bold text-[var(--ink)]">
                      @{s.username}
                    </p>
                  </div>
                </a>
              );
            })}
          </div>
        </section>

        {/* ===== E. Champion showcase ===== */}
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
                <p className="mt-1 text-lg font-bold leading-tight">
                  {champTeam}
                </p>
                {champCaption && (
                  <p className="mt-1 text-xs text-white/80">{champCaption}</p>
                )}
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
                  <h2 className="text-base font-bold text-[var(--ink)]">
                    {champTeam}
                  </h2>
                </div>
              </div>
              <p className="text-sm text-[var(--ink-secondary)]">
                {champCaption}
              </p>
            </div>
          )}
        </section>

        {/* ===== F. Quick actions ===== */}
        <section className="grid gap-3 sm:grid-cols-2">
          <Link to="/profile" className="soft-card flex items-center gap-3 p-4 transition-colors hover:bg-[var(--surface-frame)]">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--ink)]/8 text-[var(--ink)]">
              <Pencil className="h-5 w-5" aria-hidden />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[var(--ink)]">
                Update Profil
              </p>
              <p className="text-xs text-[var(--ink-muted)]">
                Ganti role, rank, foto avatar.
              </p>
            </div>
            <ChevronRight
              className="h-4 w-4 text-[var(--ink-muted)]"
              aria-hidden
            />
          </Link>

          {adminWA ? (
            <a
              href={`https://wa.me/${adminWA.replace(/\D/g, "")}`}
              target="_blank"
              rel="noopener noreferrer"
              className="soft-card flex items-center gap-3 p-4 transition-colors hover:bg-[var(--surface-frame)]"
            >
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-700">
                <MessageCircle className="h-5 w-5" aria-hidden />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[var(--ink)]">
                  Lapor Admin
                </p>
                <p className="text-xs text-[var(--ink-muted)]">
                  Chat WhatsApp admin {adminWA}.
                </p>
              </div>
              <ChevronRight
                className="h-4 w-4 text-[var(--ink-muted)]"
                aria-hidden
              />
            </a>
          ) : (
            <div className="soft-card flex items-center gap-3 p-4 opacity-60">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--surface-frame)] text-[var(--ink-muted)]">
                <MessageCircle className="h-5 w-5" aria-hidden />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[var(--ink)]">
                  Lapor Admin
                </p>
                <p className="text-xs text-[var(--ink-muted)]">
                  Admin belum set nomor.
                </p>
              </div>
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

function StatCard({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3 text-center">
      <div className="mx-auto mb-1 inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--surface)] text-[var(--ink-muted)]">
        <Icon className="h-3.5 w-3.5" aria-hidden />
      </div>
      <p className="text-base font-bold leading-none text-[var(--ink)]">
        {value}
      </p>
      <p className="mt-1 text-[10px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
        {label}
      </p>
    </div>
  );
}

function SosmedIcon({
  platform,
  className,
}: {
  platform: string;
  className?: string;
}) {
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
