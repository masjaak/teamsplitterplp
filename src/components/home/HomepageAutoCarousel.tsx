import { useEffect, useState, type ReactNode } from "react";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  type CarouselApi,
} from "../ui/carousel";

export function HomepageAutoCarousel<T>({
  slides,
  ariaLabel,
  renderSlide,
  getDotLabel,
}: {
  slides: T[];
  ariaLabel: string;
  renderSlide: (slide: T, index: number) => ReactNode;
  getDotLabel: (slide: T, index: number) => string;
}) {
  const [api, setApi] = useState<CarouselApi>();
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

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

  if (slides.length === 0) return null;

  if (slides.length === 1) {
    return <div>{renderSlide(slides[0], 0)}</div>;
  }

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
      </Carousel>

      <div
        className="mt-3 flex items-center justify-center gap-2"
        aria-label={`${ariaLabel} selector`}
        data-home-carousel-dots="true"
      >
        {slides.map((slide, index) => (
          <button
            key={index}
            type="button"
            aria-label={getDotLabel(slide, index)}
            aria-pressed={index === activeIndex}
            data-active={index === activeIndex ? "true" : "false"}
            className={
              "h-2.5 rounded-full border-0 transition-all " +
              (index === activeIndex
                ? "w-8 bg-[var(--ink)]"
                : "w-2.5 bg-[var(--line-strong)]")
            }
            onClick={() => api?.scrollTo(index)}
          />
        ))}
      </div>
    </div>
  );
}
