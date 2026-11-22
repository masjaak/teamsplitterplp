import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
const pageSource = read("src/features/landing/LandingPage.tsx");
const querySource = read("src/features/landing/PublicLandingWithQueries.tsx");
const analyticsSource = read("src/features/landing/useSupabaseAnalyticsEvent.ts");
const contentSource = read("src/features/landing/LandingPageContent.tsx");
const sectionsSource = read("src/features/landing/LandingSections.tsx");
const eventSource = read("src/features/landing/LandingEventSection.tsx");
const reviewsSource = read("src/features/landing/LandingReviews.tsx");
const merchSource = read("src/features/landing/LandingMerchShowcase.tsx");
const dataSource = read("src/features/landing/landingContentData.ts");
const seoSource = read("src/features/landing/landingPageSeo.ts");
const revealSource = read("src/features/landing/usePublicReveal.ts");
const source = [
  pageSource,
  querySource,
  contentSource,
  sectionsSource,
  eventSource,
  reviewsSource,
  merchSource,
  dataSource,
  seoSource,
  revealSource,
].join("\n");
const heroAssetSource = read("src/features/landing/heroTeamAssets.ts");
const navSource = read("src/features/landing/publicNav.ts");
const chromeSource = read("src/features/landing/PublicChrome.tsx");
const styles = read("src/features/landing/publicLanding.css");
const appStyles = read("src/styles.css");
const homeRoute = read("src/routes/index.tsx");
const memberHomeSource = read("src/components/HomeTab.tsx");
const memberHomeEventSource = read("src/components/home/HomeUpcomingEventCard.tsx");
const publicUpcomingSource = read("src/features/upcoming-events/UpcomingEventCarousel.tsx");
const heroSource = sectionsSource.slice(
  sectionsSource.indexOf("function LandingHero"),
  sectionsSource.indexOf("function FinalCta"),
);
const openingStyles = styles.slice(styles.lastIndexOf("/* Opening composition final pass"));

