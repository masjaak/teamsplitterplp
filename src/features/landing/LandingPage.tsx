import { Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import {
  buttonMotion,
  cardReveal,
  imageReveal,
  landingViewport,
  reducedButtonMotion,
  sectionReveal,
  staggerContainer,
  textReveal,
} from "@/features/landing/landingMotion";
import { rowToSnapshot, type SnapshotRow } from "@/lib/distribution-snapshots";
import { detectSuspiciousUserText, getInitialsSafe } from "@/lib/securityText";
import type { CityData } from "@/services/locationAggregator";
import {
  ArrowUpRight,
  BellRing,
  CalendarDays,
  ChevronRight,
  Camera,
  History,
  Image as ImageIcon,
  LogIn,
  Map,
  Medal,
  RadioTower,
  ShieldCheck,
  Shuffle,
  Swords,
  Trophy,
  Users,
} from "lucide-react";
import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

const LandingDistributionMap = lazy(() =>
  import("@/components/distribution-map/DistributionMap").then((m) => ({
    default: m.DistributionMap,
  })),
);

type Distribution = {
  totalMembers: number;
  totalClaimed: number;
  totalCities: number;
  totalProvinces: number;
};

type DistributionPreview = {
  totalMembers: number | null;
  totalCities: number | null;
  totalProvinces: number | null;
  cities: CityData[];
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

type LandingStats = {
  signedInMembersCount: number;
  uniqueCitiesCount: number;
  activeRoomCount: number;
  activeRoomLabel: string | null;
  seasonCount: number;
  updatedAt?: number;
};

type PublicReview = {
  displayName: string;
  username?: string;
  avatarUrl?: string;
  roleLabel: string;
  reviewText: string;
  createdAt?: number;
};

type LandingImageAsset = {
  slotKey: string;
  legacySlotKey?: string;
  title?: string;
  label: string;
  section?: string;
  altText: string;
  caption: string | null;
  imageUrl: string | null;
  images?: LandingAssetImage[];
};

type LandingAssetImage = {
  imageUrl: string | null;
  altText: string;
  caption: string | null;
  sortOrder: number;
  isActive: boolean;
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

const fallbackReviews: PublicReview[] = [
  {
    displayName: "Member PLP",
    reviewText: "Mabar jadi lebih rapi, nggak ribet cari team.",
    roleLabel: "Member PLP",
  },
  {
    displayName: "Captain Team",
    reviewText: "Turnamen internalnya seru tapi tetap santai.",
    roleLabel: "Captain Team",
  },
  {
    displayName: "Admin Turnamen",
    reviewText: "Cocok buat bapak-bapak yang pengen main serius tanpa toxic.",
    roleLabel: "Admin Turnamen",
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

export interface PublicLandingProps {
  dist?: Distribution;
  activeSnapshot?: SnapshotRow | null;
  settings?: CommunitySettings | null;
  tournaments?: Tournament[];
  reviews?: PublicReview[];
  assets?: LandingImageAsset[];
  stats?: LandingStats;
}

export function PublicLanding() {
  return (
    <RouteErrorBoundary fallback={<PublicLandingContent />}>
      <PublicLandingWithQueries />
    </RouteErrorBoundary>
  );
}

function PublicLandingWithQueries() {
  const dist = useQuery(anyApi.memberDirectory.getMemberDistributionFromDatabase, {}) as
    | Distribution
    | undefined;
  const settings = useQuery(anyApi.community.getCommunitySettings, {}) as
    | CommunitySettings
    | null
    | undefined;
  const activeSnapshot = useQuery(anyApi.distributionSnapshots.getActive, {}) as
    | SnapshotRow
    | null
    | undefined;
  const tournaments = useQuery(anyApi.publicContent.publicTournamentList, {}) as
    | Tournament[]
    | undefined;
  const reviews = useQuery(anyApi.publicReviews.listApproved, {}) as PublicReview[] | undefined;
  const assets = useQuery(anyApi.landingAssets.listPublic, {}) as LandingImageAsset[] | undefined;
  const stats = useQuery(anyApi.landingStats.getLandingStats, {}) as LandingStats | undefined;
  const recordEvent = useMutation(anyApi.analytics.recordEvent);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sessionId = getAnonymousSessionId();
    void recordEvent({
      eventType: "landing_view",
      path: window.location.pathname,
      referrer: document.referrer || undefined,
      anonymousSessionId: sessionId,
    }).catch(() => {});
  }, [recordEvent]);

  return (
    <PublicLandingContent
      dist={dist}
      activeSnapshot={activeSnapshot}
      settings={settings}
      tournaments={tournaments}
      reviews={reviews}
      assets={assets}
      stats={stats}
    />
  );
}

export function PublicLandingContent({
  dist,
  activeSnapshot,
  settings,
  tournaments,
  reviews,
  assets,
  stats,
}: PublicLandingProps = {}) {
  const socialLinks = buildSocialLinks(settings?.sosmedLinks ?? []);
  const mapPreview = buildDistributionPreview(activeSnapshot, dist);
  const landingReviews = buildLandingReviews(reviews, reviews === undefined);
  const assetMap = useMemo(() => buildAssetMap(assets), [assets]);
  const reduceMotion = useReducedMotion();
  const interactiveMotion = reduceMotion ? reducedButtonMotion : buttonMotion;
  const marqueeRows = buildReviewMarqueeRows(landingReviews);
  const mapLoading = activeSnapshot === undefined && dist === undefined;
  const assetsLoading = assets === undefined;
  const proofStats = [
    {
      label: "Member App",
      value: stats ? formatNumber(stats.signedInMembersCount) : "...",
    },
    {
      label: "Kota Terpantau",
      value: stats ? formatNumber(stats.uniqueCitiesCount) : "...",
    },
    {
      label: "Room Aktif",
      value: stats ? formatNumber(stats.activeRoomCount) : "...",
    },
    {
      label: "Season Turnamen",
      value: stats
        ? formatNumber(stats.seasonCount)
        : tournaments
          ? formatNumber(tournaments.length)
          : "...",
    },
  ];

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        name: "Pak Login Pak",
        alternateName: "PLP",
        url: "https://pakloginpak.web.id",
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
      <Hero stats={proofStats} asset={assetMap.hero_visual} />
      <SectionShell marker="B / Community" className="landing-section-light">
        <div className="landing-community-grid">
          <motion.div variants={staggerContainer}>
            <motion.p className="landing-kicker" variants={textReveal}>
              Komunitas bapak-bapak yang tetap niat
            </motion.p>
            <motion.h2 variants={textReveal}>TEMPAT MABAR YANG SANTAI, RAPI, DAN SOLID.</motion.h2>
            <motion.p variants={textReveal}>
              Pak Login Pak adalah komunitas MLBB bapak-bapak yang mainnya santai, komunikasinya
              rapi, tapi tetap kompetitif. Mabar jalan, turnamen hidup, dan data komunitas tetap
              tertata.
            </motion.p>
          </motion.div>
          <ImageSlot
            className="landing-editorial-poster"
            icon={<Camera className="h-5 w-5" />}
            label="IMAGE SLOT: MEMBER COMMUNITY"
            asset={assetMap.community_visual}
            loading={assetsLoading}
            fallbackTitle="Community Visual"
            recommendedRatio="4:3"
          />
          <motion.div className="landing-community-cards" variants={staggerContainer}>
            {communityCards.map((card) => (
              <FeatureCard key={card.title} {...card} />
            ))}
          </motion.div>
        </div>
      </SectionShell>

      <SectionShell marker="C / Mabar & Turnamen" className="landing-section-dark">
        <motion.div className="landing-split-heading" variants={staggerContainer}>
          <div>
            <motion.p className="landing-kicker" variants={textReveal}>
              Aktivitas komunitas
            </motion.p>
            <motion.h2 variants={textReveal}>MABAR, SPARRING, DAN TURNAMEN TERTATA.</motion.h2>
          </div>
          <motion.div variants={cardReveal} {...interactiveMotion}>
            <Link to="/jadwal" className="landing-inline-link">
              Lihat Jadwal <ArrowUpRight className="h-4 w-4" />
            </Link>
          </motion.div>
        </motion.div>
        <ImageSlot
          className="landing-activity-image-slot"
          icon={<Trophy className="h-5 w-5" />}
          label="IMAGE SLOT: TURNAMEN MOMENT"
          asset={assetMap.tournament_visual ?? assetMap.mabar_moment_visual}
          loading={assetsLoading}
          fallbackTitle="Tournament Visual"
          recommendedRatio="16:10"
        />
        <motion.div className="landing-activity-list" variants={staggerContainer}>
          {activityCards.map((card, index) => (
            <ActivityCard
              key={card.title}
              index={index + 1}
              motionProps={interactiveMotion}
              {...card}
            />
          ))}
        </motion.div>
      </SectionShell>

      <SectionShell marker="D / Fitur Apps" className="landing-section-light landing-app-section">
        <motion.div className="landing-app-copy" variants={staggerContainer}>
          <motion.p className="landing-kicker" variants={textReveal}>
            PLP Apps
          </motion.p>
          <motion.h2 variants={textReveal}>SISTEM KOMUNITAS YANG TERASA RAPI.</motion.h2>
          <motion.p variants={textReveal}>
            PLP Apps bukan dashboard kosong. Ini tempat member masuk room, lihat jadwal, cek map,
            baca announcement, dan mengikuti history turnamen komunitas.
          </motion.p>
        </motion.div>
        <div className="landing-app-layout">
          <motion.div
            className="landing-phone-card"
            aria-label="Preview PLP Apps"
            role="img"
            variants={imageReveal}
          >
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
          </motion.div>
          <ImageSlot
            className="landing-app-image-slot"
            icon={<ImageIcon className="h-5 w-5" />}
            label="IMAGE SLOT: APP PREVIEW"
            asset={assetMap.app_preview_visual}
            loading={assetsLoading}
            fallbackTitle="App Preview Visual"
            recommendedRatio="4:3"
          />
          <motion.div className="landing-feature-grid" variants={staggerContainer}>
            {appFeatures.map((feature) => (
              <FeatureCard key={feature.title} {...feature} />
            ))}
          </motion.div>
        </div>
      </SectionShell>

      <SectionShell marker="E / Sebaran Member" className="landing-section-map">
        <motion.div className="landing-map-copy" variants={staggerContainer}>
          <motion.p className="landing-kicker" variants={textReveal}>
            Distribution map
          </motion.p>
          <motion.h2 variants={textReveal}>SEBARAN MEMBER, TANPA BUKA DATA PRIBADI.</motion.h2>
          <motion.p variants={textReveal}>
            Map publik menampilkan gambaran komunitas secara agregat. Cukup untuk melihat kota dan
            provinsi yang mulai ramai, tetap aman untuk member.
          </motion.p>
          <motion.div className="landing-map-actions" variants={cardReveal} {...interactiveMotion}>
            <Link to="/distribution-map" className="landing-button landing-button-dark">
              Lihat Distribution Map
              <ChevronRight className="h-4 w-4" />
            </Link>
          </motion.div>
        </motion.div>
        <motion.div
          className="landing-map-board"
          aria-label="Preview peta sebaran member PLP"
          variants={imageReveal}
        >
          <div className="landing-map-board-head">
            <span>Public snapshot</span>
            <b>{activeSnapshot ? "Live aggregate" : "Waiting dataset"}</b>
          </div>
          <div className="landing-map-visual-frame">
            {mapPreview.cities.length > 0 ? (
              <Suspense fallback={<div className="landing-map-loading">Loading map...</div>}>
                <LandingDistributionMap
                  data={mapPreview.cities}
                  mode="markers"
                  onSelectCity={() => {}}
                />
              </Suspense>
            ) : mapLoading ? (
              <div className="landing-map-loading">Loading map...</div>
            ) : (
              <div className="landing-map-empty">
                <strong>Dataset publik belum tersedia.</strong>
                <span>Begitu admin publish snapshot, preview agregat tampil di sini.</span>
              </div>
            )}
          </div>
          <div className="landing-map-stats">
            <div className="landing-map-stat">
              <strong>
                {mapPreview.totalProvinces ? formatNumber(mapPreview.totalProvinces) : "ID"}
              </strong>
              <span>Provinsi Terpantau</span>
            </div>
            <div className="landing-map-stat">
              <strong>
                {mapPreview.totalCities ? formatNumber(mapPreview.totalCities) : "Kota"}
              </strong>
              <span>Kota Terpantau</span>
            </div>
            <div className="landing-map-stat">
              <strong>
                {mapPreview.totalMembers ? formatNumber(mapPreview.totalMembers) : "PLP"}
              </strong>
              <span>Member Database</span>
            </div>
          </div>
        </motion.div>
      </SectionShell>

      <SectionShell marker="F / Community Voice" className="landing-section-light">
        <motion.div className="landing-split-heading" variants={staggerContainer}>
          <div>
            <motion.p className="landing-kicker" variants={textReveal}>
              Suara komunitas
            </motion.p>
            <motion.h2 variants={textReveal}>SERIUS SAAT MATCH, HANGAT SETELAH GAME.</motion.h2>
          </div>
        </motion.div>
        <motion.div className="landing-review-marquee-wrap" variants={imageReveal}>
          <div
            className="landing-review-marquee"
            data-reduced-motion={reduceMotion ? "true" : "false"}
          >
            <ReviewMarqueeRow
              items={marqueeRows.row1}
              direction="left"
              reduceMotion={Boolean(reduceMotion)}
              duration={Math.min(45, Math.max(28, marqueeRows.sourceCount * 4))}
            />
            <ReviewMarqueeRow
              items={marqueeRows.row2}
              direction="right"
              reduceMotion={Boolean(reduceMotion)}
              duration={Math.min(48, Math.max(30, marqueeRows.sourceCount * 4.5))}
            />
          </div>
        </motion.div>
      </SectionShell>

      <SectionShell marker="G / FAQ" className="landing-section-light landing-faq-section">
        <motion.div className="landing-split-heading" variants={staggerContainer}>
          <div>
            <motion.p className="landing-kicker" variants={textReveal}>
              FAQ
            </motion.p>
            <motion.h2 variants={textReveal}>YANG SERING DITANYA SEBELUM LOGIN.</motion.h2>
          </div>
        </motion.div>
        <motion.div className="landing-faq-list" variants={staggerContainer}>
          {faqItems.map((item) => (
            <motion.details key={item.q} className="landing-faq-row" variants={cardReveal}>
              <summary>
                {item.q}
                <ChevronRight className="h-5 w-5" aria-hidden />
              </summary>
              <p>{item.a}</p>
            </motion.details>
          ))}
        </motion.div>
      </SectionShell>

      <SectionShell marker="H / Contact / CTA" className="landing-final-section">
        <motion.div className="landing-final-grid" variants={staggerContainer}>
          <motion.div variants={staggerContainer}>
            <motion.p className="landing-kicker" variants={textReveal}>
              Pak Login Pak
            </motion.p>
            <motion.h2 variants={textReveal}>SIAP LOGIN BARENG PLP?</motion.h2>
          </motion.div>
          <motion.div className="landing-final-actions" variants={cardReveal}>
            <motion.div {...interactiveMotion}>
              <Link to="/sign-in" className="landing-button landing-button-lime">
                Masuk PLP Apps
                <ChevronRight className="h-4 w-4" />
              </Link>
            </motion.div>
            <motion.div {...interactiveMotion}>
              <Link to="/jadwal" className="landing-button landing-button-outline">
                Lihat Jadwal
              </Link>
            </motion.div>
          </motion.div>
        </motion.div>
        <Footer socialLinks={socialLinks} />
      </SectionShell>
    </main>
  );
}

function Hero({
  stats,
  asset,
}: {
  stats: Array<{ label: string; value: string }>;
  asset?: LandingImageAsset;
}) {
  const reduceMotion = useReducedMotion();
  const interactiveMotion = reduceMotion ? reducedButtonMotion : buttonMotion;
  return (
    <motion.section
      className="landing-hero landing-dotted"
      aria-labelledby="landing-title"
      initial={reduceMotion ? false : "hidden"}
      animate="show"
      variants={sectionReveal}
    >
      <img
        src={asset?.imageUrl ?? "/images/plp-hero-app.png"}
        alt=""
        className="landing-hero-bg"
        loading="eager"
        fetchPriority="high"
      />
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
      </header>

      <div className="landing-hero-grid">
        <motion.div className="landing-hero-copy" variants={staggerContainer}>
          <SectionMarker label="A / Hero" />
          <motion.p className="landing-kicker" variants={cardReveal}>
            Komunitas MLBB bapak-bapak
          </motion.p>
          <motion.h1 id="landing-title" variants={cardReveal}>
            <span>MABAR RAPI,</span>
            <span>TURNAMEN JALAN.</span>
            <span>BAPAK-BAPAK</span>
            <span>TETAP SOLID.</span>
          </motion.h1>
          <motion.p variants={cardReveal}>
            PLP menggabungkan kultur mabar yang matang dengan room, team split, turnamen,
            distribution map, history, dan announcement yang tertata.
          </motion.p>
          <motion.div className="landing-hero-actions" variants={cardReveal}>
            <motion.div {...interactiveMotion}>
              <Link to="/sign-in" className="landing-button landing-button-lime">
                Masuk PLP Apps
                <ChevronRight className="h-4 w-4" />
              </Link>
            </motion.div>
            <motion.div {...interactiveMotion}>
              <Link to="/jadwal" className="landing-button landing-button-outline">
                Lihat Jadwal
              </Link>
            </motion.div>
          </motion.div>
        </motion.div>
        <motion.aside
          className="landing-hero-panel"
          aria-label="PLP match night preview"
          variants={imageReveal}
        >
          <div className="landing-hero-panel-top">
            <img src="/plp-logo.png" alt="" />
            <span>Match night</span>
          </div>
          <strong>Room dibuka, team dibagi, bapak-bapak tinggal login.</strong>
          <div className="landing-hero-mini-grid">
            <span>
              <Users className="h-4 w-4" aria-hidden />
              Member
            </span>
            <b>Solid</b>
            <span>
              <Swords className="h-4 w-4" aria-hidden />
              Match
            </span>
            <b>Ready</b>
          </div>
        </motion.aside>
      </div>

      <motion.div
        className="landing-stat-strip"
        aria-label="Ringkasan PLP"
        variants={staggerContainer}
        initial={reduceMotion ? false : "hidden"}
        animate="show"
      >
        {stats.map((stat) => (
          <motion.div key={stat.label} variants={cardReveal}>
            <strong>{stat.value}</strong>
            <span>{stat.label}</span>
          </motion.div>
        ))}
      </motion.div>
    </motion.section>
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
  const reduceMotion = useReducedMotion();
  return (
    <motion.section
      className={`landing-section ${className}`}
      initial={reduceMotion ? false : "hidden"}
      whileInView="show"
      viewport={landingViewport}
      variants={sectionReveal}
    >
      <div className="landing-section-inner">
        <SectionMarker label={marker} />
        {children}
      </div>
    </motion.section>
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
    <motion.article className="landing-feature-card" variants={cardReveal}>
      <div>{icon}</div>
      <h3>{title}</h3>
      <p>{body}</p>
    </motion.article>
  );
}

function ImageSlot({
  icon,
  label,
  asset,
  loading = false,
  fallbackTitle,
  recommendedRatio,
  className = "",
}: {
  icon: ReactNode;
  label: string;
  asset?: LandingImageAsset;
  loading?: boolean;
  fallbackTitle: string;
  recommendedRatio: string;
  className?: string;
}) {
  const slotName = asset?.title || asset?.label || fallbackTitle;
  const images = getAssetImages(asset);
  const hasImage = images.length > 0;
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const reduceMotion = useReducedMotion();
  const canSlide = images.length > 1 && !reduceMotion;

  useEffect(() => {
    setActiveIndex(0);
  }, [asset?.slotKey, images.length]);

  useEffect(() => {
    if (!canSlide || paused) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        setActiveIndex((current) => (current + 1) % images.length);
      }
    }, 5000);
    return () => window.clearInterval(id);
  }, [canSlide, images.length, paused]);

  const activeImage = images[activeIndex] ?? images[0];

  return (
    <motion.div
      className={`landing-image-slot ${className}`}
      aria-label={label}
      variants={imageReveal}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      {hasImage ? (
        <>
          <AnimatePresence initial={false} mode="wait">
            <motion.img
              key={activeImage?.imageUrl ?? "image"}
              src={activeImage?.imageUrl ?? ""}
              alt={activeImage?.altText ?? asset?.altText ?? slotName}
              loading="lazy"
              initial={reduceMotion ? false : { opacity: 0, x: 14 }}
              animate={reduceMotion ? undefined : { opacity: 1, x: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, x: -14 }}
              transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            />
          </AnimatePresence>
          {images.length > 1 ? (
            <div className="landing-image-slider-dots" aria-label="Kontrol slider visual">
              {images.map((image, index) => (
                <button
                  key={`${image.imageUrl}-${index}`}
                  type="button"
                  aria-label={`Tampilkan image ${index + 1}`}
                  aria-pressed={index === activeIndex}
                  onClick={() => setActiveIndex(index)}
                />
              ))}
            </div>
          ) : null}
        </>
      ) : loading ? (
        <div className="landing-image-slot-loading" aria-label="Memuat visual landing" />
      ) : (
        <>
          <span className="landing-image-slot-label">IMAGE SLOT</span>
          <div>{icon}</div>
          <strong>{slotName}</strong>
          <span>Upload visual dari admin dashboard</span>
          <span>{recommendedRatio}</span>
        </>
      )}
    </motion.div>
  );
}

