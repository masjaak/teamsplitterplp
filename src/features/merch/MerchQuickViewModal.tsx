import { Link } from "@tanstack/react-router";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { MerchProduct } from "@/data/merch";

const STATUS_LABEL: Record<string, string> = {
  coming_soon: "Coming Soon",
  in_development: "In Development",
  preview: "Preview",
};

interface QuickViewProduct {
  name: string;
  category: string;
  status: string;
  shortDescription: string;
  description?: string;
  priceLabel?: string | null;
  images?: Array<{ src: string; alt: string }>;
  coverUrl?: string;
  coverAlt?: string;
  materials?: string | null;
  sizes?: string[];
  productionNote?: string | null;
  slug?: string;
}

interface MerchQuickViewModalProps {
  product: MerchProduct | QuickViewProduct | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function normalizeProduct(p: MerchProduct | QuickViewProduct): QuickViewProduct {
  if ("images" in p && p.images && p.images.length > 0) {
    return p as QuickViewProduct;
  }
  const qv = p as QuickViewProduct;
  if (qv.coverUrl) {
    return {
      ...qv,
      images: [{ src: qv.coverUrl, alt: qv.coverAlt ?? qv.name }],
    };
  }
  return qv;
}

function formatPrice(label: string): string {
  const trimmed = label.trim().toLowerCase();
  if (trimmed === "harga akan diumumkan" || trimmed.includes("diumumkan")) return label;
  const match = label.match(/(\d[\d.,]*)/);
  if (!match) return label;
  const num = parseFloat(match[1].replace(/\./g, "").replace(/,/g, "."));
  if (isNaN(num)) return label;
  return label.replace(
    match[1],
    new Intl.NumberFormat("id-ID").format(Math.round(num)),
  );
}

export function MerchQuickViewModal({ product, open, onOpenChange }: MerchQuickViewModalProps) {
  const [imgFailed, setImgFailed] = useState<Record<number, boolean>>({});
  const [selectedImage, setSelectedImage] = useState(0);

  useEffect(() => {
    if (open) {
      setSelectedImage(0);
      setImgFailed({});
    }
  }, [open]);

  if (!product) return null;

  const normalized = normalizeProduct(product);
  const images = normalized.images ?? [];
  const imageCount = images.length;
  const hasMultiple = imageCount > 1;
  const currentImage = images[selectedImage];
  const showImage = currentImage && !imgFailed[selectedImage];
  const productSlug = normalized.slug ?? ("slug" in product ? (product as any).slug : undefined);

  const goTo = useCallback((index: number) => {
    setSelectedImage(Math.max(0, Math.min(index, imageCount - 1)));
  }, [imageCount]);

  const goNext = useCallback(() => {
    goTo(selectedImage + 1 >= imageCount ? 0 : selectedImage + 1);
  }, [selectedImage, imageCount, goTo]);

  const goPrev = useCallback(() => {
    goTo(selectedImage - 1 < 0 ? imageCount - 1 : selectedImage - 1);
  }, [selectedImage, imageCount, goTo]);

  useEffect(() => {
    if (!open || !hasMultiple) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") { e.preventDefault(); goPrev(); }
      if (e.key === "ArrowRight") { e.preventDefault(); goNext(); }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, hasMultiple, goNext, goPrev]);

  const formattedPrice = normalized.priceLabel ? formatPrice(normalized.priceLabel) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="merch-quick-view-content p-0" aria-describedby={undefined}>
        <DialogTitle className="sr-only">{normalized.name}</DialogTitle>
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          className="merch-quick-view-close"
          aria-label="Tutup"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
        <div className="merch-quick-view-grid">
          <div className="merch-quick-view-media">
            {showImage ? (
              <img
                src={currentImage!.src}
                alt={currentImage!.alt}
                onError={() => setImgFailed((prev) => ({ ...prev, [selectedImage]: true }))}
              />
            ) : (
              <div className="merch-quick-view-media-placeholder">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--landing-blue)]">
                  {normalized.category}
                </span>
                <span className="text-sm font-bold text-white/80">{normalized.name}</span>
                <span className="text-xs text-white/40">Desain dalam pengembangan</span>
              </div>
            )}

            {hasMultiple && showImage && (
              <>
                <button
                  type="button"
                  onClick={goPrev}
                  className="merch-quick-view-arrow left"
                  aria-label="Gambar sebelumnya"
                >
                  <ChevronLeft className="h-5 w-5" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  className="merch-quick-view-arrow right"
                  aria-label="Gambar berikutnya"
                >
                  <ChevronRight className="h-5 w-5" aria-hidden />
                </button>
                <div className="merch-quick-view-counter">
                  {selectedImage + 1} / {imageCount}
                </div>
              </>
            )}

            {hasMultiple && (
              <div className="merch-quick-view-thumbs">
                {images.map((img, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => goTo(i)}
                    className={`merch-quick-view-thumb ${i === selectedImage ? "active" : ""}`}
                    aria-label={`Gambar ${i + 1}`}
                  >
                    <img
                      src={img.src}
                      alt=""
                      loading="lazy"
                      onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="merch-quick-view-info">
            <div>
              <p className="merch-quick-view-category">{normalized.category}</p>
              <h3 className="merch-quick-view-name">{normalized.name}</h3>
            </div>

            <span className={`merch-quick-view-status merch-quick-view-status--${normalized.status}`}>
              {STATUS_LABEL[normalized.status] ?? normalized.status}
            </span>

            <p className="merch-quick-view-description">
              {normalized.shortDescription}
            </p>

            {normalized.description && (
              <p className="merch-quick-view-description">
                {normalized.description}
              </p>
            )}

            {formattedPrice && (
              <div className="merch-quick-view-detail-row">
                <span className="merch-quick-view-detail-label">Harga</span>
                <span className="merch-quick-view-detail-value">{formattedPrice}</span>
              </div>
            )}

            {normalized.sizes && normalized.sizes.length > 0 && (
              <div className="merch-quick-view-detail-row">
                <span className="merch-quick-view-detail-label">Ukuran Tersedia</span>
                <span className="merch-quick-view-detail-value">
                  {normalized.sizes.join(", ")}
                </span>
              </div>
            )}

            {normalized.materials && (
              <div className="merch-quick-view-detail-row">
                <span className="merch-quick-view-detail-label">Bahan</span>
                <span className="merch-quick-view-detail-value">{normalized.materials}</span>
              </div>
            )}

            {normalized.productionNote && (
              <div className="merch-quick-view-detail-row">
                <span className="merch-quick-view-detail-label">Catatan Produksi</span>
                <span className="merch-quick-view-detail-value">{normalized.productionNote}</span>
              </div>
            )}

            {productSlug && (
              <Link
                to="/merch/$slug"
                params={{ slug: productSlug }}
                className="merch-quick-view-detail-link"
                onClick={() => onOpenChange(false)}
              >
                Lihat Detail Lengkap
                <ChevronRight className="h-4 w-4" aria-hidden />
              </Link>
            )}

            <div className="merch-quick-view-cta">
              Pemesanan Segera Dibuka
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
