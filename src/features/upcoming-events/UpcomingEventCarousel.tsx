import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Image as ImageIcon } from "lucide-react";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  type CarouselApi,
} from "@/components/ui/carousel";
import {
  getLandingAssetImages,
  type LandingImageAsset,
} from "@/features/landing/landingAssetUtils";
import { type UpcomingEventItem } from "./upcomingEventContent";

export function UpcomingEventCarousel({
  events,
  assetMap,
  loading = false,
}: {
  events: UpcomingEventItem[];
  assetMap: Record<string, LandingImageAsset>;
  loading?: boolean;
}) {
  const [api, setApi] = useState<CarouselApi>();
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const slides = useMemo(
    () =>
      events.map((event) => {
        const asset = assetMap[event.bannerSlotKey];
        const image = getLandingAssetImages(asset)[0];
        return { event, image };
      }),
    [assetMap, events],
  );

  useEffect(() => {
    if (!api) return;
    const syncSelected = () => setActiveIndex(api.selectedScrollSnap());
    syncSelected();
    api.on("select", syncSelected);
    api.on("reInit", syncSelected);
    return () => {
      api.off("select", syncSelected);
      api.off("reInit", syncSelected);
    };
  }, [api]);

  useEffect(() => {
    if (!api || isPaused || slides.length < 2) return;
    const timer = window.setInterval(() => {
      const nextIndex = api.selectedScrollSnap() + 1;
      api.scrollTo(nextIndex >= slides.length ? 0 : nextIndex);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [api, isPaused, slides.length]);

  function scrollToDetail(anchorId: string) {
    if (typeof document === "undefined") return;
    document.getElementById(anchorId)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div
      className="upcoming-carousel-wrap"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setIsPaused(false);
        }
      }}
    >
      <Carousel
        setApi={setApi}
        opts={{ align: "start", loop: true }}
        className="upcoming-carousel"
        aria-label="Upcoming event carousel"
      >
        <CarouselContent className="ml-0">
          {slides.map(({ event, image }) => (
            <CarouselItem key={event.id} className="pl-0">
              <article className="upcoming-carousel-slide" data-tone={event.tone}>
                {image?.imageUrl ? (
                  <img
                    src={image.imageUrl}
                    alt={image.altText || event.bannerFallbackLabel}
                    className="upcoming-carousel-image"
                    loading="eager"
                  />
                ) : loading ? (
                  <div className="upcoming-carousel-placeholder upcoming-carousel-placeholder-loading" />
                ) : (
                  <div className="upcoming-carousel-placeholder">
                    <div className="upcoming-carousel-placeholder-badge">
                      <ImageIcon className="h-5 w-5" />
                      <span>{event.bannerFallbackLabel}</span>
                    </div>
                  </div>
                )}
                <div className="upcoming-carousel-overlay" />
                <div className="upcoming-carousel-copy">
                  <span className="upcoming-carousel-chip">{event.badge}</span>
                  <h2>{event.title}</h2>
                  <p className="upcoming-carousel-subtitle">{event.subtitle}</p>
                  <p className="upcoming-carousel-description">{event.shortCopy}</p>
                  <button
                    type="button"
                    className="upcoming-carousel-cta"
                    onClick={() => scrollToDetail(event.detailAnchorId)}
                  >
                    Lihat Detail
                    <ArrowUpRight className="h-4 w-4" />
                  </button>
                </div>
              </article>
            </CarouselItem>
          ))}
        </CarouselContent>
      </Carousel>

      <div className="upcoming-carousel-dots" aria-label="Slide selector">
        {slides.map(({ event }, index) => (
          <button
            key={event.id}
            type="button"
            aria-label={`Tampilkan slide ${event.title}`}
            aria-pressed={index === activeIndex}
            className="upcoming-carousel-dot"
            data-active={index === activeIndex ? "true" : "false"}
            onClick={() => api?.scrollTo(index)}
          />
        ))}
      </div>
    </div>
  );
}