function ActivityCard({
  index,
  title,
  meta,
  time,
  body,
  to,
  motionProps,
}: {
  index: number;
  title: string;
  meta: string;
  time: string;
  body: string;
  to: string;
  motionProps: typeof buttonMotion | typeof reducedButtonMotion;
}) {
  return (
    <motion.article className="landing-activity-card" variants={cardReveal}>
      <span>{String(index).padStart(2, "0")}</span>
      <div>
        <p>{meta}</p>
        <h3>{title}</h3>
        <small>{time}</small>
      </div>
      <p>{body}</p>
      <motion.div className="landing-activity-link-wrap" {...motionProps}>
        <Link to={to} aria-label={`Buka ${title}`}>
          <ArrowUpRight className="h-5 w-5" />
        </Link>
      </motion.div>
    </motion.article>
  );
}

function ReviewCard({ review }: { review: PublicReview }) {
  const tag = formatPublicReviewerName(review.username, review.displayName);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const showAvatarImage = Boolean(review.avatarUrl && !avatarFailed);
  return (
    <figure className="landing-quote-card">
      <div className="landing-review-avatar" aria-hidden>
        {showAvatarImage ? (
          <img src={review.avatarUrl} alt="" loading="lazy" onError={() => setAvatarFailed(true)} />
        ) : (
          <span>{getInitials(tag)}</span>
        )}
      </div>
      <blockquote>"{review.reviewText}"</blockquote>
      <figcaption>
        <span>{tag}</span>
        {review.roleLabel !== tag ? <b>{review.roleLabel}</b> : null}
      </figcaption>
    </figure>
  );
}

