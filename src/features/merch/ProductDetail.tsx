import { Link } from "@tanstack/react-router";
import { useCallback, useMemo, useState } from "react";
import { ArrowLeft, ChevronRight, Minus, Plus, ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import type { MerchProduct } from "@/data/merch";
import { useMerchCart, CART_MIN_QUANTITY, CART_MAX_QUANTITY, formatCurrency } from "@/lib/use-merch-cart";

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

export function ProductDetail({ product }: { product: MerchProduct }) {
  const [selectedImage, setSelectedImage] = useState(0);
  const [imgFailed, setImgFailed] = useState<Record<number, boolean>>({});
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(CART_MIN_QUANTITY);
  const cart = useMerchCart();
  const [isCartOpen, setIsCartOpen] = useState(false);

  const images = product.images ?? [];
  const safeImageIndex = Math.min(selectedImage, Math.max(0, images.length - 1));
  const currentImage = images[safeImageIndex];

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
  const hasNumericPrice = resolvedPrice !== null && resolvedPrice > 0;
  const isOrderable = product.isOrderable ?? false;
  const canAddToCart = hasNumericPrice && selectedVariantId !== null && activeVariants.length > 0 && isOrderable;

  const decQuantity = () => setQuantity((q) => Math.max(CART_MIN_QUANTITY, q - 1));
  const incQuantity = () => setQuantity((q) => Math.min(CART_MAX_QUANTITY, q + 1));

  const handleAddToCart = useCallback(() => {
    if (!canAddToCart || !selectedVariant) return;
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
      unitPriceAmountSnapshot: resolvedPrice!,
      coverUrlSnapshot: product.images[0]?.src ?? "",
    });
    setIsCartOpen(true);
    toast.success("Produk ditambahkan ke keranjang");
  }, [canAddToCart, cart, product, selectedVariant, quantity, resolvedPrice]);

  const addToCartDisabledReason = !isOrderable
    ? "Pemesanan belum dibuka"
    : !hasNumericPrice
      ? "Harga numerik belum tersedia"
      : activeVariants.length === 0
        ? "Varian belum tersedia"
        : !selectedVariantId
          ? "Pilih varian terlebih dahulu"
          : "";

  return (
    <main className="min-h-screen bg-[var(--surface-body)]">
      <MerchDetailNav
        cartTotalQuantity={cart.totalQuantity}
        onCartClick={() => setIsCartOpen(true)}
      />

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
        <Link
          to="/merch"
          className="mb-6 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden /> Kembali ke Koleksi
        </Link>

        <div className="grid gap-8 sm:grid-cols-2 sm:gap-12">
          {/* Gallery */}
          <div className="flex flex-col gap-3">
            <div className="merch-detail-gallery-main relative aspect-[4/5] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)]">
              {currentImage && !imgFailed[safeImageIndex] ? (
                <img
                  src={currentImage.src}
                  alt={currentImage.alt}
                  className="h-full w-full object-cover"
                  onError={() => setImgFailed((prev) => ({ ...prev, [safeImageIndex]: true }))}
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[var(--landing-dark)] p-6 text-center">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[var(--landing-blue)]">
                    {product.category}
                  </span>
                  <span className="text-sm font-bold text-white/80">{product.name}</span>
                  <span className="text-xs text-white/40">Desain dalam pengembangan</span>
                </div>
              )}
            </div>
            {images.length > 1 && (
              <div className="flex gap-2" role="tablist" aria-label="Product image thumbnails">
                {images.map((img, index) => (
                  <button
                    key={index}
                    type="button"
                    role="tab"
                    aria-selected={safeImageIndex === index}
                    aria-label={`View image ${index + 1}`}
                    onClick={() => setSelectedImage(index)}
                    className={`h-16 w-16 overflow-hidden rounded-lg border-2 transition-colors ${
                      safeImageIndex === index
                        ? "border-[var(--ring)]"
                        : "border-transparent opacity-70 hover:opacity-100"
                    }`}
                  >
                    <img
                      src={img.src}
                      alt=""
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Product Info */}
          <div className="flex flex-col gap-5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-[var(--ink-muted)]">
                {product.category}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <h1 className="text-2xl font-black leading-tight tracking-tight text-[var(--ink)] sm:text-[28px]">
                  {product.name}
                </h1>
                <span
                  className={`rounded-full border px-3 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[product.status] ?? STATUS_STYLE.coming_soon}`}
                >
                  {STATUS_LABEL[product.status] ?? product.status}
                </span>
              </div>
              <p className="mt-3 text-[15px] leading-relaxed text-[var(--ink-secondary)]">
                {product.shortDescription}
              </p>
            </div>

            {/* Price */}
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
              <p className="text-xs text-[var(--ink-muted)]">Harga</p>
              <p className="mt-1 text-lg font-bold text-[var(--ink)]">
                {resolvedPrice
                  ? formatCurrency(resolvedPrice)
                  : product.priceLabel
                    ? product.priceLabel
                    : "Harga akan diumumkan"}
              </p>
            </div>

            {/* Variant Selector */}
            {activeVariants.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-[var(--ink-muted)]">Varian</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {activeVariants.map((v) => (
                    <button
                      key={v.variantId}
                      type="button"
                      onClick={() => setSelectedVariantId(v.variantId)}
                      className={`min-h-11 rounded-lg border-2 px-4 py-1.5 text-sm font-medium transition-colors ${
                        selectedVariantId === v.variantId
                          ? "border-[var(--landing-blue)] bg-[var(--landing-blue)] text-white"
                          : "border-[var(--line-strong)] text-[var(--ink-secondary)] hover:border-[var(--landing-blue)] hover:text-[var(--landing-blue)]"
                      }`}
                      aria-pressed={selectedVariantId === v.variantId}
                    >
                      {v.sizeLabel ?? v.name}
                    </button>
                  ))}
                </div>
                {product.sizeGuide && (
                  <p className="mt-2 text-xs text-[var(--ink-muted)]">{product.sizeGuide}</p>
                )}
              </div>
            )}

            {/* Quantity Selector */}
            {hasNumericPrice && (
              <div>
                <p className="text-xs font-semibold text-[var(--ink-muted)]">Jumlah</p>
                <div className="mt-2 flex w-fit items-center rounded-xl border border-[var(--line-strong)]">
                  <button
                    type="button"
                    onClick={decQuantity}
                    disabled={quantity <= CART_MIN_QUANTITY}
                    className="flex min-h-11 min-w-11 items-center justify-center rounded-l-xl transition-colors hover:bg-[var(--surface-frame)] disabled:opacity-30"
                    aria-label="Kurangi jumlah"
                  >
                    <Minus className="h-4 w-4" aria-hidden />
                  </button>
                  <span
                    className="flex min-w-[44px] items-center justify-center text-sm font-bold text-[var(--ink)]"
                    aria-live="polite"
                  >
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={incQuantity}
                    disabled={quantity >= CART_MAX_QUANTITY}
                    className="flex min-h-11 min-w-11 items-center justify-center rounded-r-xl transition-colors hover:bg-[var(--surface-frame)] disabled:opacity-30"
                    aria-label="Tambah jumlah"
                  >
                    <Plus className="h-4 w-4" aria-hidden />
                  </button>
                </div>
              </div>
            )}

            {/* Price Estimate */}
            {hasNumericPrice && (
              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
                <p className="text-xs text-[var(--ink-muted)]">Estimasi</p>
                <p className="mt-1 text-lg font-bold text-[var(--ink)]">
                  {formatCurrency(resolvedPrice! * quantity)}
                </p>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  Belum termasuk proses pemesanan dan pembayaran.
                </p>
              </div>
            )}

            {/* Description */}
            {product.description && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                  Deskripsi
                </p>
                <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
                  {product.description}
                </p>
              </div>
            )}

            {/* Story */}
            {product.story && (
              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
                <p className="text-xs font-semibold text-[var(--ink-muted)]">Cerita Produk</p>
                <p className="mt-1 text-sm leading-relaxed text-[var(--ink-secondary)]">
                  {product.story}
                </p>
              </div>
            )}

            {/* Materials */}
            {product.materials && (
              <div>
                <p className="text-xs font-semibold text-[var(--ink-muted)]">Bahan</p>
                <p className="mt-1 text-sm text-[var(--ink-secondary)]">{product.materials}</p>
              </div>
            )}

            {/* Care Instructions */}
            {product.careInstructions && (
              <div>
                <p className="text-xs font-semibold text-[var(--ink-muted)]">Perawatan</p>
                <p className="mt-1 text-sm text-[var(--ink-secondary)]">{product.careInstructions}</p>
              </div>
            )}

            {/* Production Note */}
            {product.productionNote && (
              <div>
                <p className="text-xs font-semibold text-[var(--ink-muted)]">Catatan Produksi</p>
                <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                  {product.productionNote}
                </p>
              </div>
            )}

            {/* Add to Cart CTA */}
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 text-center">
              {canAddToCart ? (
                <button
                  type="button"
                  onClick={handleAddToCart}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--landing-blue)] px-6 py-2.5 text-sm font-bold text-[var(--landing-dark)] transition-colors hover:bg-[var(--landing-blue-light)]"
                  aria-label={`Tambah ke Keranjang, ${quantity} ${product.name} varian ${selectedVariant?.name ?? selectedVariantId}`}
                >
                  <ShoppingCart className="h-4 w-4" aria-hidden />
                  Tambah ke Keranjang
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--ink-muted)]/20 px-6 py-2.5 text-sm font-bold text-[var(--ink-muted)]"
                    aria-disabled="true"
                    aria-label={addToCartDisabledReason}
                  >
                    {addToCartDisabledReason}
                  </button>
                  <p className="mt-2 text-xs text-[var(--ink-muted)]">
                    {addToCartDisabledReason === "Pemesanan belum dibuka"
                      ? "Produk dan varian sedang disiapkan. Aktivasi pemesanan dilakukan setelah checkout tersedia."
                      : "Sistem pemesanan melalui akun PLP akan tersedia pada fase berikutnya."}
                  </p>
                </>
              )}
            </div>

            <Link
              to="/merch"
              className="inline-flex min-h-11 items-center justify-center gap-1.5 text-sm font-semibold text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink)]"
            >
              <ChevronRight className="h-4 w-4 rotate-180" aria-hidden />
              Kembali ke Koleksi
            </Link>
          </div>
        </div>
      </div>

      <MerchDetailFooter />
    </main>
  );
}

