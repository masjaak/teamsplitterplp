// Phase 5 — public PLP landing (shown to SIGNED-OUT visitors at "/").
// Public-safe only: aggregate member counts, public tournament titles +
// champions, social links from community settings. No member PII.

import { Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { PLP_FAQ } from "@/lib/plp-faq";
import {
  Bell,
  CalendarClock,
  ChevronRight,
  ClipboardList,
  Crown,
  Gamepad2,
  MapPin,
  Medal,
  RadioTower,
  ShieldCheck,
  Smartphone,
  Trophy,
  UserPlus,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";

type Distribution = {
  totalMembers: number;
  totalClaimed: number;
  totalCities: number;
  totalProvinces: number;
};

type CommunitySettings = {
  sosmedLinks: Array<{ platform: string; username: string; url: string }>;
};

type Tournament = {
  id: string;
  title: string;
  status: string;
  champion: string | null;
  bracketStatus: string | null;
};

export function PublicLanding() {
  const dist = useQuery(anyApi.memberDirectory.getMemberDistributionFromDatabase, {}) as
    | Distribution
    | undefined;
  const settings = useQuery(anyApi.community.getCommunitySettings, {}) as
    | CommunitySettings
    | null
    | undefined;
  const tournaments = useQuery(anyApi.publicContent.publicTournamentList, {}) as
    | Tournament[]
    | undefined;

  const champions = (tournaments ?? []).filter((t) => t.champion).slice(0, 3);
  const sosmed = settings?.sosmedLinks ?? [];
  const socialLink =
    sosmed.find((s) => s.username.toLowerCase().includes("pakloginpak")) ?? sosmed[0] ?? null;
  const tournamentCards = buildTournamentCards(champions);
  const stats = [
    {
      icon: <Users className="h-4 w-4" />,
      label: "Member aktif",
      value: dist && dist.totalMembers > 0 ? formatNumber(dist.totalMembers) : "Komunitas",
    },
    {
      icon: <MapPin className="h-4 w-4" />,
      label: "Kota",
      value: dist && dist.totalCities > 0 ? formatNumber(dist.totalCities) : "Indonesia",
    },
    {
      icon: <ShieldCheck className="h-4 w-4" />,
      label: "Profil tersambung",
      value: dist && dist.totalClaimed > 0 ? formatNumber(dist.totalClaimed) : "Rapi",
    },
    {
      icon: <Trophy className="h-4 w-4" />,
      label: "Turnamen",
      value: tournaments && tournaments.length > 0 ? formatNumber(tournaments.length) : "Internal",
    },
  ];

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        name: "PakLoginPak",
        alternateName: "PLP",
        url: "https://pakloginpak.com",
        description: "Komunitas Mobile Legends bapak-bapak Indonesia.",
        ...(sosmed.length > 0 ? { sameAs: sosmed.map((s) => s.url) } : {}),
      },
      {
        "@type": "WebSite",
        name: "PakLoginPak",
        url: "https://pakloginpak.com",
      },
      {
        "@type": "FAQPage",
        mainEntity: PLP_FAQ.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: { "@type": "Answer", text: item.a },
        })),
      },
    ],
  };

  return (
    <main className="page-shell calm plp-landing">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <div className="page-frame plp-landing-frame mx-auto max-w-6xl">
        <header className="plp-nav" aria-label="Navigasi beranda">
          <Link to="/" className="plp-brand" aria-label="Pak Login Pak">
            <img src="/plp-logo.png" alt="" className="h-10 w-10 rounded-2xl" />
            <span>Pak Login Pak</span>
          </Link>
          <nav className="hidden items-center gap-2 text-sm font-semibold text-[var(--plp-muted)] sm:flex">
            <Link to="/turnamen" className="plp-nav-link">
              Turnamen
            </Link>
            <Link to="/map" className="plp-nav-link">
              Map
            </Link>
            <Link to="/sign-in" className="plp-nav-link">
              Masuk
            </Link>
          </nav>
        </header>

        <section className="plp-hero">
          <div className="plp-hero-copy">
            <p className="eyebrow text-[var(--plp-gold)]">Komunitas MLBB bapak-bapak</p>
            <h1 className="plp-hero-title">PAK LOGIN PAK</h1>
            <p className="mt-5 max-w-xl text-lg leading-8 text-[var(--plp-soft-text)]">
              Komunitas MLBB bapak-bapak buat mabar, sparring, dan turnamen yang lebih rapi. Mainnya
              santai, tapi room, roster, dan jadwal tetap beres.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link to="/sign-up" className="soft-button-primary plp-primary-cta sm:w-auto">
                Daftar Sekarang
                <ChevronRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link to="/sign-in" className="soft-button-secondary plp-secondary-cta">
                Masuk ke Apps
              </Link>
              <Link to="/jadwal" className="soft-button-secondary plp-ghost-cta">
                Lihat Room Aktif
              </Link>
            </div>
            <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {stats.map((item) => (
                <Stat key={item.label} {...item} />
              ))}
            </div>
          </div>

          <div className="plp-hero-visual" aria-label="Visual komunitas Pak Login Pak" role="img">
            <div className="plp-hero-photo">
              <img
                src="/backgroundtimsplitterlandscape.webp"
                alt="Poster suasana MLBB Pak Login Pak"
              />
              <div className="plp-hero-photo-shade" />
            </div>
            <img className="plp-hero-logo" src="/plp-logo.png" alt="Logo Pak Login Pak" />
            <div className="plp-hero-device" aria-hidden>
              <div className="plp-device-top">
                <span>PLP Match Room</span>
                <RadioTower className="h-4 w-4" />
              </div>
              <div className="plp-device-score">
                <span>5v5</span>
                <strong>Draft Ready</strong>
              </div>
              <div className="plp-device-row">
                <span>Roster</span>
                <b>10/10</b>
              </div>
              <div className="plp-device-row">
                <span>Cadangan</span>
                <b>Standby</b>
              </div>
            </div>
            <div className="plp-hero-chip" aria-hidden>
              <Trophy className="h-4 w-4" />
              Grand Final vibes
            </div>
          </div>
        </section>

        <section className="plp-section">
          <div className="plp-section-heading">
            <p className="eyebrow">Kenapa gabung PLP?</p>
            <h2>Tempat mabar yang hangat, tapi operasionalnya rapi.</h2>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <Feature
              icon={<Gamepad2 className="h-5 w-5" />}
              title="Mabar lebih gampang"
              body="Room mabar lebih gampang diatur, dari jadwal sampai slot player."
            />
            <Feature
              icon={<CalendarClock className="h-5 w-5" />}
              title="Jadwal turnamen jelas"
              body="Match, bracket, dan pengumuman tidak gampang kelewat."
            />
            <Feature
              icon={<Users className="h-5 w-5" />}
              title="Data member rapi"
              body="Profil MLBB, role, rank, dan domisili tersimpan lebih jelas."
            />
            <Feature
              icon={<ClipboardList className="h-5 w-5" />}
              title="Room dan roster terkontrol"
              body="Admin bisa kelola roster, cadangan, dan slot tanpa ribet."
            />
            <Feature
              icon={<Bell className="h-5 w-5" />}
              title="Notifikasi update"
              body="Info penting bisa sampai ke member lebih cepat."
            />
            <Feature
              icon={<MapPin className="h-5 w-5" />}
              title="Map sebaran member"
              body="Lihat komunitas PLP dari berbagai kota, tanpa buka data pribadi."
            />
          </div>
        </section>

        <section className="plp-section plp-tournament-band">
          <div className="plp-section-heading">
            <p className="eyebrow text-[var(--plp-gold)]">Turnamen Komunitas</p>
            <h2>Turnamen Komunitas yang Rapi, Seru, dan Tetap Santai</h2>
            <p>
              Dari bracket sampai champion moment, PLP dibuat supaya bapak-bapak bisa fokus main
              tanpa kehilangan ritme komunitas.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-4">
            {tournamentCards.map((card) => (
              <TournamentCard key={card.title} {...card} />
            ))}
          </div>
          <Link to="/turnamen" className="soft-button-secondary plp-dark-link mt-5 inline-flex">
            Lihat Turnamen
            <ChevronRight className="h-4 w-4" aria-hidden />
          </Link>
        </section>

        <section className="plp-section plp-how">
          <div className="plp-section-heading">
            <p className="eyebrow">Cara Kerjanya</p>
            <h2>Dari daftar sampai masuk room, alurnya dibuat pendek.</h2>
          </div>
          <div className="plp-steps" aria-label="Cara gabung Pak Login Pak">
            {[
              {
                icon: <UserPlus className="h-5 w-5" />,
                title: "Daftar akun",
                body: "Mulai dari akun PLP supaya akses app dan update komunitas lebih aman.",
              },
              {
                icon: <Smartphone className="h-5 w-5" />,
                title: "Lengkapi profil MLBB",
                body: "Isi nickname, role, rank, dan domisili biar admin gampang baca kebutuhan room.",
              },
              {
                icon: <ClipboardList className="h-5 w-5" />,
                title: "Join room atau jadi cadangan",
                body: "Masuk roster utama kalau slot tersedia, atau tetap standby sebagai cadangan.",
              },
              {
                icon: <Medal className="h-5 w-5" />,
                title: "Ikut mabar dan turnamen",
                body: "Datang sesuai jadwal, main bareng, dan nikmati ritme komunitas yang lebih solid.",
              },
            ].map((step, index) => (
              <div className="plp-step" key={step.title}>
                <div className="plp-step-number">{String(index + 1).padStart(2, "0")}</div>
                <div className="plp-step-icon">{step.icon}</div>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="plp-section plp-map-teaser">
          <div>
            <p className="eyebrow">Map Member</p>
            <h2>Lihat sebaran member PLP dari berbagai kota.</h2>
            <p>
              Map publik cuma menampilkan angka agregat. Aman buat komunitas, tetap berguna buat
              lihat seberapa luas PLP berkembang.
            </p>
          </div>
          <div className="plp-map-panel" aria-hidden>
            <div className="plp-map-pin pin-a" />
            <div className="plp-map-pin pin-b" />
            <div className="plp-map-pin pin-c" />
            <div className="plp-map-line" />
            <span>
              {dist && dist.totalProvinces > 0
                ? `${dist.totalProvinces} provinsi`
                : "PLP Indonesia"}
            </span>
          </div>
          <Link to="/map" className="soft-button-primary plp-primary-cta sm:w-auto">
            Lihat Map Member
            <ChevronRight className="h-4 w-4" aria-hidden />
          </Link>
        </section>

        <section className="plp-section plp-final-cta">
          <div>
            <p className="eyebrow text-[var(--plp-gold)]">Gabung komunitas</p>
            <h2>Gabung bareng bapak-bapak PLP.</h2>
            <p>Mabar boleh santai, tapi datanya tetap rapi.</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Link to="/sign-up" className="soft-button-primary plp-primary-cta sm:w-auto">
              Daftar Sekarang
            </Link>
            <Link to="/sign-in" className="soft-button-secondary plp-secondary-cta">
              Masuk Apps
            </Link>
            {socialLink ? (
              <a
                href={socialLink.url}
                target="_blank"
                rel="noopener noreferrer"
                className="soft-button-secondary plp-secondary-cta"
              >
                Follow @{socialLink.username}
              </a>
            ) : (
              <a
                href="https://www.instagram.com/pakloginpak"
                target="_blank"
                rel="noopener noreferrer"
                className="soft-button-secondary plp-secondary-cta"
              >
                Follow @pakloginpak
              </a>
            )}
          </div>
        </section>

        <section className="plp-section">
          <div className="plp-section-heading">
            <p className="eyebrow">FAQ</p>
            <h2>Yang sering ditanya sebelum ikut login.</h2>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {PLP_FAQ.map((item) => (
              <details key={item.q} className="soft-card plp-faq-card">
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        <footer className="plp-footer">
          <div>
            <p className="font-black uppercase text-[var(--plp-ink)]">Pak Login Pak</p>
            <p className="mt-1 text-sm text-[var(--plp-muted)]">
              Komunitas Mobile Legends bapak-bapak Indonesia.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 text-sm font-semibold">
            <Link to="/about">Tentang</Link>
            <Link to="/turnamen">Turnamen</Link>
            <Link to="/faq">FAQ</Link>
            <Link to="/map">Map</Link>
          </div>
        </footer>
      </div>
    </main>
  );
}

function buildTournamentCards(champions: Tournament[]) {
  const fallback = [
    {
      icon: <Trophy className="h-5 w-5" />,
      title: "Bracket Match",
      body: "Alur match lebih kebaca dari awal sampai final.",
      meta: "Internal season",
    },
    {
      icon: <Gamepad2 className="h-5 w-5" />,
      title: "Team Split",
      body: "Pembagian tim dibuat rapi supaya match tetap enak.",
      meta: "Roster balance",
    },
    {
      icon: <ClipboardList className="h-5 w-5" />,
      title: "Roster Room",
      body: "Slot utama dan cadangan bisa dipantau admin.",
      meta: "10 player siap",
    },
    {
      icon: <Crown className="h-5 w-5" />,
      title: "Champion Moment",
      body: "Juara komunitas punya highlight yang layak dirayakan.",
      meta: "Serius tapi santai",
    },
  ];

  if (champions.length === 0) return fallback;

  return fallback.map((card, index) => {
    const champion = champions[index];
    if (!champion) return card;
    return {
      ...card,
      title: champion.title,
      body: `Champion: ${champion.champion}`,
      meta: champion.status,
    };
  });
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("id-ID").format(value);
}

function Stat({ icon, label, value }: { icon?: ReactNode; label: string; value: string }) {
  return (
    <div className="plp-stat-card">
      <div>
        {icon}
        <p>{label}</p>
      </div>
      <strong>{value}</strong>
    </div>
  );
}

function Feature({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return (
    <article className="soft-card plp-feature-card">
      <div className="plp-feature-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{body}</p>
    </article>
  );
}

function TournamentCard({
  icon,
  title,
  body,
  meta,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  meta: string;
}) {
  return (
    <article className="plp-tournament-card">
      <div className="plp-tournament-icon">{icon}</div>
      <p className="plp-tournament-meta">{meta}</p>
      <h3>{title}</h3>
      <p>{body}</p>
    </article>
  );
}
