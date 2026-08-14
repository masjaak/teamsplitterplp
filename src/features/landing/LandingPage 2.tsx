import { Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { useFeaturedMerchProduct, useLandingShowcase, type LandingShowcaseProduct } from "@/lib/use-merch";
import { MerchQuickViewModal } from "@/features/merch/MerchQuickViewModal";
import {
  buildLandingAssetMap,
  getLandingAssetImages,
  getLandingAssetUrl,
  type LandingImageAsset,
} from "@/features/landing/landingAssetUtils";
import { PUBLIC_MARKETING_NAV_ITEMS } from "@/features/landing/publicNav";
import {
  UpcomingEventCarousel,
  type PublicUpcomingEventSlide,
} from "@/features/upcoming-events/UpcomingEventCarousel";
import { rowToSnapshot, type SnapshotRow } from "@/lib/distribution-snapshots";
import {
  buildAnalyticsEventId,
  claimAnalyticsEvent,
  getAnalyticsSessionId,
} from "@/lib/analytics-dedupe";
import { landingDistributionArgs } from "@/lib/phase4a-query-activation";
import { detectSuspiciousUserText, getInitialsSafe } from "@/lib/securityText";
import type { CityData } from "@/services/locationAggregator";
import type { MerchProduct } from "@/data/merch";
import {
  ArrowUpRight,
  BellRing,
  CalendarDays,
  ChevronLeft,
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
  useCallback,
  useEffect,
  useMemo,
  useRef,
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
  "B / Upcoming Event",
  "C / Merch",
  "D / Community",
  "E / Mabar & Turnamen",
  "F / Fitur Apps",
  "G / Sebaran Member",
  "H / Community Voice",
  "I / FAQ",
  "J / Contact / CTA",
] as const;

export interface PublicLandingProps {
  dist?: Distribution;
  activeSnapshot?: SnapshotRow | null;
  settings?: CommunitySettings | null;
  tournaments?: Tournament[];
  reviews?: PublicReview[];
  assets?: LandingImageAsset[];
  upcomingEventSlides?: PublicUpcomingEventSlide[];
  stats?: LandingStats;
  featuredProduct?: MerchProduct | null;
  showcaseProducts?: LandingShowcaseProduct[] | null;
  showcaseSettings?: { autoplayEnabled: boolean; autoplayIntervalMs: number };
}

export function PublicLanding() {
  return (
    <RouteErrorBoundary fallback={<PublicLandingContent />}>
      <PublicLandingWithQueries />
    </RouteErrorBoundary>
  );
}

function PublicLandingWithQueries() {
  const settings = useQuery(anyApi.community.getCommunitySettings, {}) as
    | CommunitySettings
    | null
    | undefined;
  const activeSnapshot = useQuery(anyApi.distributionSnapshots.getActive, {}) as
    | SnapshotRow
    | null
    | undefined;
  const dist = useQuery(
    anyApi.memberDirectory.getMemberDistributionFromDatabase,
    landingDistributionArgs(activeSnapshot),
  ) as Distribution | undefined;
  const tournaments = useQuery(anyApi.publicContent.publicTournamentList, {}) as
    | Tournament[]
    | undefined;
  const reviews = useQuery(anyApi.publicReviews.listApproved, {}) as PublicReview[] | undefined;
  const assets = useQuery(api.landingAssets.listPublic, {});
  const upcomingEventSlides = useQuery(api.landingAssets.listUpcomingEventPublic, {});
  const stats = useQuery(anyApi.landingStats.getLandingStats, {}) as LandingStats | undefined;
  const featuredProduct = useFeaturedMerchProduct();
  const { products: showcaseProducts, settings: showcaseSettingsRaw } = useLandingShowcase();
  const showcaseSettings = showcaseSettingsRaw
    ? { autoplayEnabled: showcaseSettingsRaw.landingAutoplayEnabled, autoplayIntervalMs: showcaseSettingsRaw.landingAutoplayIntervalMs }
    : undefined;
  const recordEvent = useMutation(anyApi.analytics.recordEvent);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sessionId = getAnalyticsSessionId(window.sessionStorage);
    const eventId = buildAnalyticsEventId({
      eventType: "landing_view",
      path: window.location.pathname,
      sessionId,
    });
    if (!claimAnalyticsEvent(window.sessionStorage, eventId)) return;
    void recordEvent({
      eventType: "landing_view",
      path: window.location.pathname,
      referrer: document.referrer || undefined,
      anonymousSessionId: sessionId,
      eventId,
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
      upcomingEventSlides={upcomingEventSlides}
      stats={stats}
      featuredProduct={featuredProduct}
      showcaseProducts={showcaseProducts ?? null}
      showcaseSettings={showcaseSettings}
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
  upcomingEventSlides,
  stats,
  featuredProduct,
  showcaseProducts,
  showcaseSettings,
}: PublicLandingProps = {}) {
  const socialLinks = buildSocialLinks(settings?.sosmedLinks ?? []);
  const mapPreview = buildDistributionPreview(activeSnapshot, dist);
  const landingReviews = buildLandingReviews(reviews, reviews === undefined);
  const assetMap = useMemo(() => buildLandingAssetMap(assets), [assets]);
  const marqueeRows = buildReviewMarqueeRows(landingReviews);
  const mapLoading = activeSnapshot === undefined && dist === undefined;
  const assetsLoading = assets === undefined;
  const upcomingEventsLoading = upcomingEventSlides === undefined;
  const safeUpcomingEventSlides = upcomingEventSlides ?? [];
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
        "@type": "WebSite",
        name: "Pak Login Pak",
        url: "https://pakloginpak.web.id",
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Home",
            item: "https://pakloginpak.web.id",
          },
        ],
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

      {upcomingEventsLoading || safeUpcomingEventSlides.length > 0 ? (
        <SectionShell
          marker="B / Upcoming Event"
          className="landing-section-dark"
          id="upcoming-event"
        >
          <div className="landing-split-heading">
            <div>
              <p className="landing-kicker">Coming Soon</p>
              <h2>EVENT SPESIAL BERIKUTNYA.</h2>
            </div>
          </div>
          <UpcomingEventCarousel slides={safeUpcomingEventSlides} loading={upcomingEventsLoading} />
        </SectionShell>
      ) : null}

      {/* Merch Teaser / Homepage Showcase */}
      <SectionShell marker="C / Merch" className="landing-section-light">
        {showcaseProducts !== null && showcaseProducts !== undefined ? (
          /* Managed Showcase */
          <LandingMerchShowcase
            products={showcaseProducts}
            autoplayEnabled={showcaseSettings?.autoplayEnabled ?? true}
            autoplayIntervalMs={showcaseSettings?.autoplayIntervalMs ?? 6000}
          />
        ) : (
          /* Static Fallback */
          <div className="landing-merch-teaser">
            <div className="landing-merch-teaser-content">
              <p className="landing-kicker">OFFICIAL COMMUNITY MERCH</p>
              <h2 className="landing-merch-title">
                {featuredProduct ? featuredProduct.name : "Merch Pak Login Pak"}
              </h2>
              <p className="landing-merch-copy">
                {featuredProduct
                  ? featuredProduct.shortDescription
                  : "Merchandise resmi untuk member yang tetap login meski sudah dipanggil anak, istri, dan bos."}
              </p>
              <div className="flex flex-wrap gap-3">
                <Link to="/merch" className="landing-button landing-button-lime">
                  {featuredProduct ? "Lihat Detail" : "Lihat Merch"}
                  <ChevronRight className="h-4 w-4" />
                </Link>
                {featuredProduct && (
                  <Link to="/merch" className="landing-button landing-button-outline">
                    Lihat Semua Koleksi
                    <ChevronRight className="h-4 w-4" />
                  </Link>
                )}
              </div>
            </div>
            <div className="landing-merch-visual" aria-label="Preview merchandise Pak Login Pak">
              {featuredProduct && featuredProduct.images[0] ? (
                <div className="landing-merch-frame">
                  <img
                    src={featuredProduct.images[0].src}
                    alt={featuredProduct.images[0].alt}
                    className="landing-merch-frame-img"
                  />
                  <span className="landing-merch-frame-label">{featuredProduct.name}</span>
                </div>
              ) : (
                <div className="landing-merch-frame landing-merch-frame--placeholder">
                  <span className="landing-merch-frame-category">Official Community Merch</span>
                  <span className="landing-merch-frame-heading">Merch Pak Login Pak</span>
                  <span className="landing-merch-frame-hint">Desain dalam pengembangan</span>
                </div>
              )}
            </div>
          </div>
        )}
      </SectionShell>

      <SectionShell marker="D / Community" className="landing-section-light">
        <div className="landing-community-grid">
          <div>
            <p className="landing-kicker">Komunitas bapak-bapak yang tetap niat</p>
            <h2>TEMPAT MABAR YANG SANTAI, RAPI, DAN SOLID.</h2>
            <p>
              Pak Login Pak adalah komunitas MLBB bapak-bapak yang mainnya santai, komunikasinya
              rapi, tapi tetap kompetitif. Mabar jalan, turnamen hidup, dan data komunitas tetap
              tertata.
            </p>
          </div>
          <ImageSlot
            className="landing-editorial-poster"
            icon={<Camera className="h-5 w-5" />}
            label="IMAGE SLOT: MEMBER COMMUNITY"
            asset={assetMap.community_visual}
            loading={assetsLoading}
            fallbackTitle="Community Visual"
            recommendedRatio="4:3"
          />
          <div className="landing-community-cards">
            {communityCards.map((card) => (
              <FeatureCard key={card.title} {...card} />
            ))}
          </div>
        </div>
      </SectionShell>

      <SectionShell marker="E / Mabar & Turnamen" className="landing-section-dark">
        <div className="landing-split-heading">
          <div>
            <p className="landing-kicker">Aktivitas komunitas</p>
            <h2>MABAR, SPARRING, DAN TURNAMEN TERTATA.</h2>
          </div>
          <Link to="/jadwal" className="landing-inline-link">
            Lihat Jadwal <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>
        <ImageSlot
          className="landing-activity-image-slot"
          icon={<Trophy className="h-5 w-5" />}
          label="IMAGE SLOT: TURNAMEN MOMENT"
          asset={assetMap.tournament_visual ?? assetMap.mabar_moment_visual}
          loading={assetsLoading}
          fallbackTitle="Tournament Visual"
          recommendedRatio="16:10"
        />
        <div className="landing-activity-list">
          {activityCards.map((card, index) => (
            <ActivityCard key={card.title} index={index + 1} {...card} />
          ))}
        </div>
      </SectionShell>

      <SectionShell marker="F / Fitur Apps" className="landing-section-light landing-app-section">
        <div className="landing-app-copy">
          <p className="landing-kicker">PLP Apps</p>
          <h2>SISTEM KOMUNITAS YANG TERASA RAPI.</h2>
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
          <ImageSlot
            className="landing-app-image-slot"
            icon={<ImageIcon className="h-5 w-5" />}
            label="IMAGE SLOT: APP PREVIEW"
            asset={assetMap.app_preview_visual}
            loading={assetsLoading}
            fallbackTitle="App Preview Visual"
            recommendedRatio="4:3"
          />
          <div className="landing-feature-grid">
            {appFeatures.map((feature) => (
              <FeatureCard key={feature.title} {...feature} />
            ))}
          </div>
        </div>
      </SectionShell>

      <SectionShell marker="G / Sebaran Member" className="landing-section-map">
        <div className="landing-map-copy">
          <p className="landing-kicker">Distribution map</p>
          <h2>SEBARAN MEMBER, TANPA BUKA DATA PRIBADI.</h2>
          <p>
            Map publik menampilkan gambaran komunitas secara agregat. Cukup untuk melihat kota dan
            provinsi yang mulai ramai, tetap aman untuk member.
          </p>
          <div className="landing-map-actions">
            <Link to="/distribution-map" className="landing-button landing-button-dark">
              Lihat Distribution Map
              <ChevronRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
        <div className="landing-map-board" aria-label="Preview peta sebaran member PLP">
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
              <span>Member Terdata</span>
            </div>
          </div>
        </div>
      </SectionShell>

      <SectionShell marker="H / Community Voice" className="landing-section-light">
        <div className="landing-split-heading">
          <div>
            <p className="landing-kicker">Suara komunitas</p>
            <h2>SERIUS SAAT MATCH, HANGAT SETELAH GAME.</h2>
          </div>
        </div>
        <div className="landing-review-marquee">
          <ReviewMarqueeRow
            items={marqueeRows.row1}
            direction="left"
            duration={Math.min(45, Math.max(28, marqueeRows.sourceCount * 4))}
          />
          <ReviewMarqueeRow
            items={marqueeRows.row2}
            direction="right"
            duration={Math.min(48, Math.max(30, marqueeRows.sourceCount * 4.5))}
          />
        </div>
      </SectionShell>

      <SectionShell marker="I / FAQ" className="landing-section-light landing-faq-section">
        <div className="landing-split-heading">
          <div>
            <p className="landing-kicker">FAQ</p>
            <h2>YANG SERING DITANYA SEBELUM LOGIN.</h2>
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

      <SectionShell marker="J / Contact / CTA" className="landing-final-section">
        <div className="landing-final-grid">
          <div>
            <p className="landing-kicker">Pak Login Pak</p>
            <h2>SIAP LOGIN BARENG PLP?</h2>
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

function Hero({
  stats,
  asset,
}: {
  stats: Array<{ label: string; value: string }>;
  asset?: LandingImageAsset;
}) {
  return (
    <section className="landing-hero landing-dotted" aria-labelledby="landing-title">
      <img
        src={getLandingAssetUrl(asset) ?? "/images/plp-hero-app.png"}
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
          {PUBLIC_MARKETING_NAV_ITEMS.map((item) => (
            <Link key={item.label} to={item.to}>
              {item.label}
            </Link>
          ))}
        </nav>
      </header>

      <div className="landing-hero-grid">
        <div className="landing-hero-copy">
          <SectionMarker label="A / Hero" />
          <p className="landing-kicker">Komunitas MLBB bapak-bapak</p>
          <h1 id="landing-title">
            <span>MABAR RAPI,</span>
            <span>TURNAMEN JALAN.</span>
            <span>BAPAK-BAPAK</span>
            <span>TETAP SOLID.</span>
          </h1>
          <p>
            PLP menggabungkan kultur mabar yang matang dengan room, team split, turnamen,
            distribution map, history, dan announcement yang tertata.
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
        <aside className="landing-hero-panel" aria-label="PLP match night preview">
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
        </aside>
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
  id,
}: {
  marker: string;
  className: string;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section className={`landing-section ${className}`} id={id}>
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
  const images = getLandingAssetImages(asset);
  const hasImage = images.length > 0;
  const activeImage = images[0];

  return (
    <div className={`landing-image-slot ${className}`} aria-label={label}>
      {hasImage ? (
        <img
          src={activeImage?.imageUrl ?? ""}
          alt={activeImage?.altText ?? asset?.altText ?? slotName}
          loading="lazy"
        />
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
    </div>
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
      <div className="landing-activity-link-wrap">
        <Link to={to} aria-label={`Buka ${title}`}>
          <ArrowUpRight className="h-5 w-5" />
        </Link>
      </div>
    </article>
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
  duration,
}: {
  items: PublicReview[];
  direction: "left" | "right";
  duration: number;
}) {
  return (
    <div
      className="landing-review-track"
      data-direction={direction}
      style={
        {
          "--review-marquee-duration": `${duration}s`,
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

function formatPublicReviewerName(publicTag: string | undefined, displayName: string) {
  const cleanTag = publicTag?.trim();
  if (!cleanTag) return displayName;
  return cleanTag.startsWith("@") ? cleanTag : `@${cleanTag}`;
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

// ---------------------------------------------------------------------------
// Landing Merch Showcase
// ---------------------------------------------------------------------------

function LandingMerchShowcase({
  products,
  autoplayEnabled,
  autoplayIntervalMs,
}: {
  products: LandingShowcaseProduct[];
  autoplayEnabled: boolean;
  autoplayIntervalMs: number;
}) {
  const [currentSlide, setCurrentSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState<LandingShowcaseProduct | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sliderRef = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useRef(false);

  useEffect(() => {
    prefersReducedMotion.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  const slideCount = products.length;
  const hasMultiple = slideCount > 1;
  const shouldAutoplay = autoplayEnabled && hasMultiple && !prefersReducedMotion.current;

  const goTo = useCallback((index: number) => {
    setCurrentSlide(Math.max(0, Math.min(index, slideCount - 1)));
  }, [slideCount]);

  const goNext = useCallback(() => {
    goTo(currentSlide + 1 >= slideCount ? 0 : currentSlide + 1);
  }, [currentSlide, slideCount, goTo]);

  const goPrev = useCallback(() => {
    goTo(currentSlide - 1 < 0 ? slideCount - 1 : currentSlide - 1);
  }, [currentSlide, slideCount, goTo]);

  // Autoplay
  useEffect(() => {
    if (!shouldAutoplay || isPaused) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    timerRef.current = setInterval(goNext, autoplayIntervalMs);
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [shouldAutoplay, isPaused, autoplayIntervalMs, goNext]);

  // Reset autoplay timer on manual navigation
  const handleManualNext = useCallback(() => {
    goNext();
    if (timerRef.current) {
      clearInterval(timerRef.current);
      if (shouldAutoplay && !isPaused) {
        timerRef.current = setInterval(goNext, autoplayIntervalMs);
      }
    }
  }, [goNext, shouldAutoplay, isPaused, autoplayIntervalMs]);

  const handleManualPrev = useCallback(() => {
    goPrev();
    if (timerRef.current) {
      clearInterval(timerRef.current);
      if (shouldAutoplay && !isPaused) {
        timerRef.current = setInterval(goNext, autoplayIntervalMs);
      }
    }
  }, [goPrev, shouldAutoplay, isPaused, autoplayIntervalMs, goNext]);

  const handleIndicatorClick = useCallback((index: number) => {
    goTo(index);
    if (timerRef.current) {
      clearInterval(timerRef.current);
      if (shouldAutoplay && !isPaused) {
        timerRef.current = setInterval(goNext, autoplayIntervalMs);
      }
    }
  }, [goTo, shouldAutoplay, isPaused, autoplayIntervalMs, goNext]);

  // Keyboard navigation
  useEffect(() => {
    const el = sliderRef.current;
    if (!el) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        handleManualPrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleManualNext();
      }
    };

    el.addEventListener("keydown", handleKeyDown);
    return () => el.removeEventListener("keydown", handleKeyDown);
  }, [handleManualNext, handleManualPrev]);

  const product = products[currentSlide];

  return (
    <div
      ref={sliderRef}
      className="landing-merch-showcase"
      role="region"
      aria-label="Merchandise Pak Login Pak"
      aria-roledescription="carousel"
      tabIndex={0}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
    >
      <div className="landing-merch-teaser">
        <div className="landing-merch-teaser-content">
          <p className="landing-kicker">{product.categoryLabel}</p>
          <h2 className="landing-merch-title">
            {product.name}
          </h2>
          <p className="landing-merch-copy">
            {product.shortDescription}
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setQuickViewProduct(product)}
              className="landing-button landing-button-lime"
            >
              Lihat Detail
              <ChevronRight className="h-4 w-4" />
            </button>
            <Link to="/merch" className="landing-button landing-button-outline">
              Lihat Semua Koleksi
              <ChevronRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
        <div className="landing-merch-visual" aria-hidden="true">
          <button
            type="button"
            onClick={() => setQuickViewProduct(product)}
            className="landing-merch-frame-link"
            tabIndex={-1}
          >
            {product.coverUrl ? (
              <div className="landing-merch-frame">
                <img
                  src={product.coverUrl}
                  alt={product.coverAlt}
                  className="landing-merch-frame-img"
                />
                <span className="landing-merch-frame-label">
                  <span className="landing-merch-frame-category">{product.categoryLabel}</span>
                  <span className="landing-merch-frame-name">{product.name}</span>
                  {product.priceLabel && (
                    <span className="landing-merch-frame-price">{product.priceLabel}</span>
                  )}
                </span>
              </div>
            ) : (
              <div className="landing-merch-frame landing-merch-frame--placeholder">
                <span className="landing-merch-frame-category">{product.categoryLabel}</span>
                <span className="landing-merch-frame-heading">{product.name}</span>
                <span className="landing-merch-frame-hint">Desain dalam pengembangan</span>
              </div>
            )}
          </button>
        </div>
      </div>

      <MerchQuickViewModal
        product={quickViewProduct as MerchProduct | null}
        open={quickViewProduct !== null}
        onOpenChange={(open) => { if (!open) setQuickViewProduct(null); }}
      />

      {/* Controls */}
      {hasMultiple && (
        <div className="landing-merch-showcase-controls">
          <button
            type="button"
            onClick={handleManualPrev}
            className="landing-merch-arrow"
            aria-label="Produk sebelumnya"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </button>

          <div className="landing-merch-indicators" role="tablist" aria-label="Indikator slide">
            {products.map((p, i) => (
              <button
                key={p.slug}
                type="button"
                onClick={() => handleIndicatorClick(i)}
                className={`landing-merch-indicator ${i === currentSlide ? "active" : ""}`}
                role="tab"
                aria-selected={i === currentSlide}
                aria-label={`Produk ${i + 1} dari ${slideCount}: ${p.name}`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={handleManualNext}
            className="landing-merch-arrow"
            aria-label="Produk berikutnya"
          >
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
