import { useState, type ButtonHTMLAttributes } from "react";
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

export function ProductCard({ product, onQuickView }: { product: MerchProduct; onQuickView?: (p: MerchProduct) => void }) {
  const [imgFailed, setImgFailed] = useState(false);
  const mainImage = product.images[0];

  const handleClick = () => {
    onQuickView?.(product);
  };

  const sharedClasses = "merch-card group flex w-full flex-col rounded-2xl border border-[var(--line)] bg-white shadow-sm transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-[var(--ring)] focus-visible:outline-offset-2";
  const cardProps: ButtonHTMLAttributes<HTMLButtonElement> = {
    className: `${sharedClasses} cursor-pointer text-left`,
    "aria-label": `Lihat ringkasan ${product.name}`,
    type: "button",
    onClick: handleClick,
  };

  return (
    <button {...cardProps}>
      <div className="merch-card-img relative aspect-[4/5] overflow-hidden rounded-t-2xl bg-[var(--surface-frame)]">
        {mainImage && !imgFailed ? (
          <img
            src={mainImage.src}
            alt={mainImage.alt}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            loading="lazy"
            onError={() => setImgFailed(true)}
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
