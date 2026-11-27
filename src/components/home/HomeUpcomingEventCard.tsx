import { Link } from "@tanstack/react-router";
import { isExternalHomepageHref } from "@/lib/homepage-slides";
import type { HomeUpcomingEventSlide } from "./homeTypes";
import { HomepageSlideMedia } from "./HomeCarouselMedia";

// Pen wccE4 "PLP / Carousel / Upcoming Events": 16:9 poster (contain) on the
// inverse surface, then label, title, description and the action row.
export function HomeUpcomingEventCard({ slide }: { slide: HomeUpcomingEventSlide }) {
  const title = slide.title.trim() || "Upcoming Event";
  const description = slide.subtitle?.trim();

  return (
    <article className="plp-m-slide" data-home-upcoming-card="memberHome">
      <div className="plp-m-slide-media">
        <HomepageSlideMedia
          imageUrl={slide.desktopImageUrl}
          mobileImageUrl={slide.mobileImageUrl ?? null}
          alt={title}
          fallbackLabel={title}
          kind="event"
        />
      </div>
      <div className="plp-m-slide-body">
        <p className="plp-m-slide-label">UPCOMING EVENTS</p>
        <h2 className="plp-m-slide-title">{title}</h2>
        {description && <p className="plp-m-slide-text">{description}</p>}
        <EventAction title={title} href={slide.actionUrl} />
      </div>
    </article>
  );
}

function EventAction({ title, href }: { title: string; href: string | null }) {
  // Pen h0VdS: without a verified URL the action stays visible but disabled.
  if (!href) {
    return (
      <button type="button" className="plp-m-btn plp-m-btn--fixed" disabled>
        Detail belum tersedia
      </button>
    );
  }
  const className = "plp-m-btn plp-m-btn--accent plp-m-btn--fixed";
  if (isExternalHomepageHref(href)) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
        aria-label={`Lihat detail ${title}`}
      >
        Lihat detail
      </a>
    );
  }
  return (
    <Link to={href} className={className} aria-label={`Lihat detail ${title}`}>
      Lihat detail
    </Link>
  );
}
