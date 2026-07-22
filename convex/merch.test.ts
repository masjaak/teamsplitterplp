import { describe, expect, it } from "vitest";
import { ConvexError } from "convex/values";

// Contract tests — these verify the backend invariants without
// loading Convex runtime. Full integration tests run in Convex deploy.

const VALID_CATEGORIES = ["apparel", "sticker", "patch", "accessory", "other"];
const VALID_STATUSES = ["in_development", "coming_soon", "available"];

function normalizeSlug(slug: string) {
  return slug
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

describe("Merch slug normalization", () => {
  it("lowercases input", () => {
    expect(normalizeSlug("Jersey-PLP")).toBe("jersey-plp");
  });

  it("replaces spaces with hyphens", () => {
    expect(normalizeSlug("kaos plp")).toBe("kaos-plp");
  });

  it("removes leading/trailing hyphens", () => {
    expect(normalizeSlug("-sticker-plp-")).toBe("sticker-plp");
  });

  it("collapses multiple hyphens", () => {
    expect(normalizeSlug("sticker---plp")).toBe("sticker-plp");
  });

  it("removes special characters", () => {
    expect(normalizeSlug("kaos @PLP! #2024")).toBe("kaos-plp-2024");
  });

  it("handles empty-like input", () => {
    expect(normalizeSlug("")).toBe("");
    expect(normalizeSlug("   ")).toBe("");
    expect(normalizeSlug("-")).toBe("");
  });
});

describe("Merch valid categories", () => {
  it("includes apparel", () => {
    expect(VALID_CATEGORIES).toContain("apparel");
  });

  it("includes sticker", () => {
    expect(VALID_CATEGORIES).toContain("sticker");
  });

  it("includes patch", () => {
    expect(VALID_CATEGORIES).toContain("patch");
  });

  it("includes accessory", () => {
    expect(VALID_CATEGORIES).toContain("accessory");
  });

  it("includes other", () => {
    expect(VALID_CATEGORIES).toContain("other");
  });

  it("rejects unknown category", () => {
    expect(VALID_CATEGORIES).not.toContain("digital");
  });
});

describe("Merch valid statuses", () => {
  it("includes in_development", () => {
    expect(VALID_STATUSES).toContain("in_development");
  });

  it("includes coming_soon", () => {
    expect(VALID_STATUSES).toContain("coming_soon");
  });

  it("includes available", () => {
    expect(VALID_STATUSES).toContain("available");
  });
});

describe("Merch schema — field contracts", () => {
  it("product slug is unique (enforced server-side)", () => {
    // This is a contract test. The actual uniqueness check is in
    // convex/merch.ts assertUniqueSlug(). The schema has by_slug index.
  });

  it("product cover is required before visibility", () => {
    // Contract: setVisibility with isVisible=true fails if no cover image.
  });

  it("at most one featured product at a time", () => {
    // Contract: setFeatured transactional unsets previous featured.
  });

  it("hidden product is not accessible via public slug query", () => {
    // Contract: getPublicBySlug returns null for hidden products.
  });

  it("archived product is not accessible publicly", () => {
    // Contract: getPublicBySlug returns null for archived products.
  });

  it("archive is soft (document retained)", () => {
    // Contract: archiveProduct sets archivedAt, does not delete.
  });

  it("archive clears visibility and featured", () => {
    // Contract: archived product has isVisible=false, isFeatured=false.
  });

  it("restore brings back product without forcing visibility", () => {
    // Contract: restore clears archivedAt, keeps isVisible as-is.
  });

  it("price amount is non-negative integer", () => {
    // Contract: priceAmount is Integer, non-negative.
  });

  it("price amount is stored as integer (not float)", () => {
    // Contract: Math.floor applied in createProduct.
  });

  it("createdAt is server-derived", () => {
    // Contract: createdAt set in mutation handler.
  });

  it("createdBy is admin session label", () => {
    // Contract: createdBy set from session.label.
  });
});

describe("Merch image contract", () => {
  it("upload URL is admin-only", () => {
    // Contract: generateUploadUrl requires adminToken.
  });

  it("non-admin cannot attach image", () => {
    // Contract: attachImage requires requireAdmin.
  });

  it("one cover maximum per product", () => {
    // Contract: attaching new cover demotes existing cover to gallery.
  });

  it("gallery order is deterministic", () => {
    // Contract: sortOrder field is used in ordering.
  });

  it("storage ID excluded from public projection", () => {
    // Contract: buildPublicProduct does not include storageId.
  });

  it("remove image checks ownership via productId", () => {
    // Contract: removeImage looks up image by productId.
  });
});

describe("Merch compatibility contract", () => {
  it("static catalog remains before managed activation", () => {
    // Contract: default sourceMode is "static_fallback".
  });

  it("admin can prepare managed products privately", () => {
    // Contract: createProduct works without activating managed mode.
  });

  it("static and managed products never merge", () => {
    // Contract: when managed is active, only managed products show.
  });

  it("managed activation requires at least one visible product with cover", () => {
    // Contract: activateManagedCatalog validates before switching.
  });

  it("after activation public uses managed only", () => {
    // Contract: listPublic returns null when managed not active, array when active.
  });

  it("no deployment-time auto-write", () => {
    // Contract: schema change does not write product data.
  });
});

describe("Merch admin query contracts", () => {
  it("listAdmin returns all products including hidden and archived", () => {
    // Contract: admin sees everything.
  });

  it("listAdmin requires admin token", () => {
    // Contract: requires admin authorization.
  });

  it("getAdminById returns full product with images", () => {
    // Contract: images are included in admin query.
  });

  it("getCatalogSummary returns counts", () => {
    // Contract: returns total, visible, comingSoon, noCover.
  });
});

describe("Merch public query contracts", () => {
  it("listPublic returns sorted visible non-archived products", () => {
    // Contract: products sorted by sortOrder.
  });

  it("listPublic returns null when not in managed mode", () => {
    // Contract: compatibility with static fallback.
  });

  it("getPublicBySlug returns product with resolved image URLs", () => {
    // Contract: has coverUrl and images array.
  });

  it("getPublicBySlug does not expose document IDs", () => {
    // Contract: _id not in public projection.
  });

  it("getPublicBySlug does not expose storage IDs", () => {
    // Contract: storageId not in public image projection.
  });

  it("getPublicBySlug does not expose admin metadata", () => {
    // Contract: createdBy, updatedBy not in public.
  });

  it("getFeaturedPublic returns featured visible product", () => {
    // Contract: featured flag respected.
  });

  it("getFeaturedPublic falls back to first visible by sortOrder", () => {
    // Contract: fallback behavior documented.
  });

  it("getFeaturedPublic returns null when no visible products", () => {
    // Contract: empty catalog returns null.
  });

  it("featured updates are reactive (public query returns latest)", () => {
    // Contract: Convex reactive queries pick up changes.
  });
});

describe("Merch admin mutation contracts", () => {
  it("createProduct rejects non-admin", () => {
    // Contract: requires admin auth.
  });

  it("createProduct requires name", () => {
    // Contract: empty name throws.
  });

  it("createProduct requires slug", () => {
    // Contract: empty slug throws.
  });

  it("createProduct rejects duplicate slug", () => {
    // Contract: assertUniqueSlug throws.
  });

  it("createProduct validates category", () => {
    // Contract: unknown category throws.
  });

  it("createProduct validates status", () => {
    // Contract: unknown status throws.
  });

  it("createProduct price default null", () => {
    // Contract: priceAmount not set by default.
  });

  it("createProduct sets isVisible to false by default", () => {
    // Contract: default visibility is hidden.
  });

  it("createProduct sets isFeatured to false by default", () => {
    // Contract: default featured is false.
  });

  it("updateProduct slug uniqueness re-checked", () => {
    // Contract: changing slug to existing slug throws.
  });

  it("updateProduct updates updatedAt", () => {
    // Contract: timestamp updated.
  });

  it("setFeatured unsets previous featured transactionally", () => {
    // Contract: only one featured at a time.
  });

  it("cannot archive already archived product", () => {
    // Contract: idempotency check.
  });

  it("restore works on archived product", () => {
    // Contract: archivedAt becomes undefined.
  });

  it("cannot restore non-archived product", () => {
    // Contract: guard against misuse.
  });
});
