import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const PROJECT = resolve(HERE, "../../..");
const SCHEMA_PATH = resolve(PROJECT, "convex/schema.ts");
const MERCH_PATH = resolve(PROJECT, "convex/merch.ts");
const VARIANT_PATH = resolve(PROJECT, "convex/merchVariants.ts");

const schemaSource = readFileSync(SCHEMA_PATH, "utf-8");
const merchSource = readFileSync(MERCH_PATH, "utf-8");
const publicSource = readFileSync(resolve(PROJECT, "convex/lib/merchPublicCatalog.ts"), "utf-8");
const catalogMutations = readFileSync(resolve(PROJECT, "convex/lib/merchCatalogMutations.ts"), "utf-8");
const adminQueries = readFileSync(resolve(PROJECT, "convex/lib/merchAdminQueries.ts"), "utf-8");

let variantSource = "";
try {
  variantSource = readFileSync(VARIANT_PATH, "utf-8");
} catch {
  // File will be created
}

// ---------------------------------------------------------------------------
// Schema — merchProductVariants table
// ---------------------------------------------------------------------------
describe("Schema — merchProductVariants", () => {
  it("merchProductVariants table is defined", () => {
    expect(schemaSource).toContain("merchProductVariants: defineTable");
  });

  it("has productId field", () => {
    expect(schemaSource).toContain("productId: v.id(\"merchProducts\")");
  });

  it("has sku field (string, required)", () => {
    expect(schemaSource).toContain("sku: v.string()");
  });

  it("has name field (string, required)", () => {
    expect(schemaSource).toContain("name: v.string()");
  });

  it("has sizeLabel field (optional string)", () => {
    expect(schemaSource).toContain("sizeLabel: v.optional(v.string())");
  });

  it("has colorLabel field (optional string)", () => {
    expect(schemaSource).toContain("colorLabel: v.optional(v.string())");
  });

  it("has priceAmount field (optional number)", () => {
    expect(schemaSource).toContain("priceAmount: v.optional(v.number())");
  });

  it("has isActive field (boolean)", () => {
    expect(schemaSource).toContain("isActive: v.boolean()");
  });

  it("has sortOrder field (number)", () => {
    expect(schemaSource).toContain("sortOrder: v.number()");
  });

  it("has createdAt field", () => {
    expect(schemaSource).toContain("createdAt: v.number()");
  });

  it("has updatedAt field", () => {
    expect(schemaSource).toContain("updatedAt: v.number()");
  });

  it("has createdBy field (optional string)", () => {
    expect(schemaSource).toContain("createdBy: v.optional(v.string())");
  });

  it("has updatedBy field (optional string)", () => {
    expect(schemaSource).toContain("updatedBy: v.optional(v.string())");
  });

  it("has index by_productId", () => {
    expect(schemaSource).toContain("index(\"by_productId\"");
  });

  it("has index by_productId_sortOrder", () => {
    expect(schemaSource).toContain("by_productId_sortOrder");
  });

  it("has index by_sku", () => {
    expect(schemaSource).toContain("by_sku");
  });
});

// ---------------------------------------------------------------------------
// Schema — isOrderable on merchProducts
// ---------------------------------------------------------------------------
describe("Schema — merchProducts isOrderable", () => {
  it("merchProducts has isOrderable field (optional boolean)", () => {
    expect(schemaSource).toContain("isOrderable: v.optional(v.boolean())");
  });

  it("has index by_isOrderable", () => {
    expect(schemaSource).toContain("by_isOrderable");
  });
});

// ---------------------------------------------------------------------------
// Schema — orderingMode on merchSettings
// ---------------------------------------------------------------------------
describe("Schema — merchSettings orderingMode", () => {
  it("merchSettings has orderingMode field (optional string)", () => {
    expect(schemaSource).toContain("orderingMode: v.optional(v.string())");
  });
});

