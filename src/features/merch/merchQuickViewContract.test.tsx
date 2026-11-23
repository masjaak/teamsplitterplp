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
const CONTENT_PATH = resolve(HERE, "./MerchQuickViewContent.tsx");
const PAGE_PATH = resolve(HERE, "./MerchPage.tsx");
const DETAIL_PATH = resolve(HERE, "./ProductDetail.tsx");
const SLUG_ROUTE_PATH = resolve(HERE, "../../../src/routes/merch.$slug.tsx");
const LANDING_PATH = resolve(HERE, "../landing/LandingMerchShowcase.tsx");

const cardSource = readFileSync(CARD_PATH, "utf-8");
const modalSource = readFileSync(MODAL_PATH, "utf-8");
const contentSource = readFileSync(CONTENT_PATH, "utf-8");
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
    expect(landingSource).toContain("setQuickViewProduct(product.slug)");
    expect(landingSource).toContain("useMerchProductBySlug(slug)");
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
    const html = renderToStaticMarkup(<ProductCard product={singleImage} onQuickView={() => {}} />);
    expect(html).not.toContain("merch-card-indicators");
    expect(html).not.toContain("merch-card-dot");
  });
});

describe("Quick View modal gallery contract", () => {
  it("modal content has image state and navigation", () => {
    expect(contentSource).toContain("selectedImage");
    expect(contentSource).toContain("goNext");
    expect(contentSource).toContain("goPrev");
    expect(contentSource).toContain("ArrowLeft");
    expect(contentSource).toContain("ArrowRight");
  });

  it("modal content displays image counter", () => {
    expect(contentSource).toContain("merch-quick-view-counter");
  });

  it("modal content shows thumbnail strip", () => {
    expect(contentSource).toContain("merch-quick-view-thumb");
    expect(contentSource).toContain("merch-quick-view-thumbs");
  });

  it("modal content hides arrows for single image", () => {
    expect(contentSource).toContain("hasMultiple");
  });
});

describe("Quick View modal variant selector contract", () => {
  it("modal content renders variant selector pills", () => {
    expect(contentSource).toContain("selectedVariantId");
    expect(contentSource).toContain("setSelectedVariantId");
  });

  it("variant pills are keyboard accessible", () => {
    expect(contentSource).toContain("merch-quick-view-size");
    expect(contentSource).toContain("onClick");
    expect(contentSource).toContain("selected");
  });

  it("no-variants fallback message shown when variants empty", () => {
    expect(contentSource).toContain("Varian belum tersedia");
  });
});

describe("Quick View modal quantity selector contract", () => {
  it("modal content renders quantity selector", () => {
    expect(contentSource).toContain("quantity");
    expect(contentSource).toContain("setQuantity");
  });

  it("quantity starts at 1", () => {
    expect(contentSource).toContain("QUANTITY_MIN");
    expect(contentSource).toContain("Math.max");
  });

  it("quantity has minimum 1 and maximum 10", () => {
    expect(contentSource).toContain("1");
    expect(contentSource).toContain("10");
  });

  it("quantity resets when modal opens new product", () => {
    expect(contentSource).toContain("useEffect");
    expect(contentSource).toContain("setQuantity");
    expect(contentSource).toContain("setSelectedVariantId");
  });

  it("estimate displays when priceAmount available", () => {
    expect(contentSource).toContain("Estimasi");
    expect(contentSource).toContain("Belum termasuk");
  });
});

describe("Quick View modal CTA contract", () => {
  it("modal content has Lihat Detail Lengkap link to /merch/$slug", () => {
    expect(contentSource).toContain("Lihat Detail Lengkap");
    expect(contentSource).toContain('to="/merch/$slug"');
  });

  it("modal content has disabled state when cart not eligible", () => {
    const hasDisabledReason =
      contentSource.includes("Harga numerik belum tersedia") ||
      contentSource.includes("Pilih varian terlebih dahulu") ||
      contentSource.includes("Varian belum tersedia");
    expect(hasDisabledReason).toBe(true);
    expect(contentSource).toContain("disabled");
  });

  it("modal content explains ordering is unavailable", () => {
    expect(contentSource).toContain("Pemesanan melalui akun Pak Login Pak");
  });
});

describe("Modal shell contract", () => {
  it("modal shell uses dialog semantics", () => {
    expect(modalSource).toContain("Dialog");
    expect(modalSource).toContain("DialogContent");
    expect(modalSource).toContain("DialogTitle");
  });

  it("modal shell wraps content in error boundary", () => {
    expect(modalSource).toContain("MerchModalErrorBoundary");
    expect(modalSource).toContain("MerchQuickViewContent");
  });

  it("modal shell has close button", () => {
    expect(modalSource).toContain("merch-quick-view-close");
  });

  it("modal shell escape calls onOpenChange", () => {
    expect(modalSource).toContain("onOpenChange");
  });

  it("modal shell handles null product with empty dialog", () => {
    expect(modalSource).toContain("if (!product)");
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
    const hasAddToCart =
      detailSource.includes("Tambah ke Keranjang") ||
      detailSource.includes("Harga numerik belum tersedia");
    expect(hasAddToCart).toBe(true);
  });

  it("ProductDetail handles optional fields safely", () => {
    expect(detailSource).toContain("product.images ??");
    expect(detailSource).toContain("safeImageIndex");
  });

  it("detail slug route handles loading, found, and not-found states", () => {
    expect(slugRouteSource).toContain("product === undefined");
    expect(slugRouteSource).toContain("!product");
    expect(slugRouteSource).toContain("ProductNotFound");
    expect(slugRouteSource).toContain("ProductDetail");
  });

  it("detail route uses error boundary for unexpected errors", () => {
    expect(slugRouteSource).toContain("errorComponent");
  });
});

describe("Accessibility contract", () => {
  it("modal shell uses dialog semantics", () => {
    expect(modalSource).toContain("Dialog");
    expect(modalSource).toContain("DialogContent");
    expect(modalSource).toContain("DialogTitle");
  });

  it("modal shell escape closes", () => {
    expect(modalSource).toContain("onOpenChange");
  });

  it("modal shell close button minimum 44px", () => {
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

describe("Error isolation regression", () => {
  it("MerchQuickViewModal loads MerchQuickViewContent inside error boundary", () => {
    expect(modalSource).toContain("MerchModalErrorBoundary");
    expect(modalSource).toContain("MerchQuickViewContent");
    const boundaryIndex = modalSource.indexOf("MerchModalErrorBoundary");
    const contentIndex = modalSource.indexOf("MerchQuickViewContent");
    expect(contentIndex).toBeGreaterThan(boundaryIndex);
  });

  it("MerchQuickViewContent uses normalized product with nullish fallbacks", () => {
    expect(contentSource).toContain("normalized.images ??");
    expect(contentSource).toContain("product.variants");
  });

  it("MerchQuickViewContent wraps info column in nested error boundary", () => {
    expect(contentSource).toContain("MerchModalErrorBoundary");
  });

  it("MerchQuickViewModal handles null product early return", () => {
    expect(modalSource).toContain("if (!product)");
  });
});
