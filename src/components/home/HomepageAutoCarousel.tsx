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

// Autoplay rules — Pen CAROUSEL-POLISH-V01.3:
//   hover            → paused while the pointer is inside
//   keyboard focus   → stopped for this page visit
//   manual dot pick  → stopped for this page visit
//   hidden document  → tick skipped
//   reduced motion   → never starts; dot selection jumps without animation
// shortcut: an offscreen (scrolled-away) carousel keeps ticking, add IntersectionObserver if that shows up in profiling.
export function HomepageAutoCarousel<T>({
  slides,
  ariaLabel,
  renderSlide,
  getDotLabel,
  tone,
  intervalMs,
  startDelayMs = 0,
}: {
  slides: T[];
  ariaLabel: string;
  renderSlide: (slide: T, index: number) => ReactNode;
  getDotLabel: (slide: T, index: number) => string;
  tone: "inverse" | "raised";
  intervalMs: number;
  startDelayMs?: number;
}) {
  const [api, setApi] = useState<CarouselApi>();
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isStopped, setIsStopped] = useState(false);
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
    if (!api || isPaused || isStopped || prefersReducedMotion || slides.length < 2) return;
    let timer: number | undefined;
    const start = window.setTimeout(() => {
      timer = window.setInterval(() => {
        if (document.hidden) return;
        const nextIndex = api.selectedScrollSnap() + 1;
        api.scrollTo(nextIndex >= slides.length ? 0 : nextIndex);
      }, intervalMs);
    }, startDelayMs);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(timer);
    };
  }, [api, isPaused, isStopped, prefersReducedMotion, slides.length, intervalMs, startDelayMs]);

  if (slides.length === 0) return null;
  if (slides.length === 1) return <div>{renderSlide(slides[0], 0)}</div>;

  const visibleIndicatorIndices = getVisibleIndicatorIndices(slides.length, activeIndex);

  return (
    <div
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onKeyUp={(event) => event.key === "Tab" && setIsStopped(true)}
    >
      <Carousel setApi={setApi} opts={{ align: "start", loop: true }} aria-label={ariaLabel}>
        <CarouselContent className="ml-0">
          {slides.map((slide, index) => (
            <CarouselItem key={index} className="pl-0">
              {renderSlide(slide, index)}
            </CarouselItem>
          ))}
        </CarouselContent>
      </Carousel>
      <div
        className="plp-m-pager"
        data-tone={tone}
        aria-label={`${ariaLabel} selector`}
        data-home-carousel-dots="true"
      >
        {visibleIndicatorIndices.map((index) => {
          const isActive = index === activeIndex;
          return (
            <button
              key={index}
              type="button"
              aria-label={getDotLabel(slides[index], index)}
              aria-pressed={isActive}
              data-home-carousel-indicator={isActive ? "active" : "inactive"}
              onClick={() => {
                setIsStopped(true);
                api?.scrollTo(index, prefersReducedMotion);
              }}
            >
              <span aria-hidden />
            </button>
          );
        })}
      </div>
    </div>
  );
}