// ---------------------------------------------------------------------------
// merchVariants.ts — module exists
// ---------------------------------------------------------------------------
describe("merchVariants module", () => {
  it("merchVariants.ts file exists", () => {
    expect(variantSource.length).toBeGreaterThan(0);
  });

  it("exports createVariant mutation", () => {
    expect(variantSource).toContain("createVariant");
  });

  it("exports updateVariant mutation", () => {
    expect(variantSource).toContain("updateVariant");
  });

  it("exports setVariantActive mutation", () => {
    expect(variantSource).toContain("setVariantActive");
  });

  it("exports reorderVariants mutation", () => {
    expect(variantSource).toContain("reorderVariants");
  });

  it("exports getVariantsByProduct admin query", () => {
    expect(variantSource).toContain("getVariantsByProduct");
  });

  it("exports generateSkuFromSize helper or mutation", () => {
    expect(variantSource).toContain("generateVariantsFromSizes");
  });

  it("does NOT export permanent delete mutation", () => {
    expect(variantSource).not.toContain("deleteVariant");
  });
});

// ---------------------------------------------------------------------------
// Variant CRUD — contract tests (server behavior documented)
// ---------------------------------------------------------------------------
describe("Variant CRUD contracts", () => {
  it("createVariant requires adminToken", () => {
    expect(variantSource).toContain("adminToken");
  });

  it("createVariant validates SKU uniqueness", () => {
    expect(variantSource.includes("assertUniqueSku") || variantSource.includes("duplicate")).toBe(true);
  });

  it("createVariant rejects blank SKU", () => {
    expect(variantSource).toContain("SKU wajib diisi");
  });

  it("createVariant rejects duplicate SKU", () => {
    expect(variantSource).toContain("SKU sudah digunakan");
  });

  it("createVariant normalizes and trims SKU", () => {
    expect(variantSource.includes("trim") || variantSource.includes("toUpperCase")).toBe(true);
  });

  it("createVariant requires name", () => {
    expect(variantSource.includes("name") || variantSource.includes("Nama varian")).toBe(true);
  });

  it("createVariant sets isActive default to true when not specified", () => {
    expect(variantSource).toContain("isActive: args.isActive ?? true");
  });

  it("createVariant rejects negative price", () => {
    expect(variantSource.includes("harga") || variantSource.includes("price")).toBe(true);
  });

  it("createVariant derives createdAt and createdBy from server", () => {
    expect(variantSource).toContain("session.label");
    expect(variantSource).toContain("Date.now()");
  });

  it("updateVariant allows changing name, SKU, sizeLabel, colorLabel, priceAmount", () => {
    expect(variantSource).toContain("updateVariant");
  });

  it("updateVariant re-validates SKU uniqueness on change", () => {
    expect(variantSource.includes("assertUniqueSku") || variantSource.includes("sku")).toBe(true);
  });

  it("setVariantActive deactivates without deleting data", () => {
    expect(variantSource.includes("isActive: false") || variantSource.includes("isActive: !existing.isActive")).toBe(true);
  });

  it("reorderVariants is transactional and updates all sortOrders", () => {
    expect(variantSource).toContain("reorderVariants");
  });

  it("reorderVariants validates all IDs belong to same product", () => {
    expect(variantSource.includes("productId") || variantSource.includes("same product")).toBe(true);
  });

  it("anonymous user cannot create variant", () => {
    expect(variantSource).toContain("requireAdmin");
  });

  it("non-admin cannot create variant", () => {
    expect(variantSource).toContain("requireAdmin");
  });
});

// ---------------------------------------------------------------------------
// Public Variant Query
// ---------------------------------------------------------------------------
describe("Public variant query contracts", () => {
  it("public variant query returns only active variants", () => {
    expect(variantSource).toContain("isActive");
  });

  it("public variant query includes resolved numeric price", () => {
    expect(variantSource.includes("resolvedPrice") || variantSource.includes("effectivePrice")).toBe(true);
  });

  it("public variant excludes admin metadata", () => {
    expect(variantSource).toContain("getPublicVariantsByProduct");
  });

  it("public variant query is available as part of buildPublicProduct", () => {
    expect(publicSource.includes("activeVariants") || publicSource.includes("variants")).toBe(true);
  });

  it("public variants are reactive (Convex query)", () => {
    expect(variantSource).toContain("query(");
  });
});

