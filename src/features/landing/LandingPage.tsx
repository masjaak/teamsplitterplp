import { Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import {
  useFeaturedMerchProduct,
  useLandingShowcase,
  type LandingShowcaseProduct,
} from "@/lib/use-merch";
import { MerchQuickViewModal } from "@/features/merch/MerchQuickViewModal";
import {
  buildLandingAssetMap,
  getLandingAssetImages,
  getLandingAssetUrl,
  type LandingImageAsset,
} from "@/features/landing/landingAssetUtils";
import { buildPublicSocialLinks, PublicFooter, PublicNav } from "@/features/landing/PublicChrome";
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
import { getInitialsSafe } from "@/lib/securityText";
import { buildHeroTeamPool } from "@/features/landing/heroTeamAssets";
import {
  transitionPublicReveal,
  type PublicRevealEvent,
  type PublicRevealState,
} from "@/features/landing/landingMotion";
import {
  buildLandingReviews,
  transitionReviewMotion,
  type PublicReview,
  type ReviewMotionEvent,
  type ReviewMotionState,
} from "@/features/landing/landingReviewUtils";
import type { CityData } from "@/services/locationAggregator";
import type { MerchProduct } from "@/data/merch";
import {
  ArrowUpRight,
  CalendarDays,
  Camera,
  ChevronLeft,
  ChevronRight,
  History,
  Image as ImageIcon,
  LogIn,
  Map as MapIcon,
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
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

const LandingDistributionMap = lazy(() =>
  import("@/components/distribution-map/DistributionMap").then((module) => ({
    default: module.DistributionMap,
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

type PublicStat = { label: string; value: string };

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

const heroTeams = buildHeroTeamPool();
const heroTeamLoop = [heroTeams, heroTeams];
const usePublicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

function usePublicReveal() {
  const rootRef = useRef<HTMLElement>(null);

  usePublicLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const targets = Array.from(root.querySelectorAll<HTMLElement>('[data-plp-reveal="waiting"]'));
    if (targets.length === 0) return;

    root.dataset.motionReady = "true";
    const reveal = (target: HTMLElement, event: PublicRevealEvent) => {
      const state = (target.dataset.plpRevealState as PublicRevealState | undefined) ?? "waiting";
      target.dataset.plpReveal = transitionPublicReveal(state, event);
    };

    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !("IntersectionObserver" in window)
    ) {
      targets.forEach((target) => reveal(target, "reduced"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const target = entry.target as HTMLElement;
          reveal(target, "intersect");
          observer.unobserve(target);
        });
      },
      { rootMargin: "120px 0px -8%", threshold: 0.08 },
    );

    targets.forEach((target) => {
      target.dataset.plpRevealState = "waiting";
      observer.observe(target);
    });

    return () => observer.disconnect();
  }, []);

  return rootRef;
}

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
    ? {
        autoplayEnabled: showcaseSettingsRaw.landingAutoplayEnabled,
        autoplayIntervalMs: showcaseSettingsRaw.landingAutoplayIntervalMs,
      }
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
  const motionRootRef = usePublicReveal();
  const socialLinks = buildPublicSocialLinks(settings?.sosmedLinks ?? []);
  const assetMap = useMemo(() => buildLandingAssetMap(assets), [assets]);
  const mapPreview = buildDistributionPreview(activeSnapshot, dist);
  const landingReviews = buildLandingReviews(reviews, reviews === undefined);
  const mapLoading =
    activeSnapshot === undefined || (activeSnapshot === null && dist === undefined);
  const safeUpcomingEventSlides = upcomingEventSlides ?? [];
  const assetsLoading = assets === undefined;
  const statsItems: PublicStat[] = [
    { label: "Member App", value: metric(stats?.signedInMembersCount) },
    { label: "Kota terpantau", value: metric(stats?.uniqueCitiesCount) },
    { label: "Room aktif", value: metric(stats?.activeRoomCount) },
    { label: "Season turnamen", value: metric(stats?.seasonCount ?? tournaments?.length) },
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
      { "@type": "WebSite", name: "Pak Login Pak", url: "https://pakloginpak.web.id" },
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
    <main ref={motionRootRef} className="plp-public plp-home" data-landing-v3-structure="true">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <div className="plp-opening-frame">
        <PublicNav />
        <Hero asset={assetMap.hero_visual} stats={statsItems} />
      </div>
      <TeamLogoStrip />

      <section
        className="plp-public-section plp-community-section"
        id="community"
        data-plp-reveal="waiting"
      >
        <div className="plp-public-container">
          <SectionIntro
            eyebrow="Komunitas"
            title="Tempat mabar yang santai, rapi, dan solid."
            copy="Pak Login Pak adalah komunitas MLBB bapak-bapak yang mainnya santai, komunikasinya rapi, tapi tetap kompetitif."
          />
          <div className="plp-community-collage">
            <ImagePanel
              className="plp-community-photo"
              asset={assetMap.community_visual}
              loading={assetsLoading}
              fallbackSrc="/backgroundtimsplitterlandscape.webp"
              fallbackAlt="Member Pak Login Pak bermain Mobile Legends bersama"
              label="Visual komunitas Pak Login Pak"
              icon={<Camera className="h-5 w-5" aria-hidden />}
            />
            <article className="plp-community-statement">
              <span className="plp-object-label">
                Buat yang baru punya waktu setelah semua urusan selesai
              </span>
              <p>
                Satu tempat untuk cari room, kenal team, dan tetap punya cerita setelah match
                selesai.
              </p>
              <Link to="/about" className="plp-public-text-link">
                Kenal lebih dekat <ArrowUpRight className="h-4 w-4" aria-hidden />
              </Link>
            </article>
            <article className="plp-community-metric">
              <span className="plp-object-label">Jejak komunitas</span>
              <strong>{metric(stats?.signedInMembersCount)}</strong>
              <p>member yang sudah masuk PLP Apps</p>
              <span className="plp-community-metric-line" aria-hidden />
              <span>{metric(stats?.uniqueCitiesCount)} kota terpantau</span>
            </article>
            <blockquote className="plp-community-quote">
              <span className="plp-object-label">Cara main kami</span>
              <p>“Serius saat match, hangat setelah game.”</p>
              <cite>— Pak Login Pak</cite>
            </blockquote>
          </div>
        </div>
      </section>

      <section
        className="plp-public-section plp-services-section"
        id="mabar"
        data-plp-reveal="waiting"
      >
        <div className="plp-public-container">
          <div className="plp-services-heading">
            <div>
              <p className="plp-public-eyebrow">Setelah login</p>
              <h2>Mabar, sparring, dan turnamen tertata.</h2>
            </div>
            <p>
              Fitur yang dipakai komunitas setiap minggu, dengan bentuk yang mengikuti kebutuhannya.
            </p>
          </div>
          <div className="plp-services-stage">
            <Link to="/jadwal" className="plp-service-room">
              <div className="plp-service-room-top">
                <span className="plp-object-label">Mabar / Room</span>
                <RadioTower className="h-5 w-5" aria-hidden />
              </div>
              <div className="plp-room-ui" aria-hidden>
                <span className="plp-room-ui-bar" />
                <span className="plp-room-ui-row">
                  <i />
                  Bapak-bapak malam ini
                </span>
                <span className="plp-room-ui-row">
                  <i />
                  Slot masih terbuka
                </span>
                <span className="plp-room-ui-row">
                  <i />
                  Team dibagi lebih rapi
                </span>
              </div>
              <div className="plp-service-room-bottom">
                <strong>Room yang jelas, tinggal pilih waktu.</strong>
                <ArrowUpRight className="h-5 w-5" aria-hidden />
              </div>
            </Link>
            <Link to="/turnamen" className="plp-service-tournament">
              <ImagePanel
                asset={assetMap.tournament_visual}
                loading={assetsLoading}
                fallbackSrc="/og-pakloginpakseason2.jpg"
                fallbackAlt="Poster turnamen komunitas Pak Login Pak"
                label="Visual turnamen Pak Login Pak"
                icon={<Trophy className="h-5 w-5" aria-hidden />}
              />
              <div className="plp-service-caption">
                <span className="plp-object-label">Turnamen internal</span>
                <strong>{tournaments?.[0]?.title || "Jejak season komunitas"}</strong>
                <span>
                  {tournaments ? `${tournaments.length} season tercatat` : "Data season memuat"}
                </span>
              </div>
            </Link>
            <Link to="/sign-in" className="plp-service-community">
              <div className="plp-service-community-media" aria-hidden="true">
                <ImagePanel
                  asset={assetMap.community_visual}
                  loading={assetsLoading}
                  fallbackSrc="/backgroundtimsplitterlandscape.webp"
                  fallbackAlt="Member Pak Login Pak bermain bersama"
                  label="Visual komunitas Pak Login Pak"
                  icon={<Users className="h-5 w-5" aria-hidden />}
                />
              </div>
              <div className="plp-service-community-overlay" aria-hidden="true" />
              <div className="plp-service-community-content">
                <img className="plp-service-community-logo" src="/plp-logo.png" alt="" />
                <p className="plp-public-eyebrow">Komunitas</p>
                <h3>Anti toxic, tetap punya ruang buat berkembang.</h3>
                <span className="plp-service-community-link">
                  Masuk ke aplikasi <ArrowUpRight className="h-4 w-4" aria-hidden />
                </span>
              </div>
            </Link>
          </div>
        </div>
      </section>

      <section className="plp-public-section plp-map-section" id="map" data-plp-reveal="waiting">
        <div className="plp-public-container plp-map-stage">
          <div className="plp-map-copy">
            <p className="plp-public-eyebrow">Map publik</p>
            <h2>Sebaran member, tanpa buka data pribadi.</h2>
            <p>
              Gambaran agregat untuk melihat kota dan provinsi yang mulai ramai. Data lokasi pribadi
              tetap berada di alur member.
            </p>
            <div className="plp-map-stats-list" aria-label="Ringkasan sebaran member">
              <MapStat label="Provinsi Terpantau" value={metric(mapPreview.totalProvinces)} />
              <MapStat label="Kota Terpantau" value={metric(mapPreview.totalCities)} />
              <MapStat label="Member Terdata" value={metric(mapPreview.totalMembers)} />
            </div>
            <Link to="/distribution-map" className="plp-public-button">
              Buka map lengkap <ArrowUpRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
          <div className="plp-map-product" aria-label="Preview peta sebaran member PLP">
            <div className="plp-map-product-top">
              <span>Public snapshot</span>
              <span>{activeSnapshot ? "Live aggregate" : "Menunggu dataset"}</span>
            </div>
            <div className="plp-map-render">
              {mapPreview.cities.length > 0 ? (
                <Suspense fallback={<div className="plp-map-state">Memuat map...</div>}>
                  <LandingDistributionMap
                    data={mapPreview.cities}
                    mode="markers"
                    onSelectCity={() => {}}
                  />
                </Suspense>
              ) : mapLoading ? (
                <div className="plp-map-state">Memuat data sebaran...</div>
              ) : (
                <div className="plp-map-state">
                  <strong>Dataset publik belum tersedia.</strong>
                  <span>Begitu admin publish snapshot, preview agregat tampil di sini.</span>
                </div>
              )}
            </div>
            <div className="plp-map-product-note">
              <MapIcon className="h-4 w-4" aria-hidden />
              <span>Snapshot agregat PLP, diperbarui dari data komunitas.</span>
            </div>
          </div>
        </div>
      </section>

      <section className="plp-public-section plp-apps-section" id="apps" data-plp-reveal="waiting">
        <div className="plp-public-container">
          <div className="plp-apps-heading">
            <p className="plp-public-eyebrow">PLP Apps</p>
            <h2>Sistem komunitas yang terasa rapi.</h2>
            <p>Empat pintu yang menyambungkan waktu main, orangnya, dan jejak season.</p>
          </div>
          <div className="plp-apps-matrix">
            <AppCell
              to="/jadwal"
              eyebrow="ROOM"
              title="Mabar yang punya jadwal."
              body="Lihat room, slot, dan ritme main sebelum masuk."
              icon={<CalendarDays className="h-5 w-5" aria-hidden />}
            >
              <div className="plp-app-mini-room" aria-hidden>
                <div className="plp-app-mini-room-head">
                  <span>Room aktif</span>
                  <strong>{metric(stats?.activeRoomCount)}</strong>
                </div>
                <span className="plp-app-mini-room-status">
                  <i />
                  {stats?.activeRoomLabel || "Jadwal komunitas"}
                </span>
                <span className="plp-app-mini-room-row">
                  <i />
                  Slot dan team split tersusun
                </span>
                <span className="plp-app-mini-room-row">
                  <i />
                  Pilih waktu, lalu masuk room
                </span>
              </div>
            </AppCell>
            <AppCell
              to="/distribution-map"
              eyebrow="MEMBER"
              title="Orangnya tersebar, komunitasnya dekat."
              body="Map agregat menunjukkan kota-kota tempat PLP tumbuh."
              icon={<Users className="h-5 w-5" aria-hidden />}
            >
              <div className="plp-app-mini-member" aria-hidden>
                <div className="plp-app-mini-member-head">
                  <span>Kota terpantau</span>
                  <strong>{metric(mapPreview.totalCities)}</strong>
                </div>
                <div className="plp-app-mini-city-list">
                  {mapPreview.cities.slice(0, 3).map((city) => (
                    <span key={`${city.province}-${city.city}`}>
                      <b>{city.city}</b>
                      <i>
                        <em
                          style={{
                            width: `${Math.max(
                              12,
                              Math.round((city.count / (mapPreview.cities[0]?.count || 1)) * 100),
                            )}%`,
                          }}
                        />
                      </i>
                      <small>{city.count}</small>
                    </span>
                  ))}
                  {mapPreview.cities.length === 0 ? (
                    <small>Data agregat kota mengikuti snapshot publik.</small>
                  ) : null}
                </div>
              </div>
            </AppCell>
            <AppCell
              to="/turnamen"
              eyebrow="TOURNAMENT"
              title="Season yang punya jejak."
              body="Bracket, champion, dan cerita kompetitif tetap tersimpan."
              icon={<Trophy className="h-5 w-5" aria-hidden />}
            >
              <div className="plp-app-mini-tournament" aria-hidden>
                <img
                  className="plp-app-mini-tournament-image"
                  src={
                    getLandingAssetImages(assetMap.tournament_visual)[0]?.imageUrl ??
                    "/og-pakloginpakseason2.jpg"
                  }
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
                <span>Season terbaru</span>
                <strong>{tournaments?.[0]?.title || "Belum ada season dipublish"}</strong>
                <div>
                  <span>Status</span>
                  <b>{tournaments?.[0]?.status || "Menunggu data"}</b>
                </div>
                <small>
                  {tournaments?.[0]?.champion
                    ? `Champion: ${tournaments[0].champion}`
                    : "Bracket dan champion tersimpan di PLP Apps."}
                </small>
              </div>
            </AppCell>
            <AppCell
              to="/history"
              eyebrow="HISTORY + PROFILE"
              title="Profil dan history tetap nyambung."
              body="Satu tempat untuk melihat perjalanan member dan komunitas."
              icon={<History className="h-5 w-5" aria-hidden />}
            >
              <div className="plp-app-mini-profile" aria-hidden>
                <div className="plp-app-profile-head">
                  <img className="plp-app-avatar" src="/plp-logo.png" alt="" />
                  <span>
                    <b>Member profile</b>
                    <small>MLBB ID &amp; role tetap aman</small>
                  </span>
                  <strong>
                    {metric(stats?.seasonCount)}
                    <small>season</small>
                  </strong>
                </div>
                <div className="plp-app-mini-history">
                  {tournaments && tournaments.length > 0 ? (
                    tournaments.slice(0, 2).map((tournament) => (
                      <span key={tournament.id}>
                        <b>{tournament.title}</b>
                        <small>{tournament.status}</small>
                      </span>
                    ))
                  ) : (
                    <span>
                      <b>History publik</b>
                      <small>Belum ada season dipublish</small>
                    </span>
                  )}
                </div>
              </div>
            </AppCell>
          </div>
        </div>
      </section>

      <EventSection
        safeUpcomingEventSlides={safeUpcomingEventSlides}
        loading={upcomingEventSlides === undefined}
      />

      <section
        className="plp-public-section plp-merch-section"
        id="merch"
        data-plp-reveal="waiting"
      >
        <div className="plp-public-container plp-merch-stage">
          <div className="plp-merch-heading">
            <div>
              <p className="plp-public-eyebrow">Official community merch</p>
              <h2>Identitas yang ikut masuk room.</h2>
            </div>
            <Link to="/merch" className="plp-public-text-link">
              Lihat koleksi <ArrowUpRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
          {showcaseProducts && showcaseProducts.length > 0 ? (
            <LandingMerchShowcase
              products={showcaseProducts}
              autoplayEnabled={showcaseSettings?.autoplayEnabled ?? true}
              autoplayIntervalMs={showcaseSettings?.autoplayIntervalMs ?? 6000}
            />
          ) : featuredProduct ? (
            <FeaturedMerchProduct product={featuredProduct} />
          ) : (
            <div className="plp-merch-empty">
              <ImageIcon className="h-6 w-6" aria-hidden />
              <strong>Merch resmi PLP segera hadir di sini.</strong>
              <span>Produk ditampilkan setelah tersedia dari sumber resmi komunitas.</span>
            </div>
          )}
        </div>
      </section>

      <section
        className="plp-public-section plp-reviews-section"
        id="reviews"
        data-plp-reveal="waiting"
      >
        <div className="plp-public-container plp-reviews-stage">
          <div className="plp-reviews-heading">
            <p className="plp-public-eyebrow">Suara komunitas</p>
            <h2>Serius saat match, hangat setelah game.</h2>
            <p>Review yang sudah disetujui tampil apa adanya, tanpa mengarang suara member.</p>
          </div>
          <ReviewRail reviews={landingReviews} loading={reviews === undefined} />
        </div>
      </section>

      <section className="plp-public-section plp-faq-section" id="faq" data-plp-reveal="waiting">
        <div className="plp-public-container plp-public-faq">
          <div>
            <p className="plp-public-eyebrow">FAQ</p>
            <h2>Yang sering ditanya sebelum login.</h2>
          </div>
          <div className="plp-faq-list">
            {faqItems.map((item) => (
              <details key={item.q} className="plp-faq-row">
                <summary>
                  <span>{item.q}</span>
                  <ChevronRight className="h-5 w-5" aria-hidden />
                </summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <FinalCta asset={assetMap.hero_visual} loading={assetsLoading} />
      <PublicFooter socialLinks={socialLinks} />
    </main>
  );
}

function Hero({ asset, stats }: { asset?: LandingImageAsset; stats: PublicStat[] }) {
  return (
    <section className="plp-hero" aria-labelledby="landing-title" data-plp-reveal="waiting">
      <div className="plp-hero-environment">
        <img
          className="plp-hero-background"
          src={getLandingAssetUrl(asset) ?? "/images/plp-hero-app.png"}
          alt=""
          loading="eager"
          fetchPriority="high"
        />
        <div className="plp-hero-copy">
          <p className="plp-public-eyebrow">Komunitas MLBB bapak-bapak</p>
          <h1 id="landing-title">
            <span className="plp-hero-line">Mabar rapi, turnamen jalan.</span>
            <span className="plp-hero-line">
              <em>Bapak-bapak</em> tetap solid.
            </span>
          </h1>
          <p>
            Ruang mabar yang tertata untuk bapak-bapak yang baru punya waktu setelah semua urusan
            selesai.
          </p>
          <div className="plp-hero-actions">
            <Link to="/jadwal" className="plp-public-button plp-hero-action-button">
              Lihat jadwal <ArrowUpRight className="h-4 w-4" aria-hidden />
            </Link>
            <Link to="/sign-up" className="plp-public-button plp-hero-action-button">
              Gabung komunitas <ArrowUpRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </div>
        <div className="plp-hero-bottom">
          {stats.map((stat) => (
            <div key={stat.label}>
              <strong>{stat.value}</strong>
              <span>{stat.label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function TeamLogoStrip() {
  return (
    <section
      className="plp-team-strip"
      aria-label="Logo tim komunitas PLP"
      data-plp-reveal="waiting"
    >
      <div className="plp-hero-team-field">
        <div className="plp-hero-team-viewport">
          <div
            className="plp-hero-team-loop"
            data-team-pool-size={heroTeams.length}
            data-team-rendered-count={heroTeams.length}
            role="list"
            aria-label="Tim komunitas PLP"
          >
            {heroTeamLoop.map((teamPool, groupIndex) => {
              const isDuplicate = groupIndex > 0;
              return (
                <div
                  key={isDuplicate ? "duplicate" : "canonical"}
                  className="plp-hero-team-group"
                  data-team-group={isDuplicate ? "duplicate" : "canonical"}
                  aria-hidden={isDuplicate ? "true" : undefined}
                >
                  {teamPool.map((team, index) => (
                    <span
                      key={`${team.name}-${groupIndex}`}
                      className="plp-hero-team-object"
                      role="listitem"
                      data-team-index={index}
                      data-team-canonical={isDuplicate ? "false" : "true"}
                    >
                      <img
                        src={team.image}
                        alt={isDuplicate ? "" : `Logo tim ${team.name}`}
                        loading="eager"
                        decoding="async"
                      />
                    </span>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

function FinalCta({ asset, loading }: { asset?: LandingImageAsset; loading: boolean }) {
  const image = getLandingAssetImages(asset)[0];
  return (
    <section
      className="plp-public-section plp-cta-section"
      aria-labelledby="final-cta-title"
      data-plp-reveal="waiting"
    >
      <div className="plp-public-container">
        <div className="plp-public-cta">
          <img
            className="plp-cta-background"
            src={image?.imageUrl ?? "/backgroundtimsplitterlandscape.webp"}
            alt=""
            loading={loading ? "lazy" : "eager"}
          />
          <div className="plp-cta-overlay" aria-hidden="true" />
          <div className="plp-cta-content">
            <img className="plp-cta-mark" src="/plp-logo.png" alt="" />
            <p className="plp-public-eyebrow">Pak Login Pak</p>
            <h2 id="final-cta-title">Siap login bareng PLP?</h2>
            <p>Masuk saat punya waktu. Keluar dari game dengan cerita baru.</p>
            <div className="plp-cta-actions">
              <Link to="/sign-in" className="plp-public-button">
                Masuk PLP Apps <ArrowUpRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function SectionIntro({ eyebrow, title, copy }: { eyebrow: string; title: string; copy: string }) {
  return (
    <div className="plp-section-intro">
      <p className="plp-public-eyebrow">{eyebrow}</p>
      <h2>{title}</h2>
      <p>{copy}</p>
    </div>
  );
}

function ImagePanel({
  asset,
  fallbackSrc,
  fallbackAlt,
  label,
  icon,
  loading = false,
  className = "",
}: {
  asset?: LandingImageAsset;
  fallbackSrc: string;
  fallbackAlt: string;
  label: string;
  icon: ReactNode;
  loading?: boolean;
  className?: string;
}) {
  const image = getLandingAssetImages(asset)[0];
  const src = image?.imageUrl ?? fallbackSrc;
  return (
    <figure
      className={`plp-image-panel ${className}`}
      aria-label={label}
      data-assets-loading={loading}
    >
      {src ? (
        <img src={src} alt={image?.altText ?? asset?.altText ?? fallbackAlt} loading="eager" />
      ) : (
        <div className="plp-image-loading" aria-label="Memuat visual landing" />
      )}
      {!src ? (
        <figcaption>
          {icon}
          <span>Visual komunitas</span>
        </figcaption>
      ) : null}
      {image?.caption ? <figcaption>{image.caption}</figcaption> : null}
    </figure>
  );
}

function MapStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="plp-map-stat">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

function AppCell({
  to,
  eyebrow,
  title,
  body,
  icon,
  children,
}: {
  to: "/jadwal" | "/distribution-map" | "/turnamen" | "/history";
  eyebrow: string;
  title: string;
  body: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <Link to={to} className="plp-app-cell">
      <div className="plp-app-cell-top">
        <span className="plp-object-label">{eyebrow}</span>
        {icon}
      </div>
      <div className="plp-app-cell-preview">{children}</div>
      <div className="plp-app-cell-copy">
        <h3>{title}</h3>
        <p>{body}</p>
        <span className="plp-app-cell-link">
          Buka fitur <ArrowUpRight className="h-4 w-4" aria-hidden />
        </span>
      </div>
    </Link>
  );
}

function EventSection({
  safeUpcomingEventSlides,
  loading,
}: {
  safeUpcomingEventSlides: PublicUpcomingEventSlide[];
  loading: boolean;
}) {
  const event = safeUpcomingEventSlides[0];
  return (
    <section className="plp-public-section plp-event-section" id="upcoming-event">
      <div className="plp-public-container plp-event-stage">
        <div className="plp-event-copy">
          <p className="plp-public-eyebrow">Next event / coming soon</p>
          <h2>Agenda komunitas yang sudah punya tempat.</h2>
          <p>Banner, status, dan detail event di bawah ini mengikuti data yang dipasang admin.</p>
          {event ? (
            <div className="plp-event-meta">
              <span>{event.label}</span>
              <span>{safeUpcomingEventSlides.length} agenda publik</span>
            </div>
          ) : (
            <div className="plp-event-empty-note">
              {loading ? "Memuat agenda..." : "Coming Soon — admin belum publish event berikutnya."}
            </div>
          )}
          <Link to="/upcoming-event" className="plp-public-text-link">
            Buka halaman event <ArrowUpRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
        <div className="plp-event-media">
          {event ? (
            <UpcomingEventCarousel slides={safeUpcomingEventSlides} loading={loading} />
          ) : (
            <div className="plp-event-coming-soon">
              <CalendarDays className="h-6 w-6" aria-hidden />
              <strong>{loading ? "Memuat event PLP" : "Coming Soon"}</strong>
              <span>Agenda berikutnya tampil setelah dipublikasikan admin.</span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function FeaturedMerchProduct({ product }: { product: MerchProduct }) {
  const image = product.images[0];
  return (
    <div className="plp-featured-merch">
      <div className="plp-featured-merch-copy">
        <p className="plp-public-eyebrow">{product.category}</p>
        <h3>{product.name}</h3>
        <p>{product.shortDescription}</p>
        <Link to="/merch" className="plp-public-button">
          Lihat detail <ArrowUpRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
      <div className="plp-featured-merch-image">
        {image ? <img src={image.src} alt={image.alt} /> : <span>PLP merch</span>}
      </div>
    </div>
  );
}

function ReviewRail({ reviews, loading }: { reviews: PublicReview[]; loading: boolean }) {
  const railRef = useRef<HTMLDivElement>(null);
  const groupRef = useRef<HTMLDivElement>(null);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [motionState, setMotionState] = useState<ReviewMotionState>("auto");
  const dispatchMotion = useCallback((event: ReviewMotionEvent) => {
    setMotionState((state) => transitionReviewMotion(state, event));
  }, []);

  useEffect(
    () => () => {
      if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      setMotionState((state) => (media.matches ? "reduced" : state === "reduced" ? "auto" : state));
    };
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  const scroll = useCallback(
    (direction: number) => {
      const rail = railRef.current;
      if (!rail) return;
      const amount = Math.max(280, Math.min(520, rail.clientWidth * 0.72));
      dispatchMotion("pause");
      if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
      rail.scrollBy({
        left: direction * amount,
        behavior: motionState === "reduced" ? "auto" : "smooth",
      });
      resumeTimerRef.current = setTimeout(() => dispatchMotion("resume"), 900);
    },
    [dispatchMotion, motionState],
  );

  useEffect(() => {
    if (motionState !== "auto" || reviews.length < 2) return;
    let frame = 0;
    let lastTime = 0;
    const tick = (time: number) => {
      const rail = railRef.current;
      const group = groupRef.current;
      const loopWidth = group ? group.offsetWidth + 15 : 0;
      if (rail && loopWidth > 0 && time - lastTime > 32) {
        const next = rail.scrollLeft + 1;
        rail.scrollLeft = next >= loopWidth ? next - loopWidth : next;
        lastTime = time;
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [motionState, reviews.length]);

  const handleBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    const relatedTarget = event.relatedTarget;
    if (!relatedTarget || !event.currentTarget.contains(relatedTarget as Node)) {
      dispatchMotion("resume");
    }
  };

  return (
    <div className="plp-review-rail-wrap">
      <div className="plp-review-controls">
        <span>{loading ? "Memuat review publik..." : `${reviews.length} suara komunitas`}</span>
        <div>
          <button type="button" onClick={() => scroll(-1)} aria-label="Review sebelumnya">
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </button>
          <button type="button" onClick={() => scroll(1)} aria-label="Review berikutnya">
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
        </div>
      </div>
      {reviews.length > 0 ? (
        <div
          ref={railRef}
          className="plp-reviews-stage-rail"
          role="region"
          tabIndex={0}
          aria-label="Review member PLP"
          aria-roledescription="carousel"
          onMouseEnter={() => dispatchMotion("pause")}
          onMouseLeave={() => dispatchMotion("resume")}
          onFocus={() => dispatchMotion("pause")}
          onBlur={handleBlur}
          onPointerDown={() => dispatchMotion("pause")}
          onPointerUp={() => dispatchMotion("resume")}
          onPointerCancel={() => dispatchMotion("resume")}
        >
          <div className="plp-review-loop">
            <div ref={groupRef} className="plp-review-loop-group" role="group">
              {reviews.map((review, index) => (
                <ReviewCard
                  key={`${review.displayName}-${index}`}
                  review={review}
                  priority={index < 3}
                />
              ))}
            </div>
            <div className="plp-review-loop-group" aria-hidden="true">
              {reviews.map((review, index) => (
                <ReviewCard key={`clone-${review.displayName}-${index}`} review={review} />
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="plp-reviews-empty">
          <Users className="h-6 w-6" aria-hidden />
          <strong>{loading ? "Review sedang dimuat." : "Belum ada review publik."}</strong>
          <span>Suara member akan tampil setelah disetujui untuk publik.</span>
        </div>
      )}
    </div>
  );
}

function ReviewCard({ review, priority = false }: { review: PublicReview; priority?: boolean }) {
  const [avatarFailed, setAvatarFailed] = useState(false);
  const name = formatPublicReviewerName(review.username, review.displayName);
  const showImage = Boolean(review.avatarUrl && !avatarFailed);
  return (
    <figure className={`plp-review-card ${showImage ? "has-image" : "is-fallback"}`}>
      <div className="plp-review-card-media">
        {showImage ? (
          <img
            className="plp-review-card-image"
            src={review.avatarUrl}
            alt=""
            loading={priority ? "eager" : "lazy"}
            decoding="async"
            onError={() => setAvatarFailed(true)}
          />
        ) : (
          <div className="plp-review-fallback" aria-hidden="true">
            <img src="/plp-logo.png" alt="" />
            <span>{getInitialsSafe(name)}</span>
          </div>
        )}
        <div className="plp-review-card-shade" aria-hidden="true" />
        <div className="plp-review-card-top">
          <span className="plp-review-role">{review.roleLabel}</span>
          <span className="plp-review-quote-mark" aria-hidden="true">
            “
          </span>
        </div>
        <figcaption>
          <blockquote>“{review.reviewText}”</blockquote>
          <span>{name}</span>
        </figcaption>
      </div>
    </figure>
  );
}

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
  const slideCount = products.length;
  const hasMultiple = slideCount > 1;

  useEffect(() => {
    prefersReducedMotion.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  const shouldAutoplay = autoplayEnabled && hasMultiple && !prefersReducedMotion.current;
  const goTo = useCallback(
    (index: number) => {
      setCurrentSlide(Math.max(0, Math.min(index, slideCount - 1)));
    },
    [slideCount],
  );
  const goNext = useCallback(() => {
    goTo(currentSlide + 1 >= slideCount ? 0 : currentSlide + 1);
  }, [currentSlide, slideCount, goTo]);
  const goPrev = useCallback(() => {
    goTo(currentSlide - 1 < 0 ? slideCount - 1 : currentSlide - 1);
  }, [currentSlide, slideCount, goTo]);

  useEffect(() => {
    if (!shouldAutoplay || isPaused) {
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = null;
      return;
    }
    timerRef.current = setInterval(goNext, autoplayIntervalMs);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = null;
    };
  }, [shouldAutoplay, isPaused, autoplayIntervalMs, goNext]);

  useEffect(() => {
    const element = sliderRef.current;
    if (!element) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        goPrev();
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        goNext();
      }
    };
    element.addEventListener("keydown", handleKeyDown);
    return () => element.removeEventListener("keydown", handleKeyDown);
  }, [goNext, goPrev]);

  if (products.length === 0) return <div className="plp-merch-empty">Merch belum tersedia.</div>;
  const product = products[currentSlide];

  return (
    <div
      ref={sliderRef}
      className="plp-merch-showcase"
      role="region"
      aria-label="Merchandise Pak Login Pak"
      aria-roledescription="carousel"
      tabIndex={0}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
    >
      <div className="plp-merch-teaser">
        <div className="plp-merch-teaser-copy">
          <p className="plp-public-eyebrow">{product.categoryLabel}</p>
          <h3>{product.name}</h3>
          <p>{product.shortDescription}</p>
          <button
            type="button"
            onClick={() => setQuickViewProduct(product)}
            className="plp-public-button"
          >
            Lihat detail <ArrowUpRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <button
          type="button"
          onClick={() => setQuickViewProduct(product)}
          className="plp-merch-image"
          aria-label={`Lihat detail ${product.name}`}
        >
          {product.coverUrl ? (
            <img src={product.coverUrl} alt={product.coverAlt} />
          ) : (
            <span>Visual merch belum tersedia</span>
          )}
        </button>
      </div>
      <MerchQuickViewModal
        product={quickViewProduct as MerchProduct | null}
        open={quickViewProduct !== null}
        onOpenChange={(open) => {
          if (!open) setQuickViewProduct(null);
        }}
      />
      {hasMultiple ? (
        <div className="plp-merch-controls">
          <button type="button" onClick={goPrev} aria-label="Produk sebelumnya">
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </button>
          <div role="tablist" aria-label="Indikator produk">
            {products.map((item, index) => (
              <button
                key={item.slug}
                type="button"
                role="tab"
                aria-selected={index === currentSlide}
                aria-label={`Produk ${index + 1}: ${item.name}`}
                onClick={() => goTo(index)}
                className={index === currentSlide ? "is-active" : undefined}
              />
            ))}
          </div>
          <button type="button" onClick={goNext} aria-label="Produk berikutnya">
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
        </div>
      ) : null}
    </div>
  );
}

function formatPublicReviewerName(publicTag: string | undefined, displayName: string) {
  const cleanTag = publicTag?.trim();
  if (!cleanTag) return displayName;
  return cleanTag.startsWith("@") ? cleanTag : `@${cleanTag}`;
}

function metric(value: number | null | undefined) {
  return typeof value === "number" ? formatNumber(value) : "—";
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
