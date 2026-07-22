import { Link } from "@tanstack/react-router";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ChevronLeft, ChevronRight, Minus, Plus } from "lucide-react";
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
  price?: number;
  priceLabel?: string | null;
  images?: Array<{ src: string; alt: string }>;
  coverUrl?: string;
  coverAlt?: string;
  sizes?: string[];
  sizeGuide?: string | null;
  materials?: string | null;
  careInstructions?: string | null;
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

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

const QUANTITY_MIN = 1;
const QUANTITY_MAX = 10;

export function MerchQuickViewModal({ product, open, onOpenChange }: MerchQuickViewModalProps) {
  const [imgFailed, setImgFailed] = useState<Record<number, boolean>>({});
  const [selectedImage, setSelectedImage] = useState(0);
  const [selectedSize, setSelectedSize] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(QUANTITY_MIN);

  useEffect(() => {
    if (open) {
      setSelectedImage(0);
      setImgFailed({});
      setSelectedSize(null);
      setQuantity(QUANTITY_MIN);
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
  const sizes = normalized.sizes ?? [];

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
  const numericPrice = normalized.price;
  const showEstimate = numericPrice !== undefined && numericPrice > 0;

  const decQuantity = () => setQuantity((q) => Math.max(QUANTITY_MIN, q - 1));
  const incQuantity = () => setQuantity((q) => Math.min(QUANTITY_MAX, q + 1));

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

            {/* Size Selector */}
            <div className="merch-quick-view-detail-row">
              <span className="merch-quick-view-detail-label">Ukuran</span>
              {sizes.length > 0 ? (
                <div className="merch-quick-view-sizes">
                  {sizes.map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setSelectedSize(size)}
                      className={`merch-quick-view-size ${selectedSize === size ? "selected" : ""}`}
                      aria-pressed={selectedSize === size}
                      aria-label={`Ukuran ${size}`}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              ) : (
                <span className="merch-quick-view-detail-value text-xs text-[var(--ink-muted)]">
                  Informasi ukuran segera tersedia
                </span>
              )}
              <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                Pilihan ukuran ini belum mengirim pesanan.
              </p>
            </div>

            {/* Quantity Selector */}
            <div className="merch-quick-view-detail-row">
              <span className="merch-quick-view-detail-label">Jumlah</span>
              <div className="merch-quick-view-quantity">
                <button
                  type="button"
                  onClick={decQuantity}
                  disabled={quantity <= QUANTITY_MIN}
                  className="merch-quick-view-qty-btn"
                  aria-label="Kurangi jumlah"
                >
                  <Minus className="h-4 w-4" aria-hidden />
                </button>
                <span className="merch-quick-view-qty-value" aria-live="polite">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={incQuantity}
                  disabled={quantity >= QUANTITY_MAX}
                  className="merch-quick-view-qty-btn"
                  aria-label="Tambah jumlah"
                >
                  <Plus className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </div>

            {/* Estimate */}
            {showEstimate && (
              <div className="merch-quick-view-detail-row">
                <span className="merch-quick-view-detail-label">Estimasi</span>
                <div>
                  <span className="merch-quick-view-detail-value">
                    {formatCurrency(numericPrice! * quantity)}
                  </span>
                  <p className="text-[11px] text-[var(--ink-muted)]">
                    Belum termasuk proses pemesanan dan pembayaran.
                  </p>
                </div>
              </div>
            )}

            {normalized.materials && (
              <div className="merch-quick-view-detail-row">
                <span className="merch-quick-view-detail-label">Bahan</span>
                <span className="merch-quick-view-detail-value">{normalized.materials}</span>
              </div>
            )}

            {normalized.careInstructions && (
              <div className="merch-quick-view-detail-row">
                <span className="merch-quick-view-detail-label">Perawatan</span>
                <span className="merch-quick-view-detail-value">{normalized.careInstructions}</span>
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

            <div className="merch-quick-view-cta" aria-disabled="true">
              <button
                type="button"
                disabled
                className="merch-quick-view-cta-btn"
                aria-label="Pemesanan Belum Dibuka"
              >
                Pemesanan Belum Dibuka
              </button>
              <p className="merch-quick-view-cta-note">
                Pemesanan melalui akun Pak Login Pak akan tersedia pada fase berikutnya.
              </p>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
