import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import { MerchQuickViewModal } from "@/features/merch/MerchQuickViewModal";
import type { MerchProduct } from "@/data/merch";
import type { LandingShowcaseProduct } from "@/lib/use-merch";

export function FeaturedMerchProduct({ product }: { product: MerchProduct }) {
  const image = product.images[0];
  return (
    <div className="plp-featured-merch">
      <div className="plp-featured-merch-copy">
        <p className="plp-public-eyebrow">{product.category}</p>
        <h3>{product.name}</h3>
        <p>{product.shortDescription}</p>
        <Link to="/merch" className="plp-public-button">
          Lihat detail <ArrowUpRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
      <div className="plp-featured-merch-image">
        {image ? <img src={image.src} alt={image.alt} /> : <span>PLP merch</span>}
      </div>
    </div>
  );
}

export function LandingMerchShowcase({
  products,
  autoplayEnabled,
  autoplayIntervalMs,
}: {
  products: LandingShowcaseProduct[];
  autoplayEnabled: boolean;
  autoplayIntervalMs: number;
}) {
  const [currentSlide, setCurrentSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState<LandingShowcaseProduct | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const sliderRef = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useRef(false);
  const slideCount = products.length;
  const hasMultiple = slideCount > 1;

  useEffect(() => {
    prefersReducedMotion.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  const shouldAutoplay = autoplayEnabled && hasMultiple && !prefersReducedMotion.current;
  const goTo = useCallback(
    (index: number) => {
      setCurrentSlide(Math.max(0, Math.min(index, slideCount - 1)));
    },
    [slideCount],
  );
  const goNext = useCallback(() => {
    goTo(currentSlide + 1 >= slideCount ? 0 : currentSlide + 1);
  }, [currentSlide, slideCount, goTo]);
  const goPrev = useCallback(() => {
    goTo(currentSlide - 1 < 0 ? slideCount - 1 : currentSlide - 1);
  }, [currentSlide, slideCount, goTo]);

  useEffect(() => {
    if (!shouldAutoplay || isPaused) {
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = null;
      return;
    }
    timerRef.current = setInterval(goNext, autoplayIntervalMs);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      timerRef.current = null;
    };
  }, [shouldAutoplay, isPaused, autoplayIntervalMs, goNext]);

  useEffect(() => {
    const element = sliderRef.current;
    if (!element) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        goPrev();
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        goNext();
      }
    };
    element.addEventListener("keydown", handleKeyDown);
    return () => element.removeEventListener("keydown", handleKeyDown);
  }, [goNext, goPrev]);

  if (products.length === 0) return <div className="plp-merch-empty">Merch belum tersedia.</div>;
  const product = products[currentSlide];

  return (
    <div
      ref={sliderRef}
      className="plp-merch-showcase"
      role="region"
      aria-label="Merchandise Pak Login Pak"
      aria-roledescription="carousel"
      tabIndex={0}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
    >
      <div className="plp-merch-teaser">
        <div className="plp-merch-teaser-copy">
          <p className="plp-public-eyebrow">{product.categoryLabel}</p>
          <h3>{product.name}</h3>
          <p>{product.shortDescription}</p>
          <button
            type="button"
            onClick={() => setQuickViewProduct(product)}
            className="plp-public-button"
          >
            Lihat detail <ArrowUpRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <button
          type="button"
          onClick={() => setQuickViewProduct(product)}
          className="plp-merch-image"
          aria-label={`Lihat detail ${product.name}`}
        >
          {product.coverUrl ? (
            <img src={product.coverUrl} alt={product.coverAlt} />
          ) : (
            <span>Visual merch belum tersedia</span>
          )}
        </button>
      </div>
      <MerchQuickViewModal
        product={quickViewProduct as MerchProduct | null}
        open={quickViewProduct !== null}
        onOpenChange={(open) => {
          if (!open) setQuickViewProduct(null);
        }}
      />
      {hasMultiple ? (
        <div className="plp-merch-controls">
          <button type="button" onClick={goPrev} aria-label="Produk sebelumnya">
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </button>
          <div role="tablist" aria-label="Indikator produk">
            {products.map((item, index) => (
              <button
                key={item.slug}
                type="button"
                role="tab"
                aria-selected={index === currentSlide}
                aria-label={`Produk ${index + 1}: ${item.name}`}
                onClick={() => goTo(index)}
                className={index === currentSlide ? "is-active" : undefined}
              />
            ))}
          </div>
          <button type="button" onClick={goNext} aria-label="Produk berikutnya">
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
        </div>
      ) : null}
    </div>
  );
}
