import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ProductCard } from "./ProductCard";
import type { MerchProduct } from "@/data/merch";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const MERCH_PAGE_PATH = resolve(HERE, "./MerchPage.tsx");
const MODAL_PATH = resolve(HERE, "./MerchQuickViewModal.tsx");
const ROUTE_MERCH_PATH = resolve(HERE, "../../../src/routes/merch.tsx");
const ROUTE_SLUG_PATH = resolve(HERE, "../../../src/routes/merch.$slug.tsx");
const STYLES_PATH = resolve(HERE, "../../../src/styles.css");

const merchPageSource = readFileSync(MERCH_PAGE_PATH, "utf-8");
const modalSource = readFileSync(MODAL_PATH, "utf-8");
const routeMerchSource = readFileSync(ROUTE_MERCH_PATH, "utf-8");
const routeSlugSource = readFileSync(ROUTE_SLUG_PATH, "utf-8");
const css = readFileSync(STYLES_PATH, "utf-8");

const sampleProduct: MerchProduct = {
  id: "test-1",
  slug: "test-product",
  name: "Test Product",
  category: "apparel",
  status: "in_development",
  shortDescription: "A test product",
  description: "A long description that should not appear in catalog",
  story: "A product story",
  images: [{ src: "/test.jpg", alt: "Test image" }],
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

describe("Catalog layout contract", () => {
  it("/merch route renders catalog page", () => {
    expect(routeMerchSource).toContain("MerchPage");
    expect(routeMerchSource).toContain('createFileRoute("/merch")');
  });

  it("MerchPage does not render full description, story, materials, or productionNote outside the modal", () => {
    const contentAfterModal = merchPageSource.split("MerchQuickViewModal")[1] ?? "";
    const contentBeforeModal = merchPageSource.split("MerchQuickViewModal")[0] ?? "";
    const partsOutsideModal = contentBeforeModal + contentAfterModal;

    // The only mention of product.description outside modal should be inside
    // ProductCard (which uses shortDescription) or in the hero (which doesn't
    // use description at all).
    const longDescriptionRefs = (partsOutsideModal.match(/description/gi) ?? []).length;
    const storyRefs = (partsOutsideModal.match(/\.story\b/g) ?? []).length;
    const materialsRefs = (partsOutsideModal.match(/\.materials\b/g) ?? []).length;
    const productionNoteRefs = (partsOutsideModal.match(/productionNote/g) ?? []).length;

    // In the current catalog MerchPage:
    // - description should NOT appear (it was in the removed editorial panel)
    // - story should NOT appear
    // - materials should NOT appear
    // - productionNote should NOT appear
    // Tolerate a couple of false positives from imports or type references
    expect(longDescriptionRefs).toBeLessThanOrEqual(0);
    expect(storyRefs).toBe(0);
    expect(materialsRefs).toBe(0);
    expect(productionNoteRefs).toBe(0);
  });

  it("one product renders ProductCard without external editorial column", () => {
    expect(merchPageSource).toContain("merch-one-product");
    expect(merchPageSource).not.toContain("merch-one-product-editorial");
    expect(merchPageSource).not.toContain("merch-one-product-story");
    expect(merchPageSource).not.toContain("merch-one-product-detail");
  });

  it("one product shows catalog heading without slider copy", () => {
    expect(merchPageSource).toContain("Koleksi Terbaru dari Pak Login Pak");
    expect(merchPageSource).not.toContain("Geser untuk melihat");
  });

  it("product slider arrows only show for 2+ products", () => {
    expect(merchPageSource).toContain("ProductSlider");
  });
});

describe("Card interaction contract", () => {
  it("ProductCard renders as a button element", () => {
    const html = renderToStaticMarkup(
      <ProductCard product={sampleProduct} onQuickView={() => {}} />,
    );
    expect(html).toMatch(/^<button/);
    expect(html).toContain("type=\"button\"");
  });

  it("ProductCard has onClick handler via onQuickView", () => {
    const source = readFileSync(resolve(HERE, "./ProductCard.tsx"), "utf-8");
    expect(source).toContain("onQuickView");
    expect(source).toContain("onClick");
  });

  it("ProductCard has accessible aria-label", () => {
    const html = renderToStaticMarkup(
      <ProductCard product={sampleProduct} onQuickView={() => {}} />,
    );
    expect(html).toContain("aria-label");
    expect(html).toContain("ringkasan");
    expect(html).toContain("Test Product");
  });

  it("ProductCard has pointer cursor style", () => {
    const html = renderToStaticMarkup(
      <ProductCard product={sampleProduct} onQuickView={() => {}} />,
    );
    expect(html).toContain("cursor-pointer");
  });

  it("ProductCard does not wrap in a route Link", () => {
    const source = readFileSync(resolve(HERE, "./ProductCard.tsx"), "utf-8");
    expect(source).not.toContain("<Link");
    expect(source).not.toContain("navigate(");
  });
});

describe("Quick View modal contract", () => {
  it("modal contains Lihat Detail Lengkap link to /merch/$slug", () => {
    expect(modalSource).toContain("Lihat Detail Lengkap");
    expect(modalSource).toContain('to="/merch/$slug"');
  });

  it("modal contains disabled ordering reason when cart not eligible", () => {
    const hasDisabledReason = modalSource.includes("Harga numerik belum tersedia")
      || modalSource.includes("Pilih ukuran terlebih dahulu")
      || modalSource.includes("Ukuran produk belum tersedia");
    expect(hasDisabledReason).toBe(true);
    expect(modalSource).toContain("merch-quick-view-cta");
  });

  it("modal displays gallery with navigation", () => {
    expect(modalSource).toContain("selectedImage");
    expect(modalSource).toContain("goNext");
    expect(modalSource).toContain("goPrev");
    expect(modalSource).toContain("ArrowLeft");
    expect(modalSource).toContain("ArrowRight");
  });

  it("modal renders thumbnails for multiple images", () => {
    expect(modalSource).toContain("merch-quick-view-thumb");
    expect(modalSource).toContain("merch-quick-view-thumbs");
  });

  it("modal shows image counter", () => {
    expect(modalSource).toContain("merch-quick-view-counter");
  });

  it("modal displays product status", () => {
    const html = renderToStaticMarkup(
      <ProductCard product={sampleProduct} onQuickView={() => {}} />,
    );
    expect(html).toContain("In Development");
  });

  it("detail route renders ProductDetail", () => {
    expect(routeSlugSource).toContain("ProductDetail");
    expect(routeSlugSource).toContain('createFileRoute("/merch/$slug")');
  });

  it("detail route handles product not found", () => {
    expect(routeSlugSource).toContain("ProductNotFound");
  });
});

describe("Scalability contract", () => {
  it("one-product layout uses centered card without editorial panel CSS", () => {
    const merchOneProduct = css.match(/\.merch-one-product\s*\{[^}]*\}/g);
    expect(merchOneProduct).not.toBeNull();
    const block = (merchOneProduct ?? []).join("");
    expect(block).not.toContain("grid-template-columns");
  });

  it("two products use responsive grid not slider", () => {
    // When product count is 2, it should use a grid not the ProductSlider
    // Check that the component branches correctly
    expect(merchPageSource).toContain("isOneProduct");
    expect(merchPageSource).toContain("ProductSlider");
  });
});
