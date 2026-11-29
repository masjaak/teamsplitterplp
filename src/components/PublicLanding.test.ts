import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
const pageSource = read("src/features/landing/LandingPage.tsx");
const publicLandingMediaSource = read("src/features/landing/publicLandingMedia.ts");
const contentSource = read("src/features/landing/LandingPageContent.tsx");
const sectionsSource = read("src/features/landing/LandingSections.tsx");
const activitySource = read("src/features/landing/LandingActivityCards.tsx");
const gallerySource = read("src/features/landing/LandingPhotoStories.tsx");
const hallSource = read("src/features/landing/HallPortal.tsx");
const championsSource = read("src/features/landing/LandingChampions.tsx");
const reviewsSource = read("src/features/landing/EditorialReviews.tsx");
const releaseASource = read("src/features/landing/LandingReleaseA.tsx");
const merchSource = read("src/features/landing/LandingMerchShowcase.tsx");
const dataSource = read("src/features/landing/landingContentData.ts");
const seoSource = read("src/features/landing/landingPageSeo.ts");
const revealSource = read("src/features/landing/usePublicReveal.ts");
const publicApiSource = read("src/features/landing/landingPublicApi.ts");
const source = [
  pageSource,
  publicLandingMediaSource,
  contentSource,
  sectionsSource,
  activitySource,
  gallerySource,
  hallSource,
  championsSource,
  reviewsSource,
  releaseASource,
  merchSource,
  dataSource,
  seoSource,
  revealSource,
].join("\n");
const heroAssetSource = read("src/features/landing/heroTeamAssets.ts");
const navSource = read("src/features/landing/publicNav.ts");
const chromeSource = read("src/features/landing/PublicChrome.tsx");
const styles = read("src/features/landing/publicLanding.css");
const editorialStyles = read("src/features/landing/landingEditorial.css");
const appStyles = read("src/styles.css");
const homeRoute = read("src/routes/index.tsx");
const memberHomeSource = read("src/components/HomeTab.tsx");
const memberHomeEventSource = read("src/components/home/HomeUpcomingEventCard.tsx");
const publicUpcomingSource = read("src/features/upcoming-events/UpcomingEventCarousel.tsx");
const heroSource = sectionsSource.slice(
  sectionsSource.indexOf("function LandingHeroIntro"),
  sectionsSource.indexOf("function FinalCta"),
);