function MerchDetailNav({ onCartClick, cartTotalQuantity }: { onCartClick: () => void; cartTotalQuantity: number }) {
  return (
    <header className="sticky top-0 z-40 border-b border-[var(--line)] bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]">
          <img src="/plp-logo.png" alt="" className="h-6 w-6" />
          <span className="hidden sm:inline">Pak Login Pak</span>
        </Link>
        <nav aria-label="Merch navigation" className="flex items-center gap-4">
          <Link
            to="/"
            className="text-sm font-medium text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)]"
          >
            Home
          </Link>
          <Link
            to="/merch"
            className="text-sm font-bold text-[var(--ink)]"
          >
            Merch
          </Link>
          <button
            type="button"
            onClick={onCartClick}
            className="merch-cart-btn relative flex min-h-11 min-w-11 items-center justify-center rounded-full text-[var(--ink)] transition-colors hover:bg-[var(--surface-frame)]"
            aria-label={`Keranjang, ${cartTotalQuantity} item`}
          >
            <ShoppingCart className="h-5 w-5" aria-hidden />
            {cartTotalQuantity > 0 && (
              <span className="merch-cart-badge absolute -right-0.5 -top-0.5 flex min-h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--landing-blue)] px-1 text-[10px] font-bold leading-none text-[var(--landing-dark)]">
                {cartTotalQuantity}
              </span>
            )}
          </button>
        </nav>
      </div>
    </header>
  );
}

function MerchDetailFooter() {
  return (
    <footer className="border-t border-[var(--line)] bg-[var(--surface)] px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]">
            <img src="/plp-logo.png" alt="" className="h-6 w-6" />
            Pak Login Pak
          </Link>
          <nav aria-label="Footer navigation" className="flex gap-4">
            <Link to="/" className="text-xs text-[var(--ink-muted)] hover:text-[var(--ink)]">
              Home
            </Link>
            <Link
              to="/merch"
              className="text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
            >
              Merch
            </Link>
            <a
              href="https://www.instagram.com/pakloginpak"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-[var(--ink-muted)] hover:text-[var(--ink)]"
            >
              Instagram
            </a>
          </nav>
        </div>
        <p className="mt-6 text-xs text-[var(--ink-muted)]">
          &copy; 2026 Pak Login Pak. All Rights Reserved.
        </p>
      </div>
    </footer>
  );
}
