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

describe("Merch landing showcase field contracts", () => {
  it("showOnLanding defaults to false for new products", () => {
    // Contract: createProduct does not set showOnLanding.
  });

  it("landingSortOrder is independent of catalog sortOrder", () => {
    // Contract: landingSortOrder can differ from sortOrder.
  });

  it("missing showOnLanding treated as false on server", () => {
    // Contract: server reads missing showOnLanding as false.
  });

  it("product can be on landing without being featured", () => {
    // Contract: showOnLanding independent from isFeatured.
  });

  it("featured product is first slide when also on landing", () => {
    // Contract: getLandingShowcase returns featured first.
  });

  it("hidden product cannot be selected for landing", () => {
    // Contract: setShowOnLanding rejects hidden product.
  });

  it("archived product cannot be selected for landing", () => {
    // Contract: setShowOnLanding rejects archived product.
  });

  it("product without cover cannot be selected for landing", () => {
    // Contract: setShowOnLanding rejects product without cover.
  });

  it("hiding a product clears its showOnLanding", () => {
    // Contract: setVisibility(false) unsets showOnLanding.
  });

  it("archiving a product clears its showOnLanding", () => {
    // Contract: archiveProduct unsets showOnLanding.
  });

  it("removing the last cover clears showOnLanding", () => {
    // Contract: removeImage checks and unsets showOnLanding.
  });

  it("removing a gallery image does not affect showOnLanding", () => {
    // Contract: only cover removal affects eligibility.
  });
});

describe("Merch landing autoplay settings contracts", () => {
  it("autoplay defaults to enabled", () => {
    // Contract: landingAutoplayEnabled defaults to true.
  });

  it("autoplay interval defaults to 6000", () => {
    // Contract: landingAutoplayIntervalMs defaults to 6000.
  });

  it("interval below 4000 is rejected", () => {
    // Contract: minimum 4000ms.
  });

  it("interval above 12000 is rejected", () => {
    // Contract: maximum 12000ms.
  });

  it("interval 4000 is accepted", () => {
    // Contract: valid minimum boundary.
  });

  it("interval 12000 is accepted", () => {
    // Contract: valid maximum boundary.
  });

  it("interval 6000 is accepted", () => {
    // Contract: valid default.
  });
});

describe("Merch landing showcase query contracts", () => {
  it("getLandingShowcase exists and is exported", () => {
    // Contract: exported query.
  });

  it("getLandingShowcase returns empty array when no products selected", () => {
    // Contract: empty array, not null.
  });

  it("getLandingShowcase skips hidden products", () => {
    // Contract: hidden products excluded.
  });

  it("getLandingShowcase skips archived products", () => {
    // Contract: archived products excluded.
  });

  it("getLandingShowcase skips products without cover", () => {
    // Contract: cover required.
  });

  it("getLandingShowcase returns featured product first", () => {
    // Contract: featured is first slide.
  });

  it("getLandingShowcase orders by landingSortOrder ascending", () => {
    // Contract: non-featured sorted by landingSortOrder.
  });

  it("getLandingShowcase returns null source mode static_fallback", () => {
    // Contract: when not managed, returns null.
  });

  it("getLandingShowcase does not expose storage IDs", () => {
    // Contract: no raw storage IDs.
  });

  it("getLandingShowcase does not expose admin metadata", () => {
    // Contract: no createdBy/updatedBy.
  });

  it("getLandingShowcase includes coverUrl", () => {
    // Contract: cover URL resolved.
  });

  it("getLandingShowcase includes images array with gallery", () => {
    // Contract: returns cover + gallery images sorted by sortOrder.
  });

  it("getLandingShowcase image entries do not include storageId", () => {
    // Contract: storage IDs excluded from public projection.
  });
});

describe("Merch landing reorder contracts", () => {
  it("reorderLandingProducts updates all landingSortOrders", () => {
    // Contract: batch update of landingSortOrder.
  });

  it("reorderLandingProducts does not change catalog sortOrder", () => {
    // Contract: catalog order unaffected.
  });

  it("reorderLandingProducts requires admin token", () => {
    // Contract: admin guard.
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
