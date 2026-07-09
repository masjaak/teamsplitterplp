import { Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { ChevronRight } from "lucide-react";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import {
  buildLandingAssetMap,
  type LandingImageAsset,
} from "@/features/landing/landingAssetUtils";
import { PUBLIC_MARKETING_NAV_ITEMS } from "@/features/landing/publicNav";
import { UpcomingEventCarousel } from "./UpcomingEventCarousel";
import {
  UPCOMING_EVENT_ITEMS,
  UPCOMING_EVENT_PAGE_INTRO,
  UPCOMING_EVENT_PAGE_TITLE,
} from "./upcomingEventContent";

export function UpcomingEventPage() {
  return (
    <RouteErrorBoundary fallback={<UpcomingEventPageContent />}>
      <UpcomingEventPageWithQueries />
    </RouteErrorBoundary>
  );
}

function UpcomingEventPageWithQueries() {
  const assets = useQuery(anyApi.landingAssets.listPublic, {}) as LandingImageAsset[] | undefined;
  return <UpcomingEventPageContent assets={assets} />;
}

export function UpcomingEventPageContent({
  assets,
}: {
  assets?: LandingImageAsset[];
}) {
  const assetMap = useMemo(() => buildLandingAssetMap(assets), [assets]);
  const assetsLoading = assets === undefined;

  return (
    <main className="upcoming-page">
      <div className="upcoming-page-shell">
        <header className="upcoming-page-nav" aria-label="Navigasi public">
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

        <section className="upcoming-hero-card">
          <div className="upcoming-hero-copy">
            <div className="upcoming-hero-marker">
              <span>UE</span>
              <b>Upcoming Event</b>
            </div>
            <p className="upcoming-hero-kicker">Public Event Showcase</p>
            <h1>{UPCOMING_EVENT_PAGE_TITLE}</h1>
            <p>{UPCOMING_EVENT_PAGE_INTRO}</p>
          </div>

          <UpcomingEventCarousel
            events={UPCOMING_EVENT_ITEMS}
            assetMap={assetMap}
            loading={assetsLoading}
          />
        </section>

        <section className="upcoming-detail-section" aria-labelledby="upcoming-detail-title">
          <div className="upcoming-detail-heading">
            <p className="upcoming-hero-kicker">Detail Event</p>
            <h2 id="upcoming-detail-title">DUA MATCH SPESIAL DENGAN KARAKTER YANG BERBEDA.</h2>
            <p>
              Satu event dibuat untuk hiburan komunitas yang hangat. Satu lagi untuk gengsi antar
              juara. Keduanya disiapkan sebagai momen besar berikutnya di panggung PLP.
            </p>
          </div>

          <div className="upcoming-detail-grid">
            {UPCOMING_EVENT_ITEMS.map((event) => (
              <article
                key={event.id}
                id={event.detailAnchorId}
                className="upcoming-detail-card"
                data-tone={event.tone}
              >
                <div className="upcoming-detail-card-top">
                  <span className="upcoming-detail-badge">{event.badge}</span>
                  <h3>{event.title}</h3>
                  <p className="upcoming-detail-subtitle">{event.subtitle}</p>
                </div>

                <p className="upcoming-detail-description">{event.description}</p>

                <ul className="upcoming-detail-highlights" aria-label={`Highlight ${event.title}`}>
                  {event.highlights.map((highlight) => (
                    <li key={highlight}>{highlight}</li>
                  ))}
                </ul>

                <div className="upcoming-detail-actions">
                  <Link to="/turnamen" className="upcoming-detail-cta">
                    {event.ctaLabel}
                    <ChevronRight className="h-4 w-4" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
