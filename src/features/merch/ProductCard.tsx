import { Link } from "@tanstack/react-router";
import { useState } from "react";
import type { MerchProduct } from "@/data/merch";
import { ImageIcon } from "lucide-react";

const STATUS_LABEL: Record<string, string> = {
  coming_soon: "Coming Soon",
  in_development: "In Development",
  preview: "Preview",
};

const STATUS_STYLE: Record<string, string> = {
  coming_soon: "bg-[var(--warning)]/10 text-[var(--warning)] border-[var(--warning)]/20",
  in_development: "bg-blue-50 text-blue-700 border-blue-100",
  preview: "bg-purple-50 text-purple-700 border-purple-100",
};

export function ProductCard({ product }: { product: MerchProduct }) {
  const [imgFailed, setImgFailed] = useState(false);
  const mainImage = product.images[0];

  return (
    <Link
      to="/merch/$slug"
      params={{ slug: product.slug }}
      className="group flex w-full flex-col rounded-2xl border border-[var(--line)] bg-white shadow-sm transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-[var(--ring)] focus-visible:outline-offset-2"
      aria-label={`Lihat detail ${product.name}`}
    >
      <div className="relative aspect-[4/5] overflow-hidden rounded-t-2xl bg-[var(--surface-frame)]">
        {mainImage && !imgFailed ? (
          <img
            src={mainImage.src}
            alt={mainImage.alt}
            className="h-full w-full object-contain p-4 transition-transform duration-300 group-hover:scale-105"
            loading="lazy"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-[var(--ink-muted)]">
            <ImageIcon className="h-8 w-8" aria-hidden />
            <span className="text-xs">Visual produk segera hadir</span>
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
      </div>
    </Link>
  );
}
