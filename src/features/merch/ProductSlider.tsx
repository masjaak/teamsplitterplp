import { useRef, useCallback } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { MerchProduct } from "@/data/merch";
import { ProductCard } from "./ProductCard";

export function ProductSlider({ products, onQuickView }: { products: MerchProduct[]; onQuickView?: (p: MerchProduct) => void }) {
  const scrollRef = useRef<HTMLDivElement>(null);

  if (products.length === 0) return null;

  const scroll = useCallback((direction: "left" | "right") => {
    const el = scrollRef.current;
    if (!el) return;
    const scrollAmount = el.clientWidth * 0.6;
    el.scrollBy({
      left: direction === "left" ? -scrollAmount : scrollAmount,
      behavior: "smooth",
    });
  }, []);

  const hasMultiple = products.length > 1;

  return (
    <div className="merch-slider-wrap">
      {hasMultiple && (
        <div className="merch-slider-header">
          <div className="merch-slider-arrows">
            <button
              type="button"
              onClick={() => scroll("left")}
              className="merch-slider-arrow-btn"
              aria-label="Previous products"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => scroll("right")}
              className="merch-slider-arrow-btn"
              aria-label="Next products"
            >
              <ChevronRight className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>
      )}
      <div
        ref={scrollRef}
        className="merch-slider -mx-4 flex gap-4 overflow-x-auto px-4 pb-2 scroll-smooth"
        role="region"
        aria-label="Product showcase carousel"
        aria-roledescription="carousel"
      >
        {products.map((product, index) => (
          <div
            key={product.id}
            className="merch-slide min-w-0 shrink-0"
            role="group"
            aria-roledescription="slide"
            aria-label={`${product.name}, slide ${index + 1} of ${products.length}`}
          >
            <ProductCard product={product} onQuickView={onQuickView} />
          </div>
        ))}
      </div>
    </div>
  );
}