describe("PublicLanding V3 product contract", () => {
  it("keeps the public landing shell and feature owners bounded", () => {
    expect(pageSource.split("\n").length).toBeLessThanOrEqual(250);
    for (const path of [
      "src/features/landing/LandingPageContent.tsx",
      "src/features/landing/LandingSections.tsx",
      "src/features/landing/LandingEventSection.tsx",
      "src/features/landing/LandingReviews.tsx",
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

  it("uses one composed hero environment with real PLP team objects", () => {
    expect(source).toContain('data-landing-v3-structure="true"');
    expect(source).toContain("plp-hero-environment");
    expect(source).toContain("plp-hero-team-loop");
    expect(source).toContain("plp-hero-team-object");
    expect(source).toContain("heroTeamLoop");
    expect(heroAssetSource).toContain("/team-logos/Rapat Dadakan.png");
    expect(heroAssetSource).toContain("/team-logos/Nonton Bola GAnk.png");
    expect(heroAssetSource).toContain("/team-logos/KPR Maniac.png");
    expect(heroAssetSource).toContain("/team-logos/Bangun Pagi Winstreak.png");
    expect(heroAssetSource).toContain("HERO_TEAM_ASSETS");
    expect(source).toContain("buildHeroTeamPool");
    expect(source).toContain("data-team-index");
    expect(source).not.toContain("plp-floating-team");
    expect(source).not.toContain("landing-v2");
    expect(source).not.toContain("landing-hero-grid");
    expect(source).not.toContain("landing-stat-strip");
  });

  it("keeps the opening shell and logo rail in the requested order", () => {
    expect(source).toMatch(
      /<div className="plp-opening-frame">\s*<PublicNav \/>\s*<LandingHero asset=\{assetMap\.hero_visual\} stats=\{statsItems\} \/>\s*<\/div>\s*<TeamLogoStrip \/>/,
    );
    expect(source).toContain('className="plp-team-strip"');
    expect(source).toContain('className="plp-public-section plp-community-section"');
  });

  it("art-directs the hero into two lines and two framed actions", () => {
    expect(heroSource).toContain(
      '<span className="plp-hero-line">Mabar rapi, turnamen jalan.</span>',
    );
    expect(heroSource).toMatch(
      /<span className="plp-hero-line">\s*<em>Bapak-bapak<\/em> tetap solid\.\s*<\/span>/,
    );
    expect(heroSource).not.toContain("<br />");
    expect(heroSource).not.toContain("Masuk PLP Apps");
    expect(heroSource.match(/className="plp-public-button plp-hero-action-button"/g)).toHaveLength(
      2,
    );
    expect(heroSource).toContain('to="/jadwal"');
    expect(heroSource).toContain('to="/sign-up"');
  });

  it("aligns the outer frame and logo rail to the public content width", () => {
    expect(styles).toContain(".plp-opening-frame");
    expect(styles).toContain("margin: clamp(14px, 1.8vw, 22px) auto 0;");
    expect(styles).toContain(".plp-team-strip");
    expect(styles).toContain(".plp-team-strip .plp-hero-team-field");
  });

  it("keeps PLP content voice and real public visitor routes", () => {
    for (const copy of [
      "Pak Login Pak",
      "komunitas MLBB bapak-bapak",
      "Mabar",
      "Turnamen",
      "Siap login bareng PLP?",
    ]) {
      expect(source).toContain(copy);
    }

    for (const route of [
      'to="/sign-in"',
      'to="/sign-up"',
      'to="/jadwal"',
      'to="/distribution-map"',
      'to="/turnamen"',
      'to="/merch"',
    ]) {
      expect(source).toContain(route);
    }
    expect(navSource).toContain('to: "/"');
    expect(navSource).toContain('to: "/about"');
    expect(navSource).toContain('to: "/history"');
    expect(navSource).not.toContain('to: "/upcoming-event"');
    expect(source).not.toContain('to="/admin"');
  });

  it("keeps the root route on the approved public composition", () => {
    expect(homeRoute).toContain('import { PublicLanding } from "@/components/PublicLanding"');
    expect(homeRoute).toContain("return <PublicLanding />");
    expect(source).not.toContain("landing-shell");
    expect(source).not.toContain("LANDING_SECTION_ORDER");
  });

  it("keeps Admin-owned public data connected to the redesigned sections", () => {
    expect(pageSource).toContain("if (landingStatsFromSupabase) return landingStatsFallback;");
    for (const query of [
      "community.getCommunitySettings",
      "distributionSnapshots.getActive",
      "memberDirectory.getMemberDistributionFromDatabase",
      "publicContent.publicTournamentList",
      "publicReviews.listApproved",
      "landingAssets.listPublic",
      "landingAssets.listUpcomingEventPublic",
      "landingStats.getLandingStats",
      "useFeaturedMerchProduct",
      "useLandingShowcase",
    ]) {
      expect(source).toContain(query);
    }
    expect(source).toContain("useSupabaseDevPublicLandingStats");
    expect(source).toContain("getSupabaseDevPublicLandingStats");
    expect(source).toContain("subscribeToSupabaseDevPublicLandingStats");
    expect(source).toContain("isSupabaseDevPublicLandingAssetsEnabled");
    expect(source).toContain("getSupabaseDevPublicLandingAssets");
    expect(source).toContain("subscribeToSupabaseDevPublicLandingAssets");
    expect(pageSource).toContain("VITE_PLP_SUPABASE_PUBLIC_DISTRIBUTION_MAP");
    expect(pageSource).toContain("fetchSupabaseDevPublicDistributionMap");
    expect(querySource).toMatch(
      /anyApi\.distributionSnapshots\.getActive,\s*distributionFromSupabase \? "skip" : \{\}/,
    );
    expect(querySource).toMatch(
      /anyApi\.memberDirectory\.getMemberDistributionFromDatabase,\s*distributionFromSupabase \? "skip" : landingDistributionArgs\(activeSnapshot\)/,
    );
    expect(pageSource).toContain("VITE_PLP_SUPABASE_ANALYTICS_EVENTS");
    expect(analyticsSource).toContain("useAuth");
    expect(analyticsSource).toContain("recordSupabaseDevAnalyticsEvent");
    expect(querySource).toContain(
      'if (analyticsFromSupabase || typeof window === "undefined") return;',
    );
    expect(source).toContain("isSupabaseDevAnalyticsEnabled");
    expect(source).toContain("isSupabaseDevPublicMerchEnabled");
    expect(source).toContain("getSupabaseDevPublicMerchCatalog");
    expect(source).toMatch(
      /api\.landingAssets\.listPublic,\s*landingAssetsFromSupabase \? "skip" : \{\}/,
    );
    expect(source).toMatch(
      /api\.landingAssets\.listUpcomingEventPublic,\s*landingAssetsFromSupabase \? "skip" : \{\}/,
    );
    expect(source).toContain(
      "assets={landingAssetsFromSupabase ? supabaseLandingAssets?.assets : undefined}",
    );
    expect(source).toContain("supabaseLandingAssets?.upcomingEventSlides");
    expect(source).toContain('merchFromSupabase && supabaseMerch?.sourceMode === "managed"');
    expect(source).toContain("getFeaturedProduct()");
    expect(source).toContain("listSupabaseDevPublicTournamentCards");
    expect(source).toContain("useSupabaseDevPublicTournamentCards");
    expect(source).toMatch(
      /tournaments=\{tournamentsFromSupabase\s*\?\s*supabaseTournaments\s*:\s*undefined\}/,
    );
    expect(source).toMatch(/tournamentsFromSupabase\s*\?\s*"skip"\s*:\s*\{\}/);
    expect(source).toMatch(
      /const landingStatsFallback = \([\s\S]*?stats=\{landingStatsFromSupabase \? supabaseLandingStats : undefined\}/,
    );
    expect(source).toMatch(
      /reviews=\{reviewsFromSupabase\s*\?\s*supabaseReviews\s*:\s*undefined\}/,
    );
    expect(source).toContain("fallback={landingStatsFallback}");
    expect(source).toContain("stats={landingStatsFromSupabase ? supabaseLandingStats : undefined}");
    expect(source).toContain('landingStatsFromSupabase ? "skip" : {}');
    expect(source).toContain("slides={safeUpcomingEventSlides}");
    expect(source).toContain("<LandingDistributionMap");
    expect(source).toContain("<MerchQuickViewModal");
    expect(memberHomeSource).toContain("landingAssets.listUpcomingEventPublic");
    expect(memberHomeEventSource).toContain('data-home-upcoming-card="memberHome"');
    expect(publicUpcomingSource).toContain("upcoming-carousel-overlay");
    expect(source).not.toContain("UPCOMING_EVENT_ITEMS");
    expect(source).not.toContain("fallbackReviews");
  });

  it("gives each major public section its own compositional role", () => {
    for (const marker of [
      "plp-community-collage",
      "plp-services-stage",
      "plp-map-stage",
      "plp-apps-matrix",
      "plp-event-stage",
      "plp-merch-stage",
      "plp-reviews-stage",
      "plp-public-faq",
      "plp-public-cta",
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
    expect(source).toContain("Provinsi Terpantau");
    expect(source).toContain("Kota Terpantau");
    expect(source).toContain("Member Terdata");
    expect(source).not.toContain("pin-one");
    expect(source).not.toContain("pin-two");
    expect(source).not.toContain("pin-three");
    expect(source).not.toContain("pin-four");
  });

  it("keeps stable PLP social metadata", () => {
    expect(homeRoute).toContain("Pak Login Pak — Komunitas Mobile Legends Bapak-Bapak Indonesia");
    expect(homeRoute).toContain("https://pakloginpak.web.id/og-image.png");
    expect(homeRoute).toContain("summary_large_image");
  });

  it("scopes the new public type and motion system", () => {
    expect(styles).toContain("--plp-public-canvas");
    expect(styles).toContain("--plp-public-navy");
    expect(styles).toContain("--plp-public-accent");
    expect(styles).toContain("font-weight: 400;");
    expect(styles).toContain("@media (prefers-reduced-motion: reduce)");
    expect(styles).toContain(".plp-public");
  });

  it("keeps editorial display copy in normal casing", () => {
    for (const copy of [
      "Tempat mabar yang santai, rapi, dan solid.",
      "Mabar, sparring, dan turnamen tertata.",
      "Sebaran member, tanpa buka data pribadi.",
      "Sistem komunitas yang terasa rapi.",
      "Identitas yang ikut masuk room.",
      "Agenda komunitas yang sudah punya tempat.",
      "Serius saat match, hangat setelah game.",
      "Yang sering ditanya sebelum login.",
      "Siap login bareng PLP?",
    ]) {
      expect(source).toContain(copy);
    }
    expect(source).not.toContain("SISTEM KOMUNITAS YANG TERASA RAPI.");
    expect(source).not.toContain("SIAP LOGIN BARENG PLP?");
  });

  it("uses a complete, accessible review loop with reduced-motion escape hatches", () => {
    expect(source).toContain("plp-review-loop");
    expect(source).toContain("requestAnimationFrame");
    expect(source).toContain("prefers-reduced-motion");
    expect(source).toContain('aria-hidden="true"');
    expect(source).toContain("onPointerDown");
    expect(source).not.toContain(".slice(0, 20)");
    expect(source).not.toContain("landing-review-marquee");
  });

  it("keeps public motion autonomous after vertical scroll and recoverable after input", () => {
    expect(source).toContain("IntersectionObserver");
    expect(source).toContain('data-plp-reveal="waiting"');
    expect(source).toContain("transitionPublicReveal");
    expect(source).toContain('setTimeout(() => dispatchMotion("resume"), 900)');
    expect(appStyles).toContain("@keyframes plp-hero-team-marquee");
    expect(appStyles).toContain("transform: translate3d(-50%, 0, 0);");
    expect(appStyles).not.toContain("rotate(360deg)");
  });

  it("renders the full canonical crest track plus one animation duplicate", () => {
    expect(source).toContain("data-team-pool-size={heroTeams.length}");
    expect(source).toContain("data-team-rendered-count={heroTeams.length}");
    expect(source).toContain('data-team-group={isDuplicate ? "duplicate" : "canonical"}');
    expect(source).toContain('data-team-canonical={isDuplicate ? "false" : "true"}');
    expect(source).toContain("key={`${team.name}-${groupIndex}`}");
    expect(source).toContain('loading="eager"');
    expect(source).not.toContain("event.currentTarget.hidden = true");
    expect(appStyles).toContain(".plp-public .plp-team-strip .plp-hero-team-object:nth-child(n)");
    expect(appStyles).toContain('data-team-group="duplicate"');
  });

  it("guards the unified hero composition and full-width stats", () => {
    expect(heroSource).toContain('className="plp-hero-background"');
    expect(heroSource).toContain('src={getLandingAssetUrl(asset) ?? "/images/plp-hero-app.png"}');
    expect(heroSource).toContain('className="plp-hero-bottom"');
    expect(appStyles).toContain(".plp-public .plp-opening-frame .plp-hero {");
    expect(appStyles).toContain("display: block;");
    expect(appStyles).toContain("grid-template-columns: none;");
    expect(appStyles).toContain(".plp-public .plp-opening-frame .plp-hero::before");
    expect(appStyles).toContain("content: none;");
  });

  it("keeps the hero frame centered and the photograph subdued", () => {
    expect(styles).toContain(".plp-public .plp-hero-environment {\n  margin-inline: auto;");
    expect(styles).toContain("object-position: 50% 50%;");
    expect(styles).toContain("opacity: 0.62;");
    expect(styles).toContain("plp-hero-environment::before");
  });

  it("finishes the opening pass as one frame with a glass quote and open logo rail", () => {
    expect(openingStyles).toContain("min(1280px, calc(100% - (var(--plp-public-gutter) * 2)))");
    expect(openingStyles).toContain("margin: clamp(14px, 1.8vw, 22px) auto 0;");
    expect(openingStyles).toContain("min-height: clamp(660px, 52vw, 740px);");
    expect(openingStyles).toContain("position: absolute;");
    expect(openingStyles).toContain("background: linear-gradient(180deg, rgba(16, 32, 51, 0.82)");
    expect(openingStyles).toContain("background: rgba(255, 255, 255, 0.64);");
    expect(openingStyles).toContain("-webkit-backdrop-filter: blur(18px) saturate(125%);");
    expect(openingStyles).toContain("backdrop-filter: blur(18px) saturate(125%);");
    expect(openingStyles).toContain("border: 0;");
    expect(appStyles).toContain("animation: plp-hero-team-marquee 88s linear infinite;");
  });

  it("uses one public acquisition CTA while keeping login access in the closing CTA", () => {
    expect(chromeSource).toContain(
      'to="/sign-up" className="plp-public-button plp-public-button-small"',
    );
    expect(chromeSource).not.toContain('className="plp-public-nav-login"');
    expect(chromeSource).not.toContain('<Link to="/sign-in">Masuk</Link>');
    expect(source).toContain('to="/sign-in" className="plp-public-button"');
  });

  it("keeps stats as one liquid-glass strip with readable dynamic values", () => {
    expect(source).toContain("stats.map((stat)");
    expect(source).toContain('{ label: "Member App", value: metric(stats?.signedInMembersCount) }');
    expect(styles).toContain("backdrop-filter: blur(18px) saturate(125%);");
    expect(styles).toContain("-webkit-backdrop-filter: blur(18px) saturate(125%);");
    expect(styles).toContain(".plp-public .plp-hero-bottom::before");
  });

  it("keeps the closing CTA image-led and public-only", () => {
    expect(source).toContain("plp-cta-background");
    expect(source).toContain("plp-cta-overlay");
    expect(styles).toContain(".plp-public .plp-public-button");
    expect(styles).toContain(".plp-public-cta");
  });

  it("keeps brand placeholders as official logo assets in public product surfaces", () => {
    expect(source).toContain('src="/plp-logo.png"');
    expect(source).toContain("plp-service-community-media");
    expect(source).toContain("plp-app-mini-history");
    expect(source).not.toContain("plp-service-community-mark");
    expect(source).not.toContain('<span className="plp-app-avatar">PLP</span>');
    expect(source).not.toContain('<div className="plp-cta-mark" aria-hidden="true">');
  });

  it("uses one image-led CTA action and admin-controlled visual sources", () => {
    expect(source).toContain("<FinalCta asset={assetMap.hero_visual}");
    expect(source).toContain("plp-cta-background");
    expect(source).toContain('to="/sign-in" className="plp-public-button"');
    expect(source).not.toContain(
      'to="/sign-up" className="plp-public-button plp-public-button-light"',
    );
    expect(styles).toContain("aspect-ratio: 2.65 / 1;");
  });

  it("keeps the feature matrix dense and uses restrained utility labels", () => {
    for (const label of [
      'eyebrow="ROOM"',
      'eyebrow="MEMBER"',
      'eyebrow="TOURNAMENT"',
      'eyebrow="HISTORY + PROFILE"',
    ]) {
      expect(source).toContain(label);
    }
    expect(styles).toContain("min-height: 360px;");
    expect(styles).toContain("plp-app-mini-tournament-image");
  });
});
