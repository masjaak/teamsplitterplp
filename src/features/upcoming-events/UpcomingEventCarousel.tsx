import { useEffect, useRef, useState } from "react";
import { ChevronRight, Image as ImageIcon, X } from "lucide-react";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  type CarouselApi,
} from "@/components/ui/carousel";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@/components/ui/drawer";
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
  imageUrl: string | null;
  mobileImageUrl?: string | null;
  sortOrder: number;
};

function slideTitle(slide: PublicUpcomingEventSlide): string {
  return typeof slide.label === "string" && slide.label.trim() ? slide.label.trim() : "Upcoming Event";
}

function slideSummary(slide: PublicUpcomingEventSlide): string {
  return slide.caption?.trim() || slide.description?.trim() || "Detail event akan diumumkan segera.";
}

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
  const hasImage = Boolean(slide.imageUrl) && !imageFailed;
  const title = slideTitle(slide);
  return (
    <article className="upcoming-carousel-slide" data-tone={index % 2 === 0 ? "warm" : "prestige"}>
      {hasImage && shouldLoad ? (
        <picture>
          {slide.mobileImageUrl ? (
            <source media="(max-width: 767px)" srcSet={slide.mobileImageUrl} />
          ) : null}
          <img
            src={slide.imageUrl ?? undefined}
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
        <span className="upcoming-carousel-chip upcoming-liquid-pill">Upcoming Event</span>
        <h2>{title}</h2>
        <p className="upcoming-carousel-subtitle">{slideSummary(slide)}</p>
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
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [imageLoadState, setImageLoadState] = useState(() => initialUpcomingImageLoadState(1));
  const detailTriggerRef = useRef<HTMLButtonElement>(null);
  const safeSlides = slides ?? [];
  const activeSlide = safeSlides[activeIndex] ?? safeSlides[0];

  useEffect(() => {
    setActiveIndex((index) => Math.min(index, Math.max(safeSlides.length - 1, 0)));
  }, [safeSlides.length]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setPrefersReducedMotion(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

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
    if (!api || isPaused || prefersReducedMotion || safeSlides.length < 2) return;
    const timer = window.setInterval(() => {
      const nextIndex = api.selectedScrollSnap() + 1;
      api.scrollTo(nextIndex >= safeSlides.length ? 0 : nextIndex);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [api, isPaused, prefersReducedMotion, safeSlides.length]);

  if (loading) {
    return <div className="upcoming-carousel-placeholder upcoming-carousel-placeholder-loading" />;
  }
  if (safeSlides.length === 0) return null;

  function setDrawerOpen(open: boolean) {
    setDetailOpen(open);
    setIsPaused(open);
    if (!open && typeof window !== "undefined") {
      window.requestAnimationFrame(() => detailTriggerRef.current?.focus());
    }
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
      {safeSlides.length === 1 ? (
        <UpcomingEventSlideCard slide={safeSlides[0]} index={0} shouldLoad />
      ) : (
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
                  shouldLoad={imageLoadState.loadedIndexes.includes(index)}
                />
              </CarouselItem>
            ))}
          </CarouselContent>
        </Carousel>
      )}

      <div className="upcoming-mobile-content">
        <span className="upcoming-liquid-pill">Upcoming Event</span>
        <h3>{slideTitle(activeSlide)}</h3>
        <p>{slideSummary(activeSlide)}</p>
        <button
          ref={detailTriggerRef}
          type="button"
          className="upcoming-mobile-cta"
          aria-label={`Lihat detail ${slideTitle(activeSlide)}`}
          onClick={() => setDrawerOpen(true)}
        >
          <span>Lihat Detail</span>
          <ChevronRight className="upcoming-mobile-chevron" aria-hidden="true" />
        </button>
      </div>

      {safeSlides.length > 1 ? (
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
      ) : null}

      <Drawer open={detailOpen} onOpenChange={setDrawerOpen}>
        <DrawerContent
          role="dialog"
          aria-modal="true"
          aria-labelledby="upcoming-mobile-detail-title"
          aria-describedby="upcoming-mobile-detail-description"
          className="upcoming-mobile-sheet max-h-[85dvh] border-0 bg-[var(--surface)]"
        >
          <div className="max-h-[85dvh] overflow-y-auto px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="eyebrow">Upcoming Event</p>
                <DrawerTitle id="upcoming-mobile-detail-title" className="mt-2 text-xl text-[var(--ink)]">
                  {slideTitle(activeSlide)}
                </DrawerTitle>
              </div>
              <button
                type="button"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-frame)] hover:text-[var(--ink)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                aria-label="Tutup detail event"
                onClick={() => setDrawerOpen(false)}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            {activeSlide.caption ? (
              <p className="mt-3 text-sm font-semibold leading-6 text-[var(--ink-secondary)]">
                {activeSlide.caption}
              </p>
            ) : null}
            <DrawerDescription
              id="upcoming-mobile-detail-description"
              className="mt-4 text-sm leading-6 text-[var(--ink-secondary)]"
            >
              {activeSlide.description || "Detail event akan diumumkan segera."}
            </DrawerDescription>
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  );
}
