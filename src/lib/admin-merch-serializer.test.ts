import { describe, expect, it } from "vitest";
import { buildProductPayload, type MerchDraft } from "./admin-merch-serializer";

const BASE_DRAFT: MerchDraft = {
  slug: "plp-horror-story-tee",
  name: "PLP Horror Story Tee",
  category: "apparel",
  status: "coming_soon",
  shortDescription: "T-shirt horror story edition",
  description: "Full description here",
  story: "Behind the story...",
  priceAmount: 150000,
  priceLabel: "Rp 150.000",
  sizeLabels: ["S", "M", "L", "XXL"],
  sizeGuideText: "Refer to size chart",
  materials: "Cotton 100%",
  careInstructions: "Machine wash",
  productionNote: "Pre-order only",
  isVisible: false,
  isFeatured: false,
  sortOrder: 1,
  archivedAt: null,
};

describe("buildProductPayload", () => {
  it("includes adminToken", () => {
    const result = buildProductPayload(BASE_DRAFT, "test-token");
    expect(result.adminToken).toBe("test-token");
  });

  it("does NOT include archivedAt in the returned object", () => {
    const result = buildProductPayload(BASE_DRAFT, "x");
    expect("archivedAt" in result).toBe(false);
  });

  it("does NOT include createdAt, updatedAt, createdBy, updatedBy, images, _id", () => {
    const result = buildProductPayload(BASE_DRAFT, "x");
    expect("createdAt" in result).toBe(false);
    expect("updatedAt" in result).toBe(false);
    expect("createdBy" in result).toBe(false);
    expect("updatedBy" in result).toBe(false);
    expect("images" in result).toBe(false);
    expect("_id" in result).toBe(false);
  });

  it("normalizes slug to lowercase", () => {
    const result = buildProductPayload({ ...BASE_DRAFT, slug: "PLP-HORROR-STORY-TEE" }, "x");
    expect(result.slug).toBe("plp-horror-story-tee");
  });

  it("normalizes slug by replacing non-url characters with hyphens", () => {
    const result = buildProductPayload({ ...BASE_DRAFT, slug: "horror story tee!!" }, "x");
    expect(result.slug).toBe("horror-story-tee");
  });

  it("removes leading and trailing hyphens from slug", () => {
    const result = buildProductPayload({ ...BASE_DRAFT, slug: "--horror-story-" }, "x");
    expect(result.slug).toBe("horror-story");
  });

  it("collapses multiple consecutive hyphens in slug", () => {
    const result = buildProductPayload({ ...BASE_DRAFT, slug: "horror---story" }, "x");
    expect(result.slug).toBe("horror-story");
  });

  it("normalizes slug by trimming whitespace", () => {
    const result = buildProductPayload({ ...BASE_DRAFT, slug: "  horror-story  " }, "x");
    expect(result.slug).toBe("horror-story");
  });

  it("includes name trimmed", () => {
    const result = buildProductPayload({ ...BASE_DRAFT, name: "  PLP Tee  " }, "x");
    expect(result.name).toBe("PLP Tee");
  });

  it("includes category and status as-is", () => {
    const result = buildProductPayload(BASE_DRAFT, "x");
    expect(result.category).toBe("apparel");
    expect(result.status).toBe("coming_soon");
  });

  it("converts empty shortDescription to undefined", () => {
    const result = buildProductPayload({ ...BASE_DRAFT, shortDescription: "" }, "x");
    expect(result.shortDescription).toBeUndefined();
  });

  it("converts empty description to undefined", () => {
    const result = buildProductPayload({ ...BASE_DRAFT, description: "" }, "x");
    expect(result.description).toBeUndefined();
  });

  it("converts empty story to undefined", () => {
    const result = buildProductPayload({ ...BASE_DRAFT, story: "" }, "x");
    expect(result.story).toBeUndefined();
  });

  it("converts null priceAmount to undefined", () => {
    const result = buildProductPayload({ ...BASE_DRAFT, priceAmount: null }, "x");
    expect(result.priceAmount).toBeUndefined();
  });

  it("converts 0 priceAmount to 0", () => {
    const result = buildProductPayload({ ...BASE_DRAFT, priceAmount: 0 }, "x");
    expect(result.priceAmount).toBe(0);
  });

  it("includes priceAmount as-is when present", () => {
    const result = buildProductPayload({ ...BASE_DRAFT, priceAmount: 75000 }, "x");
    expect(result.priceAmount).toBe(75000);
  });

  it("converts empty priceLabel to undefined", () => {
    const result = buildProductPayload({ ...BASE_DRAFT, priceLabel: "" }, "x");
    expect(result.priceLabel).toBeUndefined();
  });

  it("converts empty sizeLabels to undefined", () => {
    const result = buildProductPayload({ ...BASE_DRAFT, sizeLabels: [] }, "x");
    expect(result.sizeLabels).toBeUndefined();
  });

  it("includes sizeLabels when present, trimmed and deduped", () => {
    const result = buildProductPayload({ ...BASE_DRAFT, sizeLabels: [" S ", "M", " L ", "M"] }, "x");
    expect(result.sizeLabels).toEqual(["S", "M", "L", "M"]);
  });

  it("converts empty sizeGuideText to undefined", () => {
    const result = buildProductPayload({ ...BASE_DRAFT, sizeGuideText: "" }, "x");
    expect(result.sizeGuideText).toBeUndefined();
  });

  it("converts empty materials to undefined", () => {
    const result = buildProductPayload({ ...BASE_DRAFT, materials: "" }, "x");
    expect(result.materials).toBeUndefined();
  });

  it("converts empty careInstructions to undefined", () => {
    const result = buildProductPayload({ ...BASE_DRAFT, careInstructions: "" }, "x");
    expect(result.careInstructions).toBeUndefined();
  });

  it("converts empty productionNote to undefined", () => {
    const result = buildProductPayload({ ...BASE_DRAFT, productionNote: "" }, "x");
    expect(result.productionNote).toBeUndefined();
  });

  it("includes isVisible and isFeatured as-is", () => {
    const result = buildProductPayload({ ...BASE_DRAFT, isVisible: true, isFeatured: true }, "x");
    expect(result.isVisible).toBe(true);
    expect(result.isFeatured).toBe(true);
  });

  it("includes sortOrder as-is", () => {
    const result = buildProductPayload({ ...BASE_DRAFT, sortOrder: 5 }, "x");
    expect(result.sortOrder).toBe(5);
  });

  it("trims whitespace from all string fields", () => {
    const result = buildProductPayload({
      ...BASE_DRAFT,
      name: "  PLP Tee  ",
      shortDescription: "  Desc  ",
      priceLabel: "  Rp 100  ",
      sizeGuideText: "  Guide  ",
      materials: "  Cotton  ",
      careInstructions: "  Wash  ",
      productionNote: "  Note  ",
    }, "x");
    expect(result.name).toBe("PLP Tee");
    expect(result.shortDescription).toBe("Desc");
    expect(result.priceLabel).toBe("Rp 100");
    expect(result.sizeGuideText).toBe("Guide");
    expect(result.materials).toBe("Cotton");
    expect(result.careInstructions).toBe("Wash");
    expect(result.productionNote).toBe("Note");
  });
});
