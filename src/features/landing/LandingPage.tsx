import { Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import {
  ArrowUpRight,
  BellRing,
  CalendarDays,
  ChevronRight,
  Crown,
  Gamepad2,
  History,
  LogIn,
  Map,
  Medal,
  RadioTower,
  ShieldCheck,
  Shuffle,
  Trophy,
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

const navItems = [
  { label: "Home", to: "/" },
  { label: "Mabar", to: "/jadwal" },
  { label: "Turnamen", to: "/turnamen" },
  { label: "Map", to: "/distribution-map" },
  { label: "History", to: "/history" },
  { label: "Apps", to: "/sign-in" },
] as const;

const communityCards = [
  {
    icon: <CalendarDays className="h-5 w-5" />,
    title: "Mabar Terjadwal",
    body: "Room, slot, dan cadangan dibuat kebaca supaya bapak-bapak tinggal siap login.",
  },
  {
    icon: <Trophy className="h-5 w-5" />,
    title: "Turnamen Internal",
    body: "Season komunitas dengan bracket, jadwal, dan champion moment yang rapi.",
  },
  {
    icon: <ShieldCheck className="h-5 w-5" />,
    title: "Komunitas Anti Toxic",
    body: "Santai di obrolan, tetap kompetitif di match, dan saling jaga ritme komunitas.",
  },
];

const activityCards = [
  {
    title: "Mabar Malam",
    meta: "Weeknight room",
    time: "20.30 WIB",
    body: "Main bareng setelah urusan rumah dan kerja selesai.",
    to: "/jadwal",
  },
  {
    title: "Turnamen Internal",
    meta: "Season komunitas",
    time: "Bracket aktif",
    body: "Format kompetitif yang tetap ramah buat bapak-bapak.",
    to: "/turnamen",
  },
  {
    title: "Sparring / Competitive",
    meta: "Roster siap",
    time: "By schedule",
    body: "Latihan draft, role, dan chemistry team tanpa drama.",
    to: "/jadwal",
  },
  {
    title: "Team Split Otomatis",
    meta: "Balanced room",
    time: "Admin tools",
    body: "Bantu bagi tim dengan data role, rank, dan status member.",
    to: "/sign-in",
  },
];

const appFeatures = [
  {
    icon: <LogIn className="h-5 w-5" />,
    title: "Login Member",
    body: "Akun member untuk masuk ke alur komunitas PLP.",
  },
  {
    icon: <CalendarDays className="h-5 w-5" />,
    title: "Jadwal Room",
    body: "Cek room mabar dan turnamen yang sedang dibuka.",
  },
  {
    icon: <Shuffle className="h-5 w-5" />,
    title: "Team Split",
    body: "Susun tim dari data member yang sudah siap main.",
  },
  {
    icon: <Medal className="h-5 w-5" />,
    title: "Competitive Selection",
    body: "Seleksi kompetitif untuk match yang butuh roster lebih serius.",
  },
  {
    icon: <Map className="h-5 w-5" />,
    title: "Distribution Map",
    body: "Sebaran member dalam data agregat yang aman dilihat publik.",
  },
  {
    icon: <BellRing className="h-5 w-5" />,
    title: "Push Announcements",
    body: "Update penting komunitas masuk tanpa tenggelam di chat.",
  },
  {
    icon: <History className="h-5 w-5" />,
    title: "History Turnamen",
    body: "Jejak season, champion, dan momen komunitas tersimpan rapi.",
  },
];

const testimonials = [
  {
    quote: "Mabar jadi lebih rapi, nggak ribet cari team.",
    role: "Member PLP",
  },
  {
    quote: "Turnamen internalnya seru tapi tetap santai.",
    role: "Captain Team",
  },
  {
    quote: "Cocok buat bapak-bapak yang pengen main serius tanpa toxic.",
    role: "Admin Turnamen",
  },
];

const faqItems = [
  {
    q: "Apa itu Pak Login Pak?",
    a: "Pak Login Pak adalah komunitas MLBB bapak-bapak yang mainnya santai, komunikasinya rapi, tapi tetap kompetitif.",
  },
  {
    q: "Siapa yang bisa join PLP?",
    a: "Pemain dewasa yang ingin mabar dengan kultur komunitas yang hangat, mature, solid, dan tidak toxic.",
  },
  {
    q: "Apakah pemula boleh ikut?",
    a: "Boleh. Yang penting mau komunikasi rapi, menghargai jadwal, dan ikut aturan komunitas.",
  },
  {
    q: "Gimana cara ikut mabar atau turnamen?",
    a: "Masuk PLP Apps, lengkapi profil, lalu cek jadwal room atau turnamen yang sedang dibuka.",
  },
  {
    q: "Apakah ada sistem team split otomatis?",
    a: "Ada. PLP punya tools untuk bantu split team dan pilihan kompetitif berdasarkan data yang tersedia.",
  },
  {
    q: "Apakah PLP anti toxic?",
    a: "Iya. PLP menjaga ruang main yang santai, matang, dan kompetitif tanpa budaya saling menjatuhkan.",
  },
];

const socialPlatforms = ["Instagram", "TikTok", "YouTube", "Threads", "Discord"];

export const LANDING_SECTION_ORDER = [
  "A / Hero",
  "B / Community",
  "C / Mabar & Turnamen",
  "D / Fitur Apps",
  "E / Sebaran Member",
  "F / Community Voice",
  "G / FAQ",
  "H / Contact / CTA",
] as const;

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

  const socialLinks = buildSocialLinks(settings?.sosmedLinks ?? []);
  const proofStats = [
    {
      label: "Member Terdaftar",
      value: dist && dist.totalMembers > 0 ? formatNumber(dist.totalMembers) : "PLP",
    },
    {
      label: "Kota Terpantau",
      value: dist && dist.totalCities > 0 ? formatNumber(dist.totalCities) : "Indonesia",
    },
    {
      label: "Room Aktif",
      value: "Mabar",
    },
    {
      label: "Season Turnamen",
      value: tournaments && tournaments.length > 0 ? formatNumber(tournaments.length) : "Internal",
    },
  ];

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        name: "Pak Login Pak",
        alternateName: "PLP",
        url: "https://pakloginpak.com",
        description: "Komunitas MLBB bapak-bapak yang rapi, kompetitif, santai, dan solid.",
        sameAs: socialLinks.map((item) => item.url),
      },
      {
        "@type": "FAQPage",
        mainEntity: faqItems.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: { "@type": "Answer", text: item.a },
        })),
      },
    ],
  };

  return (
    <main className="landing-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <Hero stats={proofStats} />
      <SectionShell marker="B / Community" className="landing-section-light">
        <div className="landing-community-grid">
          <div>
            <p className="landing-kicker">Komunitas bapak-bapak yang tetap niat</p>
            <h2>Pak Login Pak adalah tempat main yang santai, rapi, dan solid.</h2>
            <p>
              Pak Login Pak adalah komunitas MLBB bapak-bapak yang mainnya santai, komunikasinya
              rapi, tapi tetap kompetitif. Mabar jalan, turnamen hidup, dan data komunitas tetap
              tertata.
            </p>
          </div>
          <div className="landing-community-cards">
            {communityCards.map((card) => (
              <FeatureCard key={card.title} {...card} />
            ))}
          </div>
        </div>
      </SectionShell>

      <SectionShell marker="C / Mabar & Turnamen" className="landing-section-dark">
        <div className="landing-split-heading">
          <div>
            <p className="landing-kicker">Aktivitas komunitas</p>
            <h2>Mabar, sparring, dan season internal punya tempat yang jelas.</h2>
          </div>
          <Link to="/jadwal" className="landing-inline-link">
            Lihat Jadwal <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="landing-activity-list">
          {activityCards.map((card, index) => (
            <ActivityCard key={card.title} index={index + 1} {...card} />
          ))}
        </div>
      </SectionShell>

      <SectionShell marker="D / Fitur Apps" className="landing-section-light landing-app-section">
        <div className="landing-app-copy">
          <p className="landing-kicker">PLP Apps</p>
          <h2>Sistem komunitas yang terasa seperti clubhouse digital.</h2>
          <p>
            PLP Apps bukan dashboard kosong. Ini tempat member masuk room, lihat jadwal, cek map,
            baca announcement, dan mengikuti history turnamen komunitas.
          </p>
        </div>
        <div className="landing-app-layout">
          <div className="landing-phone-card" aria-label="Preview PLP Apps" role="img">
            <div className="landing-phone-top">
              <span>PLP Apps</span>
              <RadioTower className="h-4 w-4" />
            </div>
            <strong>Room malam ini siap jalan.</strong>
            <div className="landing-phone-row">
              <span>Roster</span>
              <b>10/10</b>
            </div>
            <div className="landing-phone-row">
              <span>Backup</span>
              <b>Standby</b>
            </div>
            <div className="landing-phone-bracket">
              <span />
              <span />
              <span />
            </div>
          </div>
          <div className="landing-feature-grid">
            {appFeatures.map((feature) => (
              <FeatureCard key={feature.title} {...feature} />
            ))}
          </div>
        </div>
      </SectionShell>

      <SectionShell marker="E / Sebaran Member" className="landing-section-map">
        <div className="landing-map-copy">
          <p className="landing-kicker">Distribution map</p>
          <h2>Sebaran member PLP terlihat tanpa membuka data pribadi.</h2>
          <p>
            Map publik menampilkan gambaran komunitas secara agregat. Cukup untuk melihat kota dan
            provinsi yang mulai ramai, tetap aman untuk member.
          </p>
          <Link to="/distribution-map" className="landing-button landing-button-dark">
            Lihat Distribution Map
            <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
        <div
          className="landing-map-board landing-dotted"
          aria-label="Sebaran member PLP"
          role="img"
        >
          <div className="landing-map-route" />
          <span className="landing-map-pin pin-one" />
          <span className="landing-map-pin pin-two" />
          <span className="landing-map-pin pin-three" />
          <span className="landing-map-pin pin-four" />
          <div className="landing-map-stat">
            <strong>
              {dist && dist.totalProvinces > 0 ? formatNumber(dist.totalProvinces) : "Nusantara"}
            </strong>
            <span>Provinsi terpantau</span>
          </div>
        </div>
      </SectionShell>

      <SectionShell marker="F / Community Voice" className="landing-section-light">
        <div className="landing-split-heading">
          <div>
            <p className="landing-kicker">Suara komunitas</p>
            <h2>Serius saat match, tetap hangat setelah game selesai.</h2>
          </div>
        </div>
        <div className="landing-testimonial-grid">
          {testimonials.map((item) => (
            <figure key={item.quote} className="landing-quote-card">
              <blockquote>“{item.quote}”</blockquote>
              <figcaption>{item.role}</figcaption>
            </figure>
          ))}
        </div>
      </SectionShell>

      <SectionShell marker="G / FAQ" className="landing-section-light landing-faq-section">
        <div className="landing-split-heading">
          <div>
            <p className="landing-kicker">FAQ</p>
            <h2>Yang sering ditanya sebelum ikut login.</h2>
          </div>
        </div>
        <div className="landing-faq-list">
          {faqItems.map((item) => (
            <details key={item.q} className="landing-faq-row">
              <summary>
                {item.q}
                <ChevronRight className="h-5 w-5" aria-hidden />
              </summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </SectionShell>

      <SectionShell marker="H / Contact / CTA" className="landing-final-section">
        <div className="landing-final-grid">
          <div>
            <p className="landing-kicker">Pak Login Pak</p>
            <h2>SIAP LOGIN BARENG BAPAK-BAPAK?</h2>
          </div>
          <div className="landing-final-actions">
            <Link to="/sign-in" className="landing-button landing-button-lime">
              Masuk PLP Apps
              <ChevronRight className="h-4 w-4" />
            </Link>
            <Link to="/jadwal" className="landing-button landing-button-outline">
              Lihat Jadwal
            </Link>
          </div>
        </div>
        <Footer socialLinks={socialLinks} />
      </SectionShell>
    </main>
  );
}

function Hero({ stats }: { stats: Array<{ label: string; value: string }> }) {
  return (
    <section className="landing-hero landing-dotted" aria-labelledby="landing-title">
      <header className="landing-nav" aria-label="Navigasi public">
        <Link to="/" className="landing-brand" aria-label="Pak Login Pak">
          <img src="/plp-logo.png" alt="" />
          <span>Pak Login Pak</span>
        </Link>
        <nav aria-label="Navigasi utama">
          {navItems.map((item) => (
            <Link key={item.label} to={item.to}>
              {item.label}
            </Link>
          ))}
        </nav>
        <Link to="/sign-in" className="landing-nav-cta">
          Masuk PLP Apps
        </Link>
      </header>

      <div className="landing-hero-grid">
        <div className="landing-hero-copy">
          <SectionMarker label="A / Hero" />
          <p className="landing-kicker">Komunitas MLBB bapak-bapak</p>
          <h1 id="landing-title">
            MABAR RAPI.
            <br />
            TURNAMEN SERU.
            <br />
            KOMUNITAS SOLID.
          </h1>
          <p>
            PLP menggabungkan kultur mabar yang matang dengan sistem room, team split, distribution
            map, history, dan announcement yang rapi.
          </p>
          <div className="landing-hero-actions">
            <Link to="/sign-in" className="landing-button landing-button-lime">
              Masuk PLP Apps
              <ChevronRight className="h-4 w-4" />
            </Link>
            <Link to="/jadwal" className="landing-button landing-button-outline">
              Lihat Jadwal
            </Link>
          </div>
        </div>

        <div className="landing-hero-visual" aria-label="PLP community match collage" role="img">
          <div className="landing-big-type">PLP</div>
          <img src="/backgroundtimsplitterlandscape.webp" alt="" className="landing-hero-image" />
          <div className="landing-card-cluster">
            <HeroCard
              icon={<Users className="h-4 w-4" />}
              title="Community stats"
              value="Bapak-bapak ready"
            />
            <HeroCard
              icon={<Gamepad2 className="h-4 w-4" />}
              title="Next match"
              value="Mabar malam"
            />
            <HeroCard
              icon={<Crown className="h-4 w-4" />}
              title="Tournament season"
              value="Internal bracket"
            />
            <HeroCard
              icon={<Map className="h-4 w-4" />}
              title="Map teaser"
              value="Kota terpantau"
            />
          </div>
        </div>
      </div>

      <div className="landing-stat-strip" aria-label="Ringkasan PLP">
        {stats.map((stat) => (
          <div key={stat.label}>
            <strong>{stat.value}</strong>
            <span>{stat.label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function SectionShell({
  marker,
  className,
  children,
}: {
  marker: string;
  className: string;
  children: ReactNode;
}) {
  return (
    <section className={`landing-section ${className}`}>
      <div className="landing-section-inner">
        <SectionMarker label={marker} />
        {children}
      </div>
    </section>
  );
}

function SectionMarker({ label }: { label: string }) {
  return (
    <div className="landing-marker" aria-label={label}>
      <span>{label.split(" / ")[0]}</span>
      <b>{label.split(" / ")[1]}</b>
    </div>
  );
}

function FeatureCard({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return (
    <article className="landing-feature-card">
      <div>{icon}</div>
      <h3>{title}</h3>
      <p>{body}</p>
    </article>
  );
}

function ActivityCard({
  index,
  title,
  meta,
  time,
  body,
  to,
}: {
  index: number;
  title: string;
  meta: string;
  time: string;
  body: string;
  to: string;
}) {
  return (
    <article className="landing-activity-card">
      <span>{String(index).padStart(2, "0")}</span>
      <div>
        <p>{meta}</p>
        <h3>{title}</h3>
        <small>{time}</small>
      </div>
      <p>{body}</p>
      <Link to={to} aria-label={`Buka ${title}`}>
        <ArrowUpRight className="h-5 w-5" />
      </Link>
    </article>
  );
}

function HeroCard({ icon, title, value }: { icon: ReactNode; title: string; value: string }) {
  return (
    <article className="landing-hero-card">
      <div>{icon}</div>
      <span>{title}</span>
      <strong>{value}</strong>
    </article>
  );
}

function Footer({
  socialLinks,
}: {
  socialLinks: Array<{ platform: string; username: string; url: string }>;
}) {
  return (
    <footer className="landing-footer">
      <div className="landing-footer-top">
        <div>
          <img src="/plp-logo.png" alt="Logo Pak Login Pak" />
          <p>@pakloginpak</p>
        </div>
        <nav aria-label="Social Pak Login Pak">
          {socialLinks.map((link) => (
            <a key={link.platform} href={link.url} target="_blank" rel="noopener noreferrer">
              {link.platform}
            </a>
          ))}
        </nav>
      </div>
      <strong aria-hidden>PAKLOGINPAK</strong>
      <p>© 2026 Pak Login Pak. All Rights Reserved.</p>
    </footer>
  );
}

function buildSocialLinks(settingsLinks: CommunitySettings["sosmedLinks"]) {
  return socialPlatforms.map((platform) => {
    const fromSettings = settingsLinks.find((item) =>
      item.platform.toLowerCase().includes(platform.toLowerCase()),
    );

    return {
      platform,
      username: fromSettings?.username ?? "pakloginpak",
      url: fromSettings?.url ?? fallbackSocialUrl(platform),
    };
  });
}

function fallbackSocialUrl(platform: string) {
  switch (platform) {
    case "TikTok":
      return "https://www.tiktok.com/@pakloginpak";
    case "YouTube":
      return "https://www.youtube.com/@pakloginpak";
    case "Threads":
      return "https://www.threads.net/@pakloginpak";
    case "Discord":
      return "https://discord.gg/pakloginpak";
    default:
      return "https://www.instagram.com/pakloginpak";
  }
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("id-ID").format(value);
}