function ReviewMarqueeRow({
  items,
  direction,
  reduceMotion,
  duration,
}: {
  items: PublicReview[];
  direction: "left" | "right";
  reduceMotion: boolean;
  duration: number;
}) {
  return (
    <div
      className="landing-review-track"
      data-direction={direction}
      style={
        {
          "--review-marquee-duration": `${duration}s`,
          animationPlayState: reduceMotion ? "paused" : "running",
        } as CSSProperties
      }
    >
      {items.map((item, index) => (
        <ReviewCard
          key={`${direction}-${item.displayName}-${item.reviewText}-${index}`}
          review={item}
        />
      ))}
    </div>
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

function buildAssetMap(assets: LandingImageAsset[] | undefined) {
  return (assets ?? []).reduce<Record<string, LandingImageAsset>>((acc, asset) => {
    acc[asset.slotKey] = asset;
    if (asset.legacySlotKey) acc[asset.legacySlotKey] = asset;
    return acc;
  }, {});
}

function getAssetImages(asset: LandingImageAsset | undefined): LandingAssetImage[] {
  const images = (asset?.images ?? [])
    .filter((image) => image.isActive && image.imageUrl)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .slice(0, 2);
  if (images.length > 0) return images;
  return asset?.imageUrl
    ? [
        {
          imageUrl: asset.imageUrl,
          altText: asset.altText,
          caption: asset.caption,
          sortOrder: 1,
          isActive: true,
        },
      ]
    : [];
}

function formatPublicReviewerName(publicTag: string | undefined, displayName: string) {
  const cleanTag = publicTag?.trim();
  if (!cleanTag) return displayName;
  return cleanTag.startsWith("@") ? cleanTag : `@${cleanTag}`;
}

function getAnonymousSessionId() {
  const key = "plpLandingSessionId";
  const existing = window.sessionStorage.getItem(key);
  if (existing) return existing;
  const generated =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  window.sessionStorage.setItem(key, generated);
  return generated;
}

function getInitials(displayName: string) {
  return getInitialsSafe(displayName);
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

function buildDistributionPreview(
  row: SnapshotRow | null | undefined,
  dist: Distribution | undefined,
): DistributionPreview {
  if (row) {
    try {
      const snapshot = rowToSnapshot(row);
      const cities = [...snapshot.data.cities]
        .filter(
          (city) =>
            city.city && city.count > 0 && Number.isFinite(city.lat) && Number.isFinite(city.lng),
        )
        .sort((a, b) => b.count - a.count)
        .slice(0, 40)
        .map((city) => ({
          ...city,
          city: city.city,
          province: city.province || "Indonesia",
          count: city.count,
          members: [],
        }));

      return {
        totalMembers: snapshot.totalMembers || null,
        totalCities: snapshot.totalCities || null,
        totalProvinces: snapshot.totalProvinces || null,
        cities,
      };
    } catch {
      // Bad legacy snapshot JSON should not crash the public homepage.
    }
  }

  return {
    totalMembers: dist && dist.totalMembers > 0 ? dist.totalMembers : null,
    totalCities: dist && dist.totalCities > 0 ? dist.totalCities : null,
    totalProvinces: dist && dist.totalProvinces > 0 ? dist.totalProvinces : null,
    cities: [],
  };
}

function buildLandingReviews(reviews: PublicReview[] | undefined, loading = false): PublicReview[] {
  if (loading) return [];

  const safeReviews = (reviews ?? [])
    .filter(
      (review) =>
        review.reviewText &&
        (review.username || review.displayName) &&
        review.roleLabel &&
        !detectSuspiciousUserText(review.reviewText).suspicious &&
        !detectSuspiciousUserText(review.displayName).suspicious &&
        !detectSuspiciousUserText(review.username ?? "").suspicious &&
        !detectSuspiciousUserText(review.roleLabel).suspicious,
    )
    .slice(0, 20);

  if (safeReviews.length >= 3) return safeReviews;

  return [...safeReviews, ...fallbackReviews].slice(0, 20);
}

function buildReviewMarqueeRows(reviews: PublicReview[]): {
  row1: PublicReview[];
  row2: PublicReview[];
  sourceCount: number;
} {
  const source = reviews.slice(0, 20);
  const splitAt = Math.max(1, Math.ceil(source.length / 2));
  const row1Source = source.slice(0, splitAt);
  const row2Source = source.slice(splitAt);
  const row2Balanced = row2Source.length > 0 ? row2Source : row1Source;

  return {
    row1: buildLoopItems(row1Source),
    row2: buildLoopItems(row2Balanced),
    sourceCount: source.length,
  };
}

function buildLoopItems(items: PublicReview[]): PublicReview[] {
  const base = items.length >= 2 ? items : [...items, ...items];
  return [...base, ...base];
}
