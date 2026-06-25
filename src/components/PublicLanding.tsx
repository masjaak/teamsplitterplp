// Public PLP landing (shown to SIGNED-OUT visitors at "/").
// Public-safe only: aggregate member counts, public tournament titles +
// champions, social links from community settings. No member PII.

import { Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { PLP_FAQ } from "@/lib/plp-faq";
import {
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

const featureRows = [
  {
    icon: <Gamepad2 className="h-5 w-5" />,
    title: "Room mabar lebih gampang",
    body: "Slot player, status cadangan, dan kebutuhan room kebaca tanpa harus bongkar chat panjang.",
  },
  {
    icon: <Users className="h-5 w-5" />,
    title: "Roster dan cadangan terpantau",
    body: "Admin bisa lihat siapa yang siap main, siapa standby, dan mana slot yang masih kosong.",
  },
  {
    icon: <CalendarClock className="h-5 w-5" />,
    title: "Jadwal turnamen jelas",
    body: "Match internal punya alur yang gampang diikuti dari room sampai bracket.",
  },
  {
    icon: <ClipboardList className="h-5 w-5" />,
    title: "Data member lebih rapi",
    body: "Profil MLBB, role, rank, dan kota member tersimpan untuk bantu komunitas bergerak lebih teratur.",
  },
];

const onboardingSteps = [
  {
    icon: <UserPlus className="h-5 w-5" />,
    title: "Daftar akun",
    body: "Buka akses app PLP dan masuk ke alur komunitas.",
  },
  {
    icon: <Smartphone className="h-5 w-5" />,
    title: "Lengkapi profil MLBB",
    body: "Isi nickname, role, rank, dan domisili supaya data lu kebaca.",
  },
  {
    icon: <ClipboardList className="h-5 w-5" />,
    title: "Join room atau jadi cadangan",
    body: "Pilih slot utama kalau tersedia, atau tetap standby sebagai backup.",
  },
  {
    icon: <Medal className="h-5 w-5" />,
    title: "Ikut mabar dan turnamen",
    body: "Datang sesuai jadwal, main bareng, dan nikmati ritme komunitas.",
  },
];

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
      <section className="plp-hero plp-hero-editorial" aria-labelledby="plp-hero-title">
        <Header />
        <div className="plp-hero-media" aria-hidden>
          <img src="/backgroundtimsplitterlandscape.webp" alt="" />
        </div>
        <div className="plp-hero-shade" aria-hidden />
        <div className="plp-hero-inner">
          <div className="plp-hero-copy">
            <p className="plp-eyebrow">KOMUNITAS MLBB BAPAK-BAPAK</p>
            <h1 id="plp-hero-title">Mabar rapi. Turnamen jalan.</h1>
            <p className="plp-hero-subcopy">
              Komunitas MLBB buat mabar, sparring, dan turnamen internal yang lebih teratur. Santai
              di obrolan, serius di sistem room, roster, jadwal, dan data member.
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
          <div className="plp-hero-card" aria-label="Pak Login Pak match room" role="img">
            <img src="/plp-logo.png" alt="Logo Pak Login Pak" />
            <div>
              <span>PLP Match Room</span>
              <strong>10/10 roster ready</strong>
            </div>
            <RadioTower className="h-5 w-5" aria-hidden />
          </div>
        </div>
      </section>

      <div className="plp-landing-frame mx-auto">
        <section className="plp-proof-strip" aria-label="Ringkasan komunitas">
          {proofStats.map((item) => (
            <ProofStat key={item.label} {...item} />
          ))}
        </section>

        <section className="plp-section plp-experience-section" id="tentang">
          <div className="plp-experience-media">
            <img src="/og-pakloginpakseason2.jpg" alt="Poster turnamen Pak Login Pak Season 2" />
            <div className="plp-experience-badge">
              <Trophy className="h-4 w-4" />
              Internal season
            </div>
          </div>
          <div className="plp-experience-copy">
            <p className="plp-eyebrow">BUKAN SEKADAR GRUP CHAT</p>
            <h2>Lebih dari grup chat, PLP punya sistem main yang rapi.</h2>
            <p>
              Dari room mabar, profil member, roster, sampai jadwal match, semuanya dibuat supaya
              bapak-bapak bisa login tanpa ribet dan komunitas tetap kebaca.
            </p>
            <Link to="/about" className="plp-text-link">
              Pelajari PLP
              <ChevronRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </section>

        <section className="plp-section plp-feature-rows" aria-labelledby="plp-feature-title">
          <div className="plp-section-heading">
            <p className="plp-eyebrow">YANG DIBERESIN PLP</p>
            <h2 id="plp-feature-title">Hal kecil yang bikin mabar komunitas terasa lebih niat.</h2>
          </div>
          <div className="plp-row-list">
            {featureRows.map((row, index) => (
              <EditorialRow key={row.title} index={index + 1} {...row} />
            ))}
          </div>
        </section>

        <section className="plp-section plp-tournament-feature">
          <div className="plp-system-content">
            <p className="plp-eyebrow">TURNAMEN KOMUNITAS</p>
            <h2>Turnamen komunitas yang rapi, seru, dan tetap santai.</h2>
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
          <div className="plp-system-visual">
            <img src="/og-pakloginpakseason2.jpg" alt="Poster turnamen Pak Login Pak" />
            <div className="plp-system-badge">
              <Crown className="h-4 w-4" />
              Champion Moment
            </div>
          </div>
        </section>

        <section className="plp-section plp-how">
          <div className="plp-section-heading compact">
            <p className="plp-eyebrow">CARA KERJANYA</p>
            <h2>Dari daftar sampai masuk room, alurnya dibuat pendek.</h2>
          </div>
          <div className="plp-steps" aria-label="Cara gabung Pak Login Pak">
            {onboardingSteps.map((step, index) => (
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

        <section className="plp-section plp-community-voice">
          <p className="plp-eyebrow">SUARA KOMUNITAS</p>
          <blockquote>
            “Mainnya tetap santai, tapi room, roster, dan jadwal gak tercecer. Enak buat bapak-bapak
            yang waktunya mepet.”
          </blockquote>
          <span>Pak Login Pak community note</span>
        </section>

        <section className="plp-section plp-faq-section" id="faq">
          <div className="plp-section-heading compact">
            <p className="plp-eyebrow">FAQ</p>
            <h2>Yang sering ditanya sebelum ikut login.</h2>
          </div>
          <div className="plp-faq-grid">
            {PLP_FAQ.map((item) => (
              <details key={item.q} className="plp-faq-card">
                <summary>
                  {item.q}
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="plp-section plp-final-cta">
          <div>
            <p className="plp-eyebrow">GABUNG KOMUNITAS</p>
            <h2>Gabung bareng bapak-bapak PLP.</h2>
            <p>Mabar boleh santai, tapi room, roster, dan jadwal tetap rapi.</p>
          </div>
          <div className="plp-final-actions">
            <Link to="/sign-up" className="plp-button plp-button-primary">
              Daftar Sekarang
            </Link>
            <Link to="/sign-in" className="plp-button plp-button-secondary">
              Masuk Apps
            </Link>
            <a
              href={socialLink?.url ?? "https://www.instagram.com/pakloginpak"}
              target="_blank"
              rel="noopener noreferrer"
              className="plp-button plp-button-secondary"
            >
              Follow @{socialLink?.username ?? "pakloginpak"}
            </a>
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

function EditorialRow({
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
    <article className="plp-editorial-row">
      <span>{String(index).padStart(2, "0")}</span>
      <div className="plp-row-icon">{icon}</div>
      <div>
        <h3>{title}</h3>
        <p>{body}</p>
      </div>
      <ChevronRight className="plp-row-arrow h-5 w-5" aria-hidden />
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
