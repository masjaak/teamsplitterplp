import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { isExternalHomepageHref } from "@/lib/homepage-slides";
import type { HomeUpcomingEventSlide } from "./homeTypes";
import { HomepageSlideMedia } from "./HomeCarouselMedia";

export function HomeUpcomingEventCard({ slide }: { slide: HomeUpcomingEventSlide }) {
  const title = slide.title.trim() || "Upcoming Event";

  return (
    <article
      className="plp-home-upcoming-card overflow-hidden rounded-[24px] border border-[var(--line)] bg-[var(--surface)] shadow-[0_8px_20px_rgba(15,23,42,0.08)] sm:rounded-[26px]"
      data-home-upcoming-card="memberHome"
    >
      <div
        className="relative aspect-[16/9] w-full overflow-hidden bg-[#132537]"
        data-home-event-media="true"
      >
        <HomepageSlideMedia
          imageUrl={slide.desktopImageUrl}
          mobileImageUrl={slide.mobileImageUrl ?? null}
          alt={title}
          fallbackLabel={title}
          kind="event"
        />
      </div>
      <HomeUpcomingEventTitleRow title={title} href={slide.actionUrl} />
    </article>
  );
}

function HomeUpcomingEventTitleRow({ title, href }: { title: string; href: string | null }) {
  const className =
    "flex h-12 min-w-0 items-center gap-3 px-4 text-left text-[15px] font-semibold text-[var(--ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--action)] sm:text-base";
  const content = (
    <>
      <span className="truncate min-w-0 flex-1">{title}</span>
      <ChevronRight
        className="h-4 w-4 shrink-0 text-[var(--ink-muted)]"
        aria-hidden="true"
        data-home-event-chevron="true"
      />
    </>
  );

  if (!href) {
    return (
      <div
        className="flex h-12 min-w-0 items-center px-4 text-[15px] font-semibold text-[var(--ink)] sm:text-base"
        data-home-event-title-row="informational"
      >
        <span className="truncate min-w-0 flex-1">{title}</span>
      </div>
    );
  }

  if (isExternalHomepageHref(href)) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
        aria-label={`Buka ${title}`}
        data-home-event-title-row="action"
      >
        {content}
      </a>
    );
  }

  return (
    <Link
      to={href}
      className={className}
      aria-label={`Buka ${title}`}
      data-home-event-title-row="action"
    >
      {content}
    </Link>
  );
}
