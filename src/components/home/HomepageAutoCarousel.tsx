import { useEffect, useState, type ReactNode } from "react";
import { Carousel, CarouselContent, CarouselItem, type CarouselApi } from "../ui/carousel";

export function getVisibleIndicatorIndices(slideCount: number, activeIndex: number) {
  const count = Math.max(0, Math.floor(slideCount));
  if (count <= 1) return [];
  if (count <= 3) return Array.from({ length: count }, (_, index) => index);

  const safeActiveIndex = Math.min(Math.max(0, activeIndex), count - 1);
  const windowStart = Math.min(Math.max(0, safeActiveIndex - 1), count - 3);
  return [windowStart, windowStart + 1, windowStart + 2];
}

export function HomepageAutoCarousel<T>({
  slides,
  ariaLabel,
  renderSlide,
  getDotLabel,
  indicatorVariant = "default",
}: {
  slides: T[];
  ariaLabel: string;
  renderSlide: (slide: T, index: number) => ReactNode;
  getDotLabel: (slide: T, index: number) => string;
  indicatorVariant?: "default" | "memberHomeEvent";
}) {
  const [api, setApi] = useState<CarouselApi>();
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setPrefersReducedMotion(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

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
    if (!api || isPaused || prefersReducedMotion || slides.length < 2) return;
    const timer = window.setInterval(() => {
      const nextIndex = api.selectedScrollSnap() + 1;
      api.scrollTo(nextIndex >= slides.length ? 0 : nextIndex);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [api, isPaused, prefersReducedMotion, slides.length]);

  if (slides.length === 0) return null;

  if (slides.length === 1) {
    return <div>{renderSlide(slides[0], 0)}</div>;
  }

  const visibleIndicatorIndices = getVisibleIndicatorIndices(slides.length, activeIndex);
  const isMemberHomeEvent = indicatorVariant === "memberHomeEvent";

  return (
    <div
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
        className="w-full"
        aria-label={ariaLabel}
      >
        <CarouselContent className="ml-0">
          {slides.map((slide, index) => (
            <CarouselItem key={index} className="pl-0">
              {renderSlide(slide, index)}
            </CarouselItem>
          ))}
        </CarouselContent>
        <div
          className={
            isMemberHomeEvent
              ? "absolute bottom-[60px] left-1/2 z-30 flex -translate-x-1/2 items-center justify-center"
              : "absolute bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center justify-center gap-1.5 rounded-full bg-black/20 px-2 py-1.5 sm:bottom-4 sm:gap-2 sm:px-2.5"
          }
          aria-label={`${ariaLabel} selector`}
          data-home-carousel-dots="true"
          data-home-carousel-placement={isMemberHomeEvent ? "inside-media" : "inside"}
          data-home-carousel-variant={indicatorVariant}
        >
          {visibleIndicatorIndices.map((index) => {
            const slide = slides[index];
            const isActive = index === activeIndex;
            return (
              <button
                key={index}
                type="button"
                aria-label={`Buka slide ${index + 1}: ${getDotLabel(slide, index)}`}
                aria-pressed={isActive}
                data-active={isActive ? "true" : "false"}
                data-home-carousel-indicator={isActive ? "active" : "inactive"}
                className={
                  isMemberHomeEvent
                    ? "flex h-11 w-11 items-center justify-center rounded-full border-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-transparent"
                    : "h-1.5 rounded-full border-0 transition-[width,opacity,transform,background-color] duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent sm:h-2 " +
                      (isActive
                        ? "w-6 bg-white/95 opacity-100 sm:w-7"
                        : "w-1.5 bg-white/55 opacity-60 hover:opacity-85 sm:w-2")
                }
                onClick={() => api?.scrollTo(index)}
              >
                {isMemberHomeEvent ? (
                  <span
                    className={
                      "h-2 w-2 rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.45)] transition-colors " +
                      (isActive
                        ? "rounded-full bg-[var(--action)]"
                        : "rounded-full bg-white/70")
                    }
                    aria-hidden="true"
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      </Carousel>
    </div>
  );
}
