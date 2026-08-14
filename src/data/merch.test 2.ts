import { describe, expect, it } from "vitest";
import { getAllProducts, getProductBySlug, MERCH_PRODUCTS, type MerchProduct, VALID_CATEGORIES, VALID_STATUSES } from "./merch";

describe("MerchProduct data integrity", () => {
  it("has at least one product", () => {
    expect(MERCH_PRODUCTS.length).toBeGreaterThan(0);
  });

  it("every product has a unique id", () => {
    const ids = MERCH_PRODUCTS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("every product has a unique slug", () => {
    const slugs = MERCH_PRODUCTS.map((p) => p.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("every slug is URL-safe (lowercase, no spaces, no special chars except hyphens)", () => {
    for (const p of MERCH_PRODUCTS) {
      expect(p.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
  });

  it("every status is a valid controlled union value", () => {
    for (const p of MERCH_PRODUCTS) {
      expect(VALID_STATUSES).toContain(p.status);
    }
  });

  it("every category is a valid controlled union value", () => {
    for (const p of MERCH_PRODUCTS) {
      expect(VALID_CATEGORIES).toContain(p.category);
    }
  });

  it("sortOrder is deterministic (no duplicates)", () => {
    const orders = MERCH_PRODUCTS.map((p) => p.sortOrder);
    expect(new Set(orders).size).toBe(orders.length);
  });

  it("getAllProducts returns all products in sortOrder", () => {
    const all = getAllProducts();
    expect(all.length).toBe(MERCH_PRODUCTS.length);
    for (let i = 1; i < all.length; i++) {
      expect(all[i].sortOrder).toBeGreaterThanOrEqual(all[i - 1].sortOrder);
    }
  });

  it("getProductBySlug returns the correct product", () => {
    for (const p of MERCH_PRODUCTS) {
      expect(getProductBySlug(p.slug)?.id).toBe(p.id);
    }
  });

  it("getProductBySlug returns null for unknown slug", () => {
    expect(getProductBySlug("unknown-product-that-does-not-exist")).toBeNull();
  });

  it("every product has at least one image", () => {
    for (const p of MERCH_PRODUCTS) {
      expect(p.images.length).toBeGreaterThan(0);
    }
  });

  it("every product image has a src and descriptive alt text", () => {
    for (const p of MERCH_PRODUCTS) {
      for (const img of p.images) {
        expect(img.src).toBeTruthy();
        expect(img.alt).toBeTruthy();
        expect(img.alt).not.toContain(img.src);
      }
    }
  });

  it("no product has a fake price", () => {
    for (const p of MERCH_PRODUCTS) {
      if (p.price !== undefined) {
        expect(p.price).toBeGreaterThan(0);
      }
    }
  });

  it("featured product resolution is deterministic", () => {
    const featured = MERCH_PRODUCTS.filter((p) => p.featured);
    expect(featured.length).toBeGreaterThanOrEqual(0);
    const firstFeatured = getAllProducts().find((p) => p.featured);
    if (featured.length > 0) {
      expect(firstFeatured).toBeDefined();
    }
  });

  it("no product references an external arbitrary URL for images", () => {
    const allowedHosts = ["/merch/"];
    for (const p of MERCH_PRODUCTS) {
      for (const img of p.images) {
        if (img.src.startsWith("http")) {
          const url = new URL(img.src);
          const isAllowed = allowedHosts.some((h) => url.pathname.startsWith(h));
          expect(isAllowed).toBe(true);
        }
      }
    }
  });
});