describe("PublicLanding V3 product contract", () => {
  it("keeps the public landing shell and feature owners bounded", () => {
    expect(pageSource.split("\n").length).toBeLessThanOrEqual(250);
    for (const path of [
      "src/features/landing/LandingPageContent.tsx",
      "src/features/landing/LandingSections.tsx",
      "src/features/landing/EditorialReviews.tsx",
      "src/features/landing/LandingMerchShowcase.tsx",
      "src/features/landing/landingContentData.ts",
      "src/features/landing/landingPageSeo.ts",
      "src/features/landing/usePublicReveal.ts",
    ]) {
      expect(read(path).split("\n").length, path).toBeLessThanOrEqual(500);
    }
    expect(pageSource).toContain("<PublicLandingContent");
    expect(contentSource).not.toContain("@/features/admin/");
  });

  it("uses one approved Hall Hero with real PLP team emblems", () => {
    expect(source).toContain('data-landing-v3-structure="true"');
    expect(source).toContain("Selesai urusan.");
    expect(source).toContain("plp-hall-world");
    expect(source).toContain('data-primary-hero="true"');
    expect(heroAssetSource).toContain("/team-logos/Rapat Dadakan.png");
    expect(heroAssetSource).toContain("/team-logos/Nonton Bola GAnk.png");
    expect(heroAssetSource).toContain("/team-logos/KPR Maniac.png");
    expect(heroAssetSource).toContain("/team-logos/Bangun Pagi Winstreak.png");
    expect(heroAssetSource).toContain("HERO_TEAM_ASSETS");
    expect(source).toContain("buildHeroTeamPool");
    expect(contentSource.match(/<HallPortal\b/g)).toHaveLength(1);
    expect(contentSource).not.toContain("<LandingHero ");
    expect(contentSource).not.toContain("<TeamLogoStrip");
    expect(source).not.toContain("landing-v2");
    expect(source).not.toContain("landing-hero-grid");
    expect(source).not.toContain("landing-stat-strip");
  });

  it("places the Navbar, new Hero, and one Portal in a single first-view composition", () => {
    expect(contentSource).toContain("navigation={<PublicNav showJoinCta={false} />}");
    expect(contentSource).toContain("heroContent={<LandingHeroIntro />}");
    expect(contentSource.match(/<HallPortal\b/g)).toHaveLength(1);
    expect(contentSource).not.toContain("<LandingHero ");
    expect(contentSource).not.toContain("<TeamLogoStrip");
    // Same single Community section; it now receives the Admin "Kenal PLP" image (bundled fallback).
    expect(contentSource).toContain("<CommunityEditorial image={communityImage} />");
  });

  it("uses the approved Hero copy, CTAs, dimensions, and CTA-free landing Navbar", () => {
    expect(heroSource).toContain("Selesai urusan.");
    expect(heroSource).toContain("Saatnya mabar.");
    expect(heroSource).toContain("Kerjaan beres. Rumah tenang.");
    expect(heroSource.match(/<h1\b/g)).toHaveLength(1);
    expect(heroSource).toContain("Gabung Komunitas");
    expect(heroSource).toContain("Lihat Jadwal Mabar");
    expect(heroSource).toContain('to="/sign-up"');
    expect(heroSource).toContain('to="/jadwal"');
    expect(editorialStyles).toContain("width: 216px;");
    expect(editorialStyles).toContain("height: 48px;");
    expect(editorialStyles).toContain("border-radius: 14px;");
    expect(editorialStyles).toContain("plp-inverse-label .plp-label");
    expect(editorialStyles).toContain("circle(220px at 55% 6px)");
    expect(chromeSource).toContain("showJoinCta = true");
    expect(contentSource).toContain("showJoinCta={false}");
    expect(contentSource).not.toContain("statsItems");
  });

  it("provides a responsive static Hero fallback and one hall scene", () => {
    expect(editorialStyles).toContain(".plp-hall-portal-hero");
    expect(editorialStyles).toContain(".plp-hall-world");
    expect(editorialStyles).toContain('data-scene-state="reduced"');
    expect(editorialStyles).toContain(".plp-hall-hero-background");
    expect(editorialStyles).toContain(".plp-hall-hero-props");
    expect(editorialStyles).toContain("@media (max-width: 760px)");
  });

  it("keeps PLP content voice and real public visitor routes", () => {
    for (const copy of [
      "Pak Login Pak",
      "Komunitas MLBB bapak-bapak",
      "Mabar",
      "Turnamen",
      "KEGIATAN",
      "BESOK SIBUK LAGI.",
    ]) {
      expect([source, navSource, chromeSource].join("\n")).toContain(copy);
    }

    // Login is reached through the footer/nav "Apps" entry (closing duplicate removed 2026-11-29).
    expect(navSource).toContain('{ label: "Apps", to: "/sign-in" }');
    for (const route of [
      'to="/sign-up"',
      'to="/jadwal"',
      'href="/distribution-map"',
      'href="/merch"',
    ]) {
      expect(source).toContain(route);
    }
    expect(navSource).toContain('to: "/"');
    expect(navSource).toContain('to: "/about"');
    expect(navSource).toContain('to: "/history"');
    expect(navSource).toContain('to: "/turnamen"');
    expect(navSource).not.toContain('to: "/upcoming-event"');
    expect(source).not.toContain('to="/admin"');
  });

  it("keeps the root route on the approved public composition", () => {
    expect(homeRoute).toContain('import { PublicLanding } from "@/components/PublicLanding"');
    expect(homeRoute).toContain("return <PublicLanding />");
    expect(source).not.toContain("landing-shell");
    expect(source).not.toContain("LANDING_SECTION_ORDER");
  });

  it("renders a truthful unavailable state when public backend queries fail", () => {
    expect(pageSource).toContain("const [publicDataError, setPublicDataError] = useState(false)");
    expect(pageSource).toContain("setPublicDataError(true)");
    expect(pageSource).toContain(
      'if (import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT === "production")',
    );
    expect(pageSource).toContain("publicDataError={publicDataError}");
    expect(pageSource).toContain("snapshot ? (snapshot.reviews ?? []) : undefined");
    expect(contentSource).toContain(
      "const dataUnavailable = publicDataError || missingEditorialSources",
    );
  });

  it("shows the approved Champion fallback after the public summary resolves without CMS slides", () => {
    expect(contentSource).toContain(
      "const championsLoading = settings === undefined && reviews === undefined && !dataUnavailable",
    );
    expect(contentSource).toContain(
      "const championsUnavailable = settings === undefined && !championsLoading",
    );
    expect(championsSource).toContain("Kerja Bakti Turtle");
    expect(championsSource).toContain("season-3-champion-kerja-bakti-turtle");
    expect(championsSource).toContain('href="/history"');
  });

  it("does not fabricate a merch catalog when the public summary omits it", () => {
    // Products come only from Admin's published showcase (owner-approved 2026-11-29), never a fixture.
    expect(pageSource).toContain("showcaseProducts={showcaseProducts}");
    expect(pageSource).toContain('"merch:getLandingShowcase",\n    parsePublishedMerchShowcase');
    expect(pageSource).not.toContain("featuredProduct={");
    expect(contentSource).toContain("const merchUnavailable");
    expect(contentSource).toContain("featured={featuredProduct}");
    expect(contentSource).toContain("products={showcaseProducts}");
  });

  it("keeps public data on the summary adapter and editorial collections prop-driven", () => {
    expect(pageSource).toContain("landingPublicApiConfig");
    expect(pageSource).not.toContain('from "convex/react"');
    expect(publicApiSource).toContain("plp_public_landing_summary_v1");
    expect(publicLandingMediaSource).toContain("plp-public-landing-assets.palevvi-bfg.workers.dev");
    expect(read("cloudflare/workers/plp-public-landing-assets/worker.mjs")).toContain(
      "Object.hasOwn(ASSETS, filename)",
    );
    for (const collection of ["activityCards", "photoStories", "showcaseProducts"]) {
      expect(contentSource).toContain(collection);
    }
    expect(contentSource).toContain("featuredProduct");
    expect(contentSource).not.toContain("<LandingEventSection");
    expect(source).toContain("indonesia-base.svg");
    expect(source).toContain("<MerchQuickViewModal");
    expect(memberHomeSource).toContain("landingAssets.listUpcomingEventPublic");
    expect(memberHomeEventSource).toContain('data-home-upcoming-card="memberHome"');
    expect(publicUpcomingSource).toContain("upcoming-carousel-overlay");
    expect(source).not.toContain("UPCOMING_EVENT_ITEMS");
    expect(source).not.toContain("fallbackReviews");
  });

  it("gives each major public section its own compositional role", () => {
    for (const marker of [
      "plp-a-community",
      "plp-activity-composition",
      "plp-photo-stage",
      "plp-map-stage",
      "plp-champions-section",
      "plp-a-merch",
      "plp-a-reviews",
      "plp-closing",
    ]) {
      expect(source).toContain(marker);
    }
    expect(source).not.toContain("LANDING_SECTION_ORDER");
    expect(source).not.toContain("SectionMarker");
    expect(source).not.toContain("landing-v2-module-index");
    expect(source).not.toContain("landing-review-marquee");
    expect(source.toLowerCase()).not.toContain("pricing");
  });

  it("keeps the live map truthful and avoids fake pin data", () => {
    expect(source).toContain("rowToSnapshot");
    expect(source).toContain("members: []");
    expect(source).toContain("anggota terpetakan");
    expect(source).toContain("kota & kabupaten");
    expect(source).toContain("Data belum diperbarui.");
    expect(source).not.toContain("pin-one");
    expect(source).not.toContain("pin-two");
    expect(source).not.toContain("pin-three");
    expect(source).not.toContain("pin-four");
  });

  it("keeps stable PLP social metadata", () => {
    expect(homeRoute).toContain("Pak Login Pak — Komunitas Mobile Legends Bapak-Bapak Indonesia");
    // Image + summary_large_image card come from src/lib/og-image.ts (covered by og-image.test.ts).
    expect(homeRoute).toContain("plpOgImageMeta(");
  });

  it("scopes the new public type and motion system", () => {
    expect(styles).toContain("--plp-public-canvas");
    expect(styles).toContain("--plp-public-navy");
    expect(styles).toContain("--plp-public-accent");
    expect(styles).toContain("font-weight: 400;");
    expect(styles).toContain("@media (prefers-reduced-motion: reduce)");
    expect(styles).toContain(".plp-public");
  });

  it("keeps Release A content and the approved editorial flow", () => {
    for (const copy of [
      "MAIN BARENG.",
      "BEDA KOTA.",
      "Momen bersama, di luar hasil pertandingan.",
      "DARI MANA",
      "KELUAR ROOM.",
      "BESOK SIBUK LAGI.",
    ]) {
      expect([source, navSource, chromeSource].join("\n")).toContain(copy);
    }
    expect(contentSource).not.toContain("plp-services-section");
    expect(contentSource).not.toContain("plp-apps-section");
    expect(contentSource).not.toContain("plp-faq-section");
    expect(seoSource).not.toContain("FAQPage");
  });

  it("uses bounded accessible review pagination and preserves autoplay", () => {
    expect(reviewsSource).toContain("visibleReviews.map");
    expect(reviewsSource).toContain("aria-pressed");
    expect(reviewsSource).toContain("firstDotIndex + 3");
    expect(reviewsSource).toContain("REVIEW_AUTOPLAY_MS");
    expect(reviewsSource).toContain("setTimeout(");
    expect(reviewsSource).not.toContain("setInterval");
  });

  it("keeps public motion autonomous after vertical scroll and recoverable after input", () => {
    expect(source).toContain("IntersectionObserver");
    expect(source).toContain('data-plp-reveal="waiting"');
    expect(source).toContain("transitionPublicReveal");
    expect(reviewsSource).not.toContain("dispatchMotion");
    expect(contentSource).not.toContain("<TeamLogoStrip");
    expect(contentSource).toContain("<HallPortal");
    expect(appStyles).not.toContain("rotate(360deg)");
  });

  it("renders team emblems in the single Hall scene instead of a detached logo rail", () => {
    expect(hallSource).toContain("buildHeroTeamPool");
    expect(hallSource).toContain("createClubhouse");
    expect(hallSource).toContain("team.image");
    expect(contentSource.match(/<HallPortal\b/g)).toHaveLength(1);
    expect(contentSource).not.toContain("TeamLogoStrip");
  });

  it("does not keep legacy Hero content or its obsolete stats strip", () => {
    expect(contentSource).not.toContain("<LandingHero ");
    expect(contentSource).not.toContain("<TeamLogoStrip");
    expect(contentSource).not.toContain("statsItems");
    expect(heroSource).not.toContain("Mabar rapi, turnamen jalan.");
    expect(heroSource).not.toContain("plp-hero-bottom");
    expect(pageSource).not.toContain("landingStats.getLandingStats");
    expect(pageSource).not.toContain("publicContent.publicTournamentList");
  });

  it("keeps the Hall Hero first and uses its real WebGL/fallback sources", () => {
    expect(hallSource).toContain('id="home"');
    expect(hallSource).toContain('data-primary-hero="true"');
    expect(hallSource).toContain("usesStaticHallPresentation");
    expect(hallSource).toContain("shouldStartHallScene");
    expect(hallSource).toContain("srcSet={`${POSTER}/hall-v063c-390-${posterView}.webp`}");
    expect(hallSource).toContain("heroContent");
    expect(hallSource).toContain("navigation");
    expect(contentSource).not.toContain("assetMap.hero_visual} stats=");
  });

  it("shares the Hero progress across intro copy, Hall layers, and Portal reveal", () => {
    expect(hallSource).toContain("scene-state.mjs");
    expect(hallSource).toContain("heroProgress");
    expect(hallSource).toContain("heroState(");
    expect(hallSource).toContain("heroCopy.inert");
    expect(hallSource).toContain("portal.sceneProgressAtPortal");
    expect(hallSource).toContain("scene.update(displayedProgress");
    expect(editorialStyles).toContain("height: 310svh;");
    expect(editorialStyles).toContain("height: 210svh;");
  });

  it("keeps the Navbar free of a duplicate Join CTA on the Landing Hero", () => {
    expect(contentSource).toContain("showJoinCta={false}");
    expect(chromeSource).toContain("showJoinCta = true");
    expect(chromeSource).toContain("{showJoinCta ? (");
    expect(chromeSource).toContain(
      '{showJoinCta ? <Link to="/sign-up">Gabung komunitas</Link> : null}',
    );
    expect(heroSource.match(/data-plp-button="(?:join|liquid)"/g)).toHaveLength(2);
  });

  it("keeps login access via the Apps nav entry, not a duplicate closing link", () => {
    expect(chromeSource).not.toContain('className="plp-public-nav-login"');
    expect(chromeSource).not.toContain('<Link to="/sign-in">Masuk</Link>');
    // The duplicate "Masuk PLP Apps" link under Gabung Komunitas was removed; "Apps" in the nav remains.
    expect(source).not.toContain("plp-closing-login");
    expect(navSource).toContain('{ label: "Apps", to: "/sign-in" }');
  });

  it("does not render the legacy dynamic Hero statistics strip", () => {
    expect(contentSource).not.toContain("stats.map((stat)");
    expect(contentSource).not.toContain("plp-hero-bottom");
    expect(contentSource).not.toContain("Member App");
    expect(contentSource).not.toContain("statsItems");
  });

  it("replaces the legacy closing photography with the approved invitation", () => {
    expect(sectionsSource).not.toContain("plp-cta-background");
    expect(sectionsSource).toContain("plp-closing-invitation");
    expect(styles).toContain(".plp-public .plp-public-button");
    expect(styles).toContain(".plp-public-cta");
  });

  it("keeps brand placeholders as official logo assets in public product surfaces", () => {
    expect(source).toContain('src="/plp-logo.png"');
    expect(source).toContain("plp-cta-mark");
    expect(source).not.toContain("plp-service-community-mark");
    expect(source).not.toContain("plp-app-mini-history");
  });

  it("uses the approved signup closing and retains login access", () => {
    expect(contentSource).toContain("<FinalCta />");
    expect(sectionsSource).toContain("BESOK SIBUK LAGI.");
    expect(sectionsSource).toContain('data-plp-button="join"');
    expect(sectionsSource).not.toContain("plp-closing-login");
  });

  it("keeps Activity content unbounded and Gallery selection explicit", () => {
    expect(activitySource).toContain("cards.slice(3).map");
    expect(activitySource).toContain("destination ? (");
    expect(activitySource).toContain('to="/jadwal"');
    expect(gallerySource).toContain("stories.length > 3");
    expect(gallerySource).toContain("aria-pressed={item.id === story.id}");
    expect(gallerySource).toContain("useStoryScroll");
    expect(read("src/features/landing/useStoryScroll.ts")).toContain("storyIndex");
    expect(hallSource).toContain("prefers-reduced-motion: reduce");
    expect(hallSource).toContain("scene.dispose()");
  });
});
