import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Minus, Plus, ShoppingCart } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import type { MerchProduct, MerchVariant } from "@/data/merch";
import { useMerchCart } from "@/lib/use-merch-cart";
import { MerchModalErrorBoundary } from "./MerchModalErrorBoundary";

const STATUS_LABEL: Record<string, string> = {
  coming_soon: "Coming Soon",
  in_development: "In Development",
  preview: "Preview",
};

const QUANTITY_MIN = 1;
const QUANTITY_MAX = 10;

export function MerchQuickViewContent({
  product,
  onOpenChange,
}: {
  product: MerchProduct;
  onOpenChange: (open: boolean) => void;
}) {
  const [imgFailed, setImgFailed] = useState<Record<number, boolean>>({});
  const [selectedImage, setSelectedImage] = useState(0);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(QUANTITY_MIN);
  const cart = useMerchCart();

  useEffect(() => {
    setSelectedImage(0);
    setImgFailed({});
    setSelectedVariantId(null);
    setQuantity(QUANTITY_MIN);
  }, [product]);

  const activeVariants = useMemo(() => {
    if (!product.variants) return [];
    return product.variants
      .filter((v) => v.resolvedPrice !== null)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [product.variants]);

  const selectedVariant = useMemo(() => {
    if (!selectedVariantId) return null;
    return activeVariants.find((v) => v.variantId === selectedVariantId) ?? null;
  }, [activeVariants, selectedVariantId]);

  const resolvedPrice = selectedVariant?.resolvedPrice ?? product.price ?? null;

  const handleAddToCart = useCallback(() => {
    if (!selectedVariant) return;
    if (resolvedPrice === null || resolvedPrice <= 0) return;

    cart.addItem({
      productId: product.slug,
      variantId: selectedVariant.variantId,
      slug: product.slug,
      productNameSnapshot: product.name,
      variantNameSnapshot: selectedVariant.name,
      sizeLabelSnapshot: selectedVariant.sizeLabel,
      colorLabelSnapshot: selectedVariant.colorLabel,
      skuSnapshot: selectedVariant.variantId,
      quantity,
      unitPriceAmountSnapshot: resolvedPrice,
      coverUrlSnapshot: product.images?.[0]?.src ?? "",
    });

    onOpenChange(false);
    toast.success("Produk ditambahkan ke keranjang");
  }, [product, selectedVariant, resolvedPrice, quantity, cart, onOpenChange]);

  const normalized = product;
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
    if (!hasMultiple) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") { e.preventDefault(); goPrev(); }
      if (e.key === "ArrowRight") { e.preventDefault(); goNext(); }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [hasMultiple, goNext, goPrev]);

  const notFound = !normalized.name || normalized.shortDescription === undefined;

  const formattedPrice = normalized.priceLabel ? normalized.priceLabel : null;
  const numericPrice = resolvedPrice;
  const showEstimate = numericPrice !== null && numericPrice > 0;
  const canAddToCart =
    numericPrice !== null &&
    numericPrice > 0 &&
    selectedVariantId !== null &&
    activeVariants.length > 0 &&
    (product.isOrderable ?? false);

  const decQuantity = () => setQuantity((q) => Math.max(QUANTITY_MIN, q - 1));
  const incQuantity = () => setQuantity((q) => Math.min(QUANTITY_MAX, q + 1));

  const addToCartDisabledReason = useMemo<string>(() => {
    if (!(product.isOrderable ?? false)) return "Pemesanan belum dibuka";
    if (numericPrice === null || numericPrice <= 0) return "Harga numerik belum tersedia";
    if (activeVariants.length === 0) return "Varian belum tersedia";
    if (!selectedVariantId) return "Pilih varian terlebih dahulu";
    return "";
  }, [product.isOrderable, numericPrice, activeVariants.length, selectedVariantId]);

  if (notFound) {
    return (
      <div className="flex min-h-[200px] flex-col items-center justify-center gap-3 p-8 text-center">
        <p className="text-base font-bold text-[var(--ink)]">Produk tidak tersedia</p>
        <p className="text-sm text-[var(--ink-secondary)]">
          Produk mungkin sudah tidak aktif atau slug tidak valid.
        </p>
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          className="inline-flex min-h-11 items-center rounded-full bg-[var(--landing-blue)] px-5 py-2 text-sm font-bold text-[var(--landing-dark)]"
        >
          Tutup
        </button>
      </div>
    );
  }

  return (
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
        <MerchModalErrorBoundary onClose={() => onOpenChange(false)}>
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

          <div className="merch-quick-view-detail-row">
            <span className="merch-quick-view-detail-label">Varian</span>
            {activeVariants.length > 0 ? (
              <div className="merch-quick-view-sizes">
                {activeVariants.map((v) => (
                  <button
                    key={v.variantId}
                    type="button"
                    onClick={() => setSelectedVariantId(v.variantId)}
                    className={`merch-quick-view-size ${selectedVariantId === v.variantId ? "selected" : ""}`}
                    aria-pressed={selectedVariantId === v.variantId}
                    aria-label={`Varian ${v.name}`}
                  >
                    {v.sizeLabel ?? v.name}
                  </button>
                ))}
              </div>
            ) : (
              <span className="merch-quick-view-detail-value text-xs text-[var(--ink-muted)]">
                Varian belum tersedia
              </span>
            )}
            <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
              Pilihan varian ini belum mengirim pesanan.
            </p>
          </div>

          {numericPrice !== null && numericPrice > 0 && (
            <div className="merch-quick-view-detail-row">
              <span className="merch-quick-view-detail-label">Harga Varian</span>
              <span className="merch-quick-view-detail-value">
                {new Intl.NumberFormat("id-ID", {
                  style: "currency",
                  currency: "IDR",
                  minimumFractionDigits: 0,
                  maximumFractionDigits: 0,
                }).format(numericPrice)}
              </span>
            </div>
          )}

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

          {showEstimate && (
            <div className="merch-quick-view-detail-row">
              <span className="merch-quick-view-detail-label">Estimasi</span>
              <div>
                <span className="merch-quick-view-detail-value">
                  {new Intl.NumberFormat("id-ID", {
                    style: "currency",
                    currency: "IDR",
                    minimumFractionDigits: 0,
                    maximumFractionDigits: 0,
                  }).format(numericPrice! * quantity)}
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

          {canAddToCart ? (
            <div className="merch-quick-view-cta">
              <button
                type="button"
                onClick={handleAddToCart}
                className="merch-quick-view-cta-btn merch-quick-view-cta-btn--primary"
                aria-label={`Tambah ke Keranjang, ${quantity} ${normalized.name} varian ${selectedVariant?.name ?? selectedVariantId}`}
              >
                <ShoppingCart className="h-4 w-4" aria-hidden />
                Tambah ke Keranjang
              </button>
            </div>
          ) : (
            <div className="merch-quick-view-cta" aria-disabled="true">
              <button
                type="button"
                disabled
                className="merch-quick-view-cta-btn"
                aria-label={addToCartDisabledReason}
              >
                {addToCartDisabledReason}
              </button>
              <p className="merch-quick-view-cta-note">
                {addToCartDisabledReason === "Pemesanan belum dibuka"
                  ? "Produk dan varian sedang disiapkan. Aktivasi pemesanan dilakukan setelah checkout tersedia."
                  : "Pemesanan melalui akun Pak Login Pak akan tersedia pada fase berikutnya."}
              </p>
            </div>
          )}
        </MerchModalErrorBoundary>
      </div>
    </div>
  );
}