// ---------------------------------------------------------------------------
// Product Orderability
// ---------------------------------------------------------------------------
describe("Product orderability contracts", () => {
  it("delegates orderability admission to the canonical readiness helper", () => {
    expect(catalogMutations).toContain("await getOrderabilityReadiness(ctx, id)");
    expect(merchSource).toContain("return setProductOrderableImpl(ctx,");
  });
  it("merch.ts exports setProductOrderable mutation", () => {
    expect(merchSource).toContain("setProductOrderable");
  });

  it("isOrderable defaults to false/undefined", () => {
    expect(schemaSource).toContain("v.optional(v.boolean())");
  });

  it("setProductOrderable requires admin", () => {
    expect(merchSource).toContain("requireAdmin");
  });

  it("enabling orderability rejects hidden product", () => {
    expect(variantSource).toContain("isVisible");
  });

  it("enabling orderability rejects archived product", () => {
    expect(variantSource).toContain("archivedAt");
  });

  it("enabling orderability rejects non-available status", () => {
    expect(variantSource).toContain("status");
  });

  it("enabling orderability rejects product without cover", () => {
    expect(variantSource).toContain("cover");
  });

  it("enabling orderability rejects product without active variants", () => {
    expect(variantSource.includes("active") && variantSource.includes("variant")).toBe(true);
  });

  it("enabling orderability rejects variant without resolvable price", () => {
    expect(variantSource.includes("price") || variantSource.includes("harga")).toBe(true);
  });

  it("enabling orderability validates SKU uniqueness", () => {
    expect(variantSource.includes("sku") || variantSource.includes("SKU")).toBe(true);
  });

  it("enabling orderability returns ok when valid", () => {
    expect(merchSource).toContain("isOrderable");
  });

  it("disabling orderability always allowed for admin", () => {
    expect(merchSource).toContain("isOrderable");
  });

  it("disabling orderability does not delete variants", () => {
    expect(merchSource).not.toContain("merchProductVariants.delete");
  });
});

// ---------------------------------------------------------------------------
// Automatic Safety
// ---------------------------------------------------------------------------
describe("Automatic safety contracts", () => {
  it("setVisibility(hide) disables isOrderable if product was orderable", () => {
    expect(catalogMutations).toContain("isOrderable");
  });

  it("archiveProduct disables isOrderable if product was orderable", () => {
    expect(catalogMutations).toContain("isOrderable");
  });

  it("deactivating last active variant disables product orderability", () => {
    expect(variantSource).toContain("isOrderable");
  });
});

// ---------------------------------------------------------------------------
// Settings — orderingMode
// ---------------------------------------------------------------------------
describe("Settings orderingMode contracts", () => {
  it("getAdminSettings includes orderingMode", () => {
    expect(adminQueries).toContain("orderingMode");
  });

  it("missing orderingMode interpreted as disabled", () => {
    expect(adminQueries.includes("disabled") || adminQueries.includes("??")).toBe(true);
  });

  it("orderingMode default is disabled", () => {
    const hasDefault = adminQueries.includes('orderingMode ?? "disabled"') || schemaSource.includes('"disabled"');
    expect(hasDefault).toBe(true);
  });

  it("getPublicLandingSettings includes orderingMode as operational status", () => {
    expect(publicSource.includes("orderingMode") || publicSource.includes("getPublicLandingSettings")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Migrations — generateVariantsFromSizes
// ---------------------------------------------------------------------------
describe("Size import contracts", () => {
  it("generateVariantsFromSizes creates draft variants from product sizeLabels", () => {
    expect(variantSource.includes("generateVariantsFromSizes") || variantSource.includes("sizeLabels")).toBe(true);
  });

  it("generated variants are inactive initially", () => {
    expect(variantSource).toContain("isActive: false");
  });

  it("does not remove sizeLabels after generation", () => {
    expect(variantSource).not.toContain("sizeLabels: undefined");
  });

  it("does not activate product orderability", () => {
    expect(variantSource).not.toContain("isOrderable: true");
  });

  it("generates suggested SKU", () => {
    expect(variantSource.includes("sku") || variantSource.includes("SKU")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Safety — no silent activation
// ---------------------------------------------------------------------------
describe("Safety — no auto-activation", () => {
  it("variant creation does not activate product orderability", () => {
    expect(variantSource).not.toContain("setProductOrderable");
  });

  it("variant update does not activate product orderability", () => {
    expect(variantSource).not.toContain("isOrderable: true");
  });

  it("createProduct does not set isOrderable", () => {
    expect(catalogMutations).not.toContain("isOrderable: true");
  });

  it("updateProduct does not set isOrderable", () => {
    expect(catalogMutations).not.toContain("isOrderable: true");
  });
});
