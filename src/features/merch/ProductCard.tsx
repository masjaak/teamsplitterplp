import { useCallback, useEffect, useRef, useState, type ButtonHTMLAttributes } from "react";
import type { MerchProduct } from "@/data/merch";

const STATUS_LABEL: Record<string, string> = {
  coming_soon: "Coming Soon",
  in_development: "In Development",
  preview: "Preview",
};

const STATUS_STYLE: Record<string, string> = {
  coming_soon: "bg-[var(--landing-blue)]/10 text-[var(--landing-blue)] border-[var(--landing-blue)]/20",
  in_development: "bg-amber-50 text-amber-700 border-amber-100",
  preview: "bg-purple-50 text-purple-700 border-purple-100",
};

const AUTOPLAY_INTERVAL_MS = 5000;

export function ProductCard({ product, onQuickView }: { product: MerchProduct; onQuickView?: (p: MerchProduct) => void }) {
  const [imgFailed, setImgFailed] = useState<Record<number, boolean>>({});
  const [currentImage, setCurrentImage] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const prefersReducedMotion = useRef(false);

  useEffect(() => {
    try {
      prefersReducedMotion.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch {
      // SSR guard
    }
  }, []);

  const imageCount = product.images.length;
  const hasMultiple = imageCount > 1;

  const goTo = useCallback((index: number) => {
    setCurrentImage(Math.max(0, Math.min(index, imageCount - 1)));
  }, [imageCount]);

  const goNext = useCallback(() => {
    goTo(currentImage + 1 >= imageCount ? 0 : currentImage + 1);
  }, [currentImage, imageCount, goTo]);

  useEffect(() => {
    if (!hasMultiple || isPaused || prefersReducedMotion.current) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }
    timerRef.current = setInterval(goNext, AUTOPLAY_INTERVAL_MS);
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [hasMultiple, isPaused, goNext]);

  const currentImg = product.images[currentImage];
  const showImage = currentImg && !imgFailed[currentImage];

  const handleClick = () => {
    onQuickView?.(product);
  };

  const cardProps: ButtonHTMLAttributes<HTMLButtonElement> = {
    className: "merch-card group flex w-full cursor-pointer flex-col rounded-2xl border border-[var(--line)] bg-white shadow-sm transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-[var(--ring)] focus-visible:outline-offset-2",
    "aria-label": `Lihat ringkasan ${product.name}`,
    type: "button",
    onClick: handleClick,
  };

  return (
    <button {...cardProps}>
      <div
        className="merch-card-img relative aspect-[4/5] overflow-hidden rounded-t-2xl bg-[var(--surface-frame)]"
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        onFocus={() => setIsPaused(true)}
        onBlur={() => setIsPaused(false)}
      >
        {showImage ? (
          <img
            key={currentImage}
            src={currentImg!.src}
            alt={currentImg!.alt}
            className="h-full w-full object-cover transition-opacity duration-500"
            loading="lazy"
            onError={() => setImgFailed((prev) => ({ ...prev, [currentImage]: true }))}
          />
        ) : (
          <div className="merch-card-placeholder flex h-full w-full flex-col items-center justify-center gap-2 bg-[var(--landing-dark)] p-4 text-center">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--landing-blue)]">
              {product.category}
            </span>
            <span className="text-sm font-bold text-white/80">{product.name}</span>
            <span className="text-xs text-white/40">Desain dalam pengembangan</span>
          </div>
        )}
        <span
          className={`absolute right-2 top-2 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-tight ${STATUS_STYLE[product.status] ?? STATUS_STYLE.coming_soon}`}
        >
          {STATUS_LABEL[product.status] ?? product.status}
        </span>
        {hasMultiple && (
          <div className="merch-card-indicators absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-1.5">
            {product.images.map((_, i) => (
              <span
                key={i}
                className={`merch-card-dot block h-1.5 rounded-full transition-all duration-300 ${
                  i === currentImage
                    ? "w-4 bg-white"
                    : "w-1.5 bg-white/50"
                }`}
                aria-hidden="true"
              />
            ))}
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
          {product.category}
        </p>
        <h3 className="text-sm font-bold leading-snug text-[var(--ink)]">{product.name}</h3>
        <p className="line-clamp-2 text-xs leading-relaxed text-[var(--ink-secondary)]">
          {product.shortDescription}
        </p>
        <p className="mt-auto pt-1 text-xs font-medium text-[var(--ink-muted)]">
          {product.priceLabel ?? "Harga akan diumumkan"}
        </p>
        <p className="mt-1 text-[11px] font-semibold text-[var(--landing-blue)]">
          Lihat Ringkasan
        </p>
      </div>
    </button>
  );
}
