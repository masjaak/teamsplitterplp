import { Link } from "@tanstack/react-router";
import { lazy, Suspense, useMemo } from "react";
import {
  ArrowUpRight,
  CalendarDays,
  Camera,
  ChevronRight,
  History,
  Image as ImageIcon,
  Map as MapIcon,
  RadioTower,
  Trophy,
  Users,
} from "lucide-react";
import { buildLandingAssetMap, getLandingAssetImages } from "@/features/landing/landingAssetUtils";
import { buildPublicSocialLinks, PublicFooter, PublicNav } from "@/features/landing/PublicChrome";
import { buildLandingReviews, type PublicReview } from "@/features/landing/landingReviewUtils";
import {
  LandingHero,
  TeamLogoStrip,
  FinalCta,
  SectionIntro,
  ImagePanel,
  MapStat,
  AppCell,
  type PublicStat,
} from "@/features/landing/LandingSections";
import { LandingEventSection } from "@/features/landing/LandingEventSection";
import {
  FeaturedMerchProduct,
  LandingMerchShowcase,
} from "@/features/landing/LandingMerchShowcase";
import { ReviewRail } from "@/features/landing/LandingReviews";
import { faqItems, metric, buildDistributionPreview } from "@/features/landing/landingContentData";
import { buildLandingStructuredData } from "@/features/landing/landingPageSeo";
import { usePublicReveal } from "@/features/landing/usePublicReveal";
import type { PublicLandingProps } from "@/features/landing/landingTypes";

const LandingDistributionMap = lazy(() =>
  import("@/components/distribution-map/DistributionMap").then((module) => ({
    default: module.DistributionMap,
  })),
);

export function PublicLandingContent({
  dist,
  distributionPreview,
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
  const mapPreview = distributionPreview ?? buildDistributionPreview(activeSnapshot, dist);
  const landingReviews = buildLandingReviews(reviews, reviews === undefined);
  const mapLoading =
    distributionPreview === undefined &&
    (activeSnapshot === undefined || (activeSnapshot === null && dist === undefined));
  const safeUpcomingEventSlides = upcomingEventSlides ?? [];
  const assetsLoading = assets === undefined;
  const statsItems: PublicStat[] = [
    { label: "Member App", value: metric(stats?.signedInMembersCount) },
    { label: "Kota terpantau", value: metric(stats?.uniqueCitiesCount) },
    { label: "Room aktif", value: metric(stats?.activeRoomCount) },
    { label: "Season turnamen", value: metric(stats?.seasonCount ?? tournaments?.length) },
  ];

  const jsonLd = buildLandingStructuredData(socialLinks);

  return (
    <main ref={motionRootRef} className="plp-public plp-home" data-landing-v3-structure="true">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <div className="plp-opening-frame">
        <PublicNav />
        <LandingHero asset={assetMap.hero_visual} stats={statsItems} />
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
              <span>
                {distributionPreview === null
                  ? "Live map unavailable"
                  : distributionPreview || activeSnapshot
                    ? "Live aggregate"
                    : "Menunggu dataset"}
              </span>
            </div>
            <div className="plp-map-render">
              {distributionPreview === null ? (
                <div className="plp-map-state">Data sebaran belum tersedia saat ini.</div>
              ) : mapPreview.cities.length > 0 ? (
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

      <LandingEventSection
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
