import { useEffect, useState } from "react";
import { Image as ImageIcon } from "lucide-react";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  type CarouselApi,
} from "@/components/ui/carousel";
import {
  initialUpcomingImageLoadState,
  transitionUpcomingImageLoad,
} from "./upcomingImageLoading";

export type PublicUpcomingEventSlide = {
  id: string;
  slideKey: string;
  label: string;
  description: string;
  altText: string;
  caption: string | null;
  imageUrl: string;
  webUrl?: string;
  mobileImageUrl?: string | null;
  mobileWebUrl?: string | null;
  sortOrder: number;
};

function UpcomingEventSlideCard({
  slide,
  index,
  shouldLoad,
}: {
  slide: PublicUpcomingEventSlide;
  index: number;
  shouldLoad: boolean;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const desktopUrl = slide.webUrl || slide.imageUrl;
  const mobileUrl = slide.mobileWebUrl || slide.mobileImageUrl || desktopUrl;
  const hasImage = Boolean(desktopUrl) && !imageFailed;
  return (
    <article className="upcoming-carousel-slide" data-tone={index % 2 === 0 ? "warm" : "prestige"}>
      {hasImage && shouldLoad ? (
        <picture>
          {mobileUrl && mobileUrl !== desktopUrl && (
            <source media="(max-width: 640px)" srcSet={mobileUrl} />
          )}
          <img
            src={desktopUrl}
            alt={slide.altText}
            className="upcoming-carousel-image"
            loading={index === 0 ? "eager" : "lazy"}
            onError={() => setImageFailed(true)}
          />
        </picture>
      ) : shouldLoad ? (
        <div className="upcoming-carousel-placeholder">
          <div className="upcoming-carousel-placeholder-badge">
            <ImageIcon className="h-5 w-5" />
            <span>Banner tidak tersedia</span>
          </div>
        </div>
      ) : (
        <div
          className="upcoming-carousel-placeholder upcoming-carousel-placeholder-loading"
          aria-hidden="true"
        />
      )}
      <div className="upcoming-carousel-overlay" />
      <div className="upcoming-carousel-copy">
        <span className="upcoming-carousel-chip">Upcoming Event</span>
        <h2>{slide.label}</h2>
        {slide.caption ? <p className="upcoming-carousel-subtitle">{slide.caption}</p> : null}
        {slide.description ? (
          <p className="upcoming-carousel-description">{slide.description}</p>
        ) : null}
      </div>
    </article>
  );
}

export function UpcomingEventCarousel({
  slides,
  loading = false,
}: {
  slides: PublicUpcomingEventSlide[];
  loading?: boolean;
}) {
  const [api, setApi] = useState<CarouselApi>();
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [imageLoadState, setImageLoadState] = useState(() => initialUpcomingImageLoadState(1));
  const safeSlides = slides ?? [];

  useEffect(() => {
    if (!api) return;
    const syncSelected = () => {
      const index = api.selectedScrollSnap();
      setActiveIndex(index);
      setImageLoadState((state) =>
        transitionUpcomingImageLoad(state, {
          type: "slide_selected",
          index,
          slideCount: safeSlides.length,
        }),
      );
    };
    syncSelected();
    api.on("select", syncSelected);
    api.on("reInit", syncSelected);
    return () => {
      api.off("select", syncSelected);
      api.off("reInit", syncSelected);
    };
  }, [api, safeSlides.length]);

  useEffect(() => {
    if (!api || isPaused || safeSlides.length < 2) return;
    const timer = window.setInterval(() => {
      const nextIndex = api.selectedScrollSnap() + 1;
      api.scrollTo(nextIndex >= safeSlides.length ? 0 : nextIndex);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [api, isPaused, safeSlides.length]);

  if (loading) {
    return <div className="upcoming-carousel-placeholder upcoming-carousel-placeholder-loading" />;
  }
  if (safeSlides.length === 0) return null;
  if (safeSlides.length === 1) {
    return (
      <div className="upcoming-carousel-wrap">
        <UpcomingEventSlideCard slide={safeSlides[0]} index={0} shouldLoad />
      </div>
    );
  }

  return (
    <div
      className="upcoming-carousel-wrap"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsPaused(false);
      }}
    >
      <Carousel
        setApi={setApi}
        opts={{ align: "start", loop: true }}
        className="upcoming-carousel"
        aria-label="Upcoming event carousel"
      >
        <CarouselContent className="ml-0">
          {safeSlides.map((slide, index) => (
            <CarouselItem key={slide.id} className="pl-0">
              <UpcomingEventSlideCard
                slide={slide}
                index={index}
                shouldLoad={
                  imageLoadState.loadedIndexes.includes(index) ||
                  index === (activeIndex + 1) % safeSlides.length
                }
              />
            </CarouselItem>
          ))}
        </CarouselContent>
      </Carousel>
      <div className="upcoming-carousel-dots" aria-label="Slide selector">
        {safeSlides.map((slide, index) => (
          <button
            key={slide.id}
            type="button"
            aria-label={`Tampilkan slide ${slide.label}`}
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
