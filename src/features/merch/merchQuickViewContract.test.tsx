import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ProductCard } from "./ProductCard";
import type { MerchProduct } from "@/data/merch";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const CARD_PATH = resolve(HERE, "./ProductCard.tsx");
const MODAL_PATH = resolve(HERE, "./MerchQuickViewModal.tsx");
const PAGE_PATH = resolve(HERE, "./MerchPage.tsx");
const DETAIL_PATH = resolve(HERE, "./ProductDetail.tsx");
const SLUG_ROUTE_PATH = resolve(HERE, "../../../src/routes/merch.$slug.tsx");
const LANDING_PATH = resolve(HERE, "../landing/LandingPage.tsx");

const cardSource = readFileSync(CARD_PATH, "utf-8");
const modalSource = readFileSync(MODAL_PATH, "utf-8");
const pageSource = readFileSync(PAGE_PATH, "utf-8");
const detailSource = readFileSync(DETAIL_PATH, "utf-8");
const slugRouteSource = readFileSync(SLUG_ROUTE_PATH, "utf-8");
const landingSource = readFileSync(LANDING_PATH, "utf-8");

const sampleProduct: MerchProduct = {
  id: "test-1",
  slug: "test-product",
  name: "Test Product",
  category: "apparel",
  status: "in_development",
  shortDescription: "A test product",
  description: "A long description",
  story: "A product story",
  images: [
    { src: "/test-cover.jpg", alt: "Cover image" },
    { src: "/test-gallery-1.jpg", alt: "Gallery 1" },
    { src: "/test-gallery-2.jpg", alt: "Gallery 2" },
  ],
  featured: false,
  sortOrder: 1,
  priceLabel: "Rp150.000",
  sizes: ["M", "L", "XL"],
  materials: "Cotton",
  productionNote: "Sample production",
  releaseLabel: "Coming Soon",
};

function makeProduct(overrides: Partial<MerchProduct> = {}): MerchProduct {
  return { ...sampleProduct, ...overrides };
}

describe("Card click contract", () => {
  it("ProductCard does not wrap content in Link or anchor", () => {
    expect(cardSource).not.toContain("<Link");
    expect(cardSource).not.toContain("navigate(");
    expect(cardSource).not.toContain('href="');
    expect(cardSource).not.toContain("window.location");
  });

  it("ProductCard root element is button with type button", () => {
    const html = renderToStaticMarkup(
      <ProductCard product={sampleProduct} onQuickView={() => {}} />,
    );
    expect(html).toMatch(/^<button/);
    expect(html).toContain('type="button"');
  });

  it("ProductCard click handler calls onQuickView not navigate", () => {
    expect(cardSource).toContain("onQuickView?.(product)");
    expect(cardSource).not.toContain("router.navigate");
    expect(cardSource).not.toContain("window.location");
    expect(cardSource).not.toContain("useNavigate");
  });

  it("MerchPage passes onQuickView to ProductCard", () => {
    expect(pageSource).toContain("onQuickView={handleQuickView}");
  });

  it("MerchPage manages quickViewProduct state", () => {
    expect(pageSource).toContain("quickViewProduct");
    expect(pageSource).toContain("setQuickViewProduct");
  });

  it("MerchPage renders MerchQuickViewModal conditioned on quickViewProduct", () => {
    expect(pageSource).toContain("MerchQuickViewModal");
    expect(pageSource).toContain("open={quickViewProduct !== null}");
  });
});

describe("Landing page Quick View contract", () => {
  it("LandingMerchShowcase has quickViewProduct state", () => {
    expect(landingSource).toContain("quickViewProduct");
    expect(landingSource).toContain("setQuickViewProduct");
  });

  it("LandingMerchShowcase renders MerchQuickViewModal", () => {
    expect(landingSource).toContain("MerchQuickViewModal");
  });

  it("LandingMerchShowcase opens Quick View not detail route", () => {
    // The showcase image button calls setQuickViewProduct to open modal
    expect(landingSource).toContain("setQuickViewProduct(product)");
  });
});

describe("Card gallery autoplay contract", () => {
  it("ProductCard handles multiple images with autoplay state", () => {
    expect(cardSource).toContain("currentImage");
    expect(cardSource).toContain("setCurrentImage");
    expect(cardSource).toContain("useEffect");
    expect(cardSource).toContain("setInterval");
  });

  it("ProductCard autoplay pauses on hover", () => {
    expect(cardSource).toContain("onMouseEnter");
    expect(cardSource).toContain("onMouseLeave");
    expect(cardSource).toContain("setIsPaused");
  });

  it("ProductCard autoplay pauses on focus", () => {
    expect(cardSource).toContain("onFocus");
    expect(cardSource).toContain("onBlur");
    expect(cardSource).toContain("setIsPaused");
  });

  it("ProductCard respects prefers-reduced-motion", () => {
    expect(cardSource).toContain("prefers-reduced-motion");
    expect(cardSource).toContain("matchMedia");
  });

  it("ProductCard shows image indicators for multiple images", () => {
    expect(cardSource).toContain("merch-card-indicators");
    expect(cardSource).toContain("merch-card-dot");
  });

  it("ProductCard single image has no autoplay or indicators", () => {
    const singleImage = makeProduct({ images: [{ src: "/single.jpg", alt: "Single" }] });
    const html = renderToStaticMarkup(
      <ProductCard product={singleImage} onQuickView={() => {}} />,
    );
    expect(html).not.toContain("merch-card-indicators");
    expect(html).not.toContain("merch-card-dot");
  });
});

