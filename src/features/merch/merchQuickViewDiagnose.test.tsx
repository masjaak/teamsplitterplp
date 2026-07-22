// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { MerchQuickViewModal } from "./MerchQuickViewModal";
import type { MerchProduct } from "@/data/merch";

const validProduct: MerchProduct = {
  id: "test-1",
  slug: "test-product",
  name: "Test Product",
  category: "apparel",
  status: "in_development",
  shortDescription: "A test product",
  description: "A long description",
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

describe("Quick View dialog rendering diagnose", () => {
  it("renders dialog shell when open=true with product", () => {
    const onOpenChange = vi.fn();
    render(
      <MerchQuickViewModal
        product={validProduct}
        open={true}
        onOpenChange={onOpenChange}
      />
    );
    expect(document.body.innerHTML).toContain("merch-quick-view-content");
    const closeBtn = document.body.querySelector(".merch-quick-view-close");
    expect(closeBtn).not.toBeNull();
  });

  it("renders dialog shell when open=false and product=null", () => {
    const onOpenChange = vi.fn();
    render(
      <MerchQuickViewModal
        product={null}
        open={false}
        onOpenChange={onOpenChange}
      />
    );
    expect(document.body.innerHTML).toContain("merch-quick-view-content");
  });
});
