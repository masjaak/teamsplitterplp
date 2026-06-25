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
  const proofStats = [
    {
      label: "Member aktif",
      value: dist && dist.totalMembers > 0 ? formatNumber(dist.totalMembers) : "Komunitas",
    },
    {
      label: "Kota",
      value: dist && dist.totalCities > 0 ? formatNumber(dist.totalCities) : "Indonesia",
    },
    {
      label: "Profil tersambung",
      value: dist && dist.totalClaimed > 0 ? formatNumber(dist.totalClaimed) : "Rapi",
    },
    {
      label: "Turnamen internal",
      value: tournaments && tournaments.length > 0 ? formatNumber(tournaments.length) : "Aktif",
    },
  ];
  const tournamentCards = buildTournamentCards(champions);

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
      <div className="plp-landing-frame mx-auto">
        <Header />

        <section className="plp-hero" aria-labelledby="plp-hero-title">
          <div className="plp-hero-copy">
            <p className="plp-eyebrow">KOMUNITAS MLBB BAPAK-BAPAK</p>
            <p className="plp-hero-brand">PAK LOGIN PAK</p>
            <h1 id="plp-hero-title">Mabar rapi. Turnamen jalan.</h1>
            <p className="plp-hero-subcopy">
              Komunitas MLBB buat mabar, sparring, dan turnamen internal yang lebih teratur. Dari
              profil member, room, roster, sampai jadwal match dibuat lebih gampang dipantau.
            </p>
            <div className="plp-hero-actions">
              <Link to="/sign-up" className="plp-button plp-button-primary">
                Daftar Sekarang
                <ChevronRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link to="/sign-in" className="plp-button plp-button-secondary">
                Masuk Apps
              </Link>
              <Link to="/jadwal" className="plp-button plp-button-ghost">
                Lihat Room Aktif
              </Link>
            </div>
          </div>

          <div className="plp-hero-visual" aria-label="Visual komunitas Pak Login Pak" role="img">
            <div className="plp-hero-photo">
              <img
                src="/backgroundtimsplitterlandscape.webp"
                alt="Poster suasana MLBB Pak Login Pak"
              />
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

        <section className="plp-proof-strip" aria-label="Ringkasan komunitas">
          {proofStats.map((item) => (
            <ProofStat key={item.label} {...item} />
          ))}
        </section>

        <section className="plp-section plp-feature-mosaic" id="tentang">
          <div className="plp-section-heading">
            <p className="plp-eyebrow">KENAPA GABUNG PLP?</p>
            <h2>Fun seperti grup mabar, rapi seperti sistem turnamen.</h2>
            <p>
              PLP bantu bapak-bapak tetap punya tempat main yang hangat, tapi jadwal, roster, dan
              data member tidak berantakan di chat.
            </p>
          </div>
          <div className="plp-feature-grid">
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
              body="Slot utama dan cadangan bisa dipantau tanpa ribet."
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

        <section className="plp-section plp-tournament-feature">
          <div className="plp-system-visual" aria-hidden>
            <div className="plp-system-poster">
              <img src="/og-pakloginpakseason2.jpg" alt="" />
            </div>
            <div className="plp-system-badge">
              <Crown className="h-4 w-4" />
              Structured Community
            </div>
          </div>
          <div className="plp-system-content">
            <p className="plp-eyebrow">TURNAMEN KOMUNITAS</p>
            <h2>Lebih dari grup chat. PLP punya ritme main yang jelas.</h2>
            <p>
              Dari bracket sampai champion moment, PLP dibuat supaya bapak-bapak bisa fokus main
              tanpa kehilangan ritme komunitas.
            </p>
            <div className="plp-system-list">
              {tournamentCards.map((card) => (
                <SystemPoint key={card.title} {...card} />
              ))}
            </div>
            <Link to="/turnamen" className="plp-button plp-button-dark">
              Lihat Turnamen
              <ChevronRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </section>

        <section className="plp-section plp-how">
          <div className="plp-section-heading">
            <p className="plp-eyebrow">CARA KERJANYA</p>
            <h2>Dari daftar sampai masuk room, alurnya pendek.</h2>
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
              <StepRow key={step.title} index={index + 1} {...step} />
            ))}
          </div>
        </section>

        <section className="plp-section plp-map-teaser">
          <div className="plp-map-copy">
            <p className="plp-eyebrow">MAP MEMBER</p>
            <h2>Lihat sebaran member PLP dari berbagai kota.</h2>
            <p>
              Map publik cuma menampilkan data agregat. Aman buat komunitas, tetap berguna buat
              lihat seberapa luas PLP berkembang.
            </p>
            <Link to="/map" className="plp-button plp-button-primary">
              Lihat Map Member
              <ChevronRight className="h-4 w-4" aria-hidden />
            </Link>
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
        </section>

        <section className="plp-section plp-faq-section" id="faq">
          <div className="plp-section-heading compact">
            <p className="plp-eyebrow">FAQ</p>
            <h2>Yang sering ditanya sebelum ikut login.</h2>
          </div>
          <div className="plp-faq-grid">
            {PLP_FAQ.map((item) => (
              <details key={item.q} className="plp-faq-card">
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="plp-section plp-final-cta">
          <div>
            <p className="plp-eyebrow">GABUNG KOMUNITAS</p>
            <h2>Gabung bareng bapak-bapak PLP.</h2>
            <p>Mabar boleh santai, tapi datanya tetap rapi.</p>
          </div>
          <div className="plp-final-actions">
            <Link to="/sign-up" className="plp-button plp-button-primary">
              Daftar Sekarang
            </Link>
            <Link to="/sign-in" className="plp-button plp-button-secondary">
              Masuk Apps
            </Link>
            {socialLink ? (
              <a
                href={socialLink.url}
                target="_blank"
                rel="noopener noreferrer"
                className="plp-button plp-button-secondary"
              >
                Follow @{socialLink.username}
              </a>
            ) : (
              <a
                href="https://www.instagram.com/pakloginpak"
                target="_blank"
                rel="noopener noreferrer"
                className="plp-button plp-button-secondary"
              >
                Follow @pakloginpak
              </a>
            )}
          </div>
        </section>

        <footer className="plp-footer">
          <div className="plp-footer-brand">
            <img src="/plp-logo.png" alt="" />
            <div>
              <p>Pak Login Pak</p>
              <span>Komunitas Mobile Legends bapak-bapak Indonesia.</span>
            </div>
          </div>
          <div className="plp-footer-links">
            <Link to="/about">Tentang</Link>
            <Link to="/turnamen">Turnamen</Link>
            <Link to="/map">Map</Link>
            <Link to="/faq">FAQ</Link>
            <Link to="/sign-in">Masuk Apps</Link>
            <a href={socialLink?.url ?? "https://www.instagram.com/pakloginpak"}>@pakloginpak</a>
          </div>
        </footer>
      </div>
    </main>
  );
}

function Header() {
  return (
    <header className="plp-nav" aria-label="Navigasi beranda">
      <Link to="/" className="plp-brand" aria-label="Pak Login Pak">
        <img src="/plp-logo.png" alt="" />
        <span>Pak Login Pak</span>
      </Link>
      <nav aria-label="Navigasi utama">
        <Link to="/about">Tentang</Link>
        <Link to="/turnamen">Turnamen</Link>
        <Link to="/map">Map</Link>
        <Link to="/faq">FAQ</Link>
      </nav>
      <Link to="/sign-in" className="plp-nav-cta">
        Masuk Apps
      </Link>
    </header>
  );
}

function buildTournamentCards(champions: Tournament[]) {
  const fallback = [
    {
      icon: <Trophy className="h-5 w-5" />,
      title: "Bracket Match",
      body: "Alur match kebaca dari opening sampai final.",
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

function ProofStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="plp-proof-item">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

function Feature({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return (
    <article className="plp-feature-card">
      <div>{icon}</div>
      <h3>{title}</h3>
      <p>{body}</p>
    </article>
  );
}

function SystemPoint({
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
    <article className="plp-system-point">
      <div className="plp-system-icon">{icon}</div>
      <div>
        <span>{meta}</span>
        <h3>{title}</h3>
        <p>{body}</p>
      </div>
    </article>
  );
}

function StepRow({
  index,
  icon,
  title,
  body,
}: {
  index: number;
  icon: ReactNode;
  title: string;
  body: string;
}) {
  return (
    <article className="plp-step">
      <span>{String(index).padStart(2, "0")}</span>
      <div className="plp-step-icon">{icon}</div>
      <div>
        <h3>{title}</h3>
        <p>{body}</p>
      </div>
    </article>
  );
}