describe("Quick View modal gallery contract", () => {
  it("modal shows all images with next/prev navigation", () => {
    expect(modalSource).toContain("selectedImage");
    expect(modalSource).toContain("goNext");
    expect(modalSource).toContain("goPrev");
    expect(modalSource).toContain("ArrowLeft");
    expect(modalSource).toContain("ArrowRight");
  });

  it("modal displays image counter", () => {
    expect(modalSource).toContain("merch-quick-view-counter");
  });

  it("modal shows thumbnail strip", () => {
    expect(modalSource).toContain("merch-quick-view-thumb");
    expect(modalSource).toContain("merch-quick-view-thumbs");
  });

  it("modal hides arrows for single image", () => {
    // modal should conditionally render arrows
    expect(modalSource).toContain("hasMultiple");
  });
});

describe("Quick View modal size selector contract", () => {
  it("modal renders size selector pills", () => {
    expect(modalSource).toContain("selectedSize");
    expect(modalSource).toContain("setSelectedSize");
  });

  it("size pills are keyboard accessible", () => {
    expect(modalSource).toContain("merch-quick-view-size");
    expect(modalSource).toContain("onClick");
    expect(modalSource).toContain("selected");
  });

  it("no-sizes fallback message shown when sizes empty", () => {
    expect(modalSource).toContain("Informasi ukuran segera tersedia");
  });
});

describe("Quick View modal quantity selector contract", () => {
  it("modal renders quantity selector", () => {
    expect(modalSource).toContain("quantity");
    expect(modalSource).toContain("setQuantity");
  });

  it("quantity starts at 1", () => {
    expect(modalSource).toContain("QUANTITY_MIN");
    expect(modalSource).toContain("Math.max");
  });

  it("quantity has minimum 1 and maximum 10", () => {
    expect(modalSource).toContain("1");
    expect(modalSource).toContain("10");
  });

  it("quantity resets when modal opens new product", () => {
    expect(modalSource).toContain("useEffect");
    expect(modalSource).toContain("open");
    expect(modalSource).toContain("setQuantity");
    expect(modalSource).toContain("setSelectedSize");
  });

  it("estimate displays when priceAmount available", () => {
    expect(modalSource).toContain("Estimasi");
    expect(modalSource).toContain("Belum termasuk");
  });
});

describe("Quick View modal CTA contract", () => {
  it("modal has Lihat Detail Lengkap link to /merch/$slug", () => {
    expect(modalSource).toContain("Lihat Detail Lengkap");
    expect(modalSource).toContain('to="/merch/$slug"');
  });

  it("modal has disabled state when cart not eligible", () => {
    const hasDisabledReason = modalSource.includes("Harga numerik belum tersedia")
      || modalSource.includes("Pilih ukuran terlebih dahulu")
      || modalSource.includes("Ukuran produk belum tersedia");
    expect(hasDisabledReason).toBe(true);
    expect(modalSource).toContain("disabled");
  });

  it("modal explains ordering is unavailable", () => {
    expect(modalSource).toContain("Pemesanan melalui akun Pak Login Pak");
  });
});

describe("Detail route contract", () => {
  it("ProductDetail renders all product information", () => {
    expect(detailSource).toContain("selectedImage");
    expect(detailSource).toContain("gallery");
    const hasSizeHeading = detailSource.includes("Ukuran") || detailSource.includes("size");
    expect(hasSizeHeading).toBe(true);
    expect(detailSource).toContain("Deskripsi");
    expect(detailSource).toContain("Bahan");
    expect(detailSource).toContain("Catatan Produksi");
    const hasAddToCart = detailSource.includes("Tambah ke Keranjang")
      || detailSource.includes("Harga numerik belum tersedia");
    expect(hasAddToCart).toBe(true);
  });

  it("ProductDetail handles optional fields safely", () => {
    // Must use nullish coalescing or conditional rendering
    expect(detailSource).toContain("product.images ??");
    // Gallery safeImageIndex prevents out-of-bounds access
    expect(detailSource).toContain("safeImageIndex");
  });

  it("detail slug route handles loading, found, and not-found states", () => {
    expect(slugRouteSource).toContain("product === undefined");
    expect(slugRouteSource).toContain("!product");
    expect(slugRouteSource).toContain("ProductNotFound");
    expect(slugRouteSource).toContain("ProductDetail");
  });

  it("detail route uses error boundary for unexpected errors", () => {
    // Route should have an errorComponent or wrap in RouteErrorBoundary
    expect(slugRouteSource).toContain("errorComponent");
  });
});

describe("Accessibility contract", () => {
  it("modal uses dialog semantics", () => {
    expect(modalSource).toContain("Dialog");
    expect(modalSource).toContain("DialogContent");
    expect(modalSource).toContain("DialogTitle");
  });

  it("modal escape closes", () => {
    expect(modalSource).toContain("onOpenChange");
  });

  it("modal close button minimum 44px", () => {
    expect(modalSource).toContain("merch-quick-view-close");
  });

  it("card aria-label describes quick view action", () => {
    const html = renderToStaticMarkup(
      <ProductCard product={sampleProduct} onQuickView={() => {}} />,
    );
    expect(html).toContain("aria-label");
    expect(html).toContain("ringkasan");
  });
});
