import { useState } from "react";
import type { MerchProduct } from "@/data/merch";
import { useMerchProductBySlug, type LandingShowcaseProduct } from "@/lib/use-merch";
import { MerchQuickViewModal } from "@/features/merch/MerchQuickViewModal";

export function MerchandiseEditorial({
  products,
  featured,
  loading = false,
  unavailable = false,
}: {
  products?: LandingShowcaseProduct[] | null;
  featured?: MerchProduct | null;
  loading?: boolean;
  unavailable?: boolean;
}) {
  const [selectedProduct, setSelectedProduct] = useState<string>();
  const [selected, setSelected] = useState<string>();
  const [failed, setFailed] = useState<string>();
  const [quickViewProduct, setQuickViewProduct] = useState<string | null>(null);
  const [archiveColor, setArchiveColor] = useState<"hitam" | "putih">("hitam");
  const product =
    products?.find((item) => item.slug === selectedProduct) ?? products?.[0] ?? featured;
  const images = product
    ? "coverUrl" in product
      ? product.images?.length
        ? product.images
        : [{ src: product.coverUrl, alt: product.coverAlt }]
      : product.images
    : [];
  const image = images.find((item) => item.src === selected) ?? images[0];
  const archiveMedia =
    !product && unavailable
      ? archiveColor === "hitam"
        ? "/images/landing-a/merch-shirt-black-archive.webp"
        : "/images/landing-a/merch-shirt-white-archive.webp"
      : null;
  return (
    <section className="plp-release-a plp-a-merch" id="merch" aria-labelledby="merch-title">
      <figure>
        {image && failed !== image.src ? (
          <button
            type="button"
            className="plp-a-merch-image-trigger"
            onClick={() => product && setQuickViewProduct(product.slug)}
            aria-label={`Lihat detail ${product?.name ?? "merch PLP"}`}
          >
            <img
              src={image.src}
              alt={image.alt}
              width={880}
              height={650}
              loading="lazy"
              decoding="async"
              onError={() => setFailed(image.src)}
            />
          </button>
        ) : archiveMedia ? (
          <img
            src={archiveMedia}
            alt={
              archiveColor === "hitam"
                ? "Arsip mockup kaos hitam PLP"
                : "Arsip mockup kaos putih PLP"
            }
            width={880}
            height={650}
            loading="lazy"
            decoding="async"
          />
        ) : (
          <p role="status">
            {loading && !product
              ? "Memuat katalog merch…"
              : product
                ? "Visual merch belum dapat dimuat."
                : "Merch resmi mengikuti katalog komunitas."}
          </p>
        )}
        {archiveMedia ? <figcaption>Arsip kaos PLP / {archiveColor}</figcaption> : null}
        {image && (
          <figcaption>
            {product?.name} / {image.alt}
          </figcaption>
        )}
      </figure>
      <div>
        <p className="plp-a-eyebrow">Official merch</p>
        <h2 id="merch-title">
          BAWA PLP
          <br />
          KELUAR ROOM.
        </h2>
        {unavailable && !product ? (
          <p role="alert">Katalog merch tidak dapat dimuat saat ini.</p>
        ) : null}
        {product && (
          <p>
            {product.name}
            {/[.!?]$/.test(product.name) ? "" : "."} {product.shortDescription}
          </p>
        )}
        {archiveMedia ? (
          <>
            <p>Kaos resmi Pak Login Pak. Buat hari biasa, bukan cuma pas mabar.</p>
            <div className="plp-a-product-options" aria-label="Tampilan arsip merchandise">
              {(["hitam", "putih"] as const).map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-pressed={archiveColor === color}
                  onClick={() => setArchiveColor(color)}
                >
                  {color === "hitam" ? "Hitam" : "Putih"}
                </button>
              ))}
            </div>
          </>
        ) : null}
        {products && products.length > 1 && (
          <label className="plp-a-product-select">
            Pilih produk
            <select
              value={product?.slug}
              onChange={(event) => {
                if (products.some((item) => item.slug === event.target.value))
                  setSelectedProduct(event.target.value);
              }}
            >
              {products.map((item) => (
                <option key={item.slug} value={item.slug}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {images.length > 1 && (
          <div className="plp-a-product-options" aria-label="Pilih tampilan produk">
            {images.map((item) => (
              <button
                key={item.src}
                type="button"
                aria-pressed={image?.src === item.src}
                onClick={() => setSelected(item.src)}
              >
                {item.alt}
              </button>
            ))}
          </div>
        )}
        <div className="plp-a-merch-actions">
          <a className="plp-a-button" href="/merch">
            Lihat merch PLP
          </a>
        </div>
      </div>
      {quickViewProduct !== null && (
        <ProductQuickView slug={quickViewProduct} onClose={() => setQuickViewProduct(null)} />
      )}
    </section>
  );
}

function ProductQuickView({ slug, onClose }: { slug: string; onClose: () => void }) {
  const product = useMerchProductBySlug(slug);
  if (!product)
    return (
      <div role="status">
        <p>{product === undefined ? "Memuat detail produk…" : "Produk tidak tersedia."}</p>
        <button type="button" onClick={onClose}>
          Tutup detail
        </button>
      </div>
    );
  return (
    <MerchQuickViewModal
      product={product}
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    />
  );
}

// Preserve existing standalone merchandise consumers.
export { FeaturedMerchProduct, LandingMerchShowcase } from "./LandingLegacyMerchShowcase";
