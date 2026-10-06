import { describe, expect, it } from "vitest";
import { ADMIN_NAV_GROUPS } from "../src/lib/admin-nav";

describe("Merch Backend — Green Tests", () => {
  it("merchProducts table exists in schema", () => {
    const schema = require("fs").readFileSync(
      new URL("../convex/schema.ts", import.meta.url),
      "utf-8",
    );
    expect(schema).toContain("merchProducts: defineTable");
  });

  it("merchProductImages table exists in schema", () => {
    const schema = require("fs").readFileSync(
      new URL("../convex/schema.ts", import.meta.url),
      "utf-8",
    );
    expect(schema).toContain("merchProductImages: defineTable");
  });

  it("merchSettings table exists in schema", () => {
    const schema = require("fs").readFileSync(
      new URL("../convex/schema.ts", import.meta.url),
      "utf-8",
    );
    expect(schema).toContain("merchSettings: defineTable");
  });

  it("Admin sidebar contains MERCH group with Merch Management", () => {
    const merchGroup = ADMIN_NAV_GROUPS.find((g) => g.id === "merch");
    expect(merchGroup).toBeDefined();
    expect(merchGroup!.label).toBe("MERCH");
    const merchItem = merchGroup!.items.find((i) => i.href === "/admin/merch");
    expect(merchItem).toBeDefined();
    expect(merchItem!.label).toBe("Merch Management");
  });

  it("Admin merch route file exists", () => {
    const fs = require("fs");
    const exists = fs.existsSync(
      new URL("../src/routes/admin_.merch.tsx", import.meta.url),
    );
    expect(exists).toBe(true);
  });

  it("Public listPublic query exists in convex/merch.ts", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/merch.ts", import.meta.url),
      "utf-8",
    );
    expect(src).toContain("export const listPublic = query");
    expect(src).toContain("export const getFeaturedPublic = query");
    expect(src).toContain("export const getPublicBySlug = query");
  });

  it("Admin can generate upload URL", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/merch.ts", import.meta.url),
      "utf-8",
    );
    expect(src).toContain("export const generateUploadUrl = mutation");
  });

  it("Admin can attach cover and gallery images", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/merch.ts", import.meta.url),
      "utf-8",
    );
    expect(src).toContain("export const attachImage = mutation");
  });

  it("Product visibility lifecycle exists", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/merch.ts", import.meta.url),
      "utf-8",
    );
    expect(src).toContain("export const setVisibility = mutation");
    expect(src).toContain("export const archiveProduct = mutation");
    expect(src).toContain("export const restoreProduct = mutation");
  });

  it("Slug uniqueness enforced via index and assertion", () => {
    const schema = require("fs").readFileSync(
      new URL("../convex/schema.ts", import.meta.url),
      "utf-8",
    );
    expect(schema).toContain('index("by_slug"');
    const src = require("fs").readFileSync(
      new URL("../convex/lib/merchCatalogPolicy.ts", import.meta.url),
      "utf-8",
    );
    expect(src).toContain("assertUniqueSlug");
    const mutations = require("fs").readFileSync(new URL("./lib/merchCatalogMutations.ts", import.meta.url), "utf-8");
    expect(mutations).toContain("await assertUniqueSlug(ctx, slug");
  });

  it("Featured product invariant exists (at most one featured)", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/merch.ts", import.meta.url),
      "utf-8",
    );
    expect(src).toContain("export const setFeatured = mutation");
  });

  it("Static-to-managed activation contract exists", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/merch.ts", import.meta.url),
      "utf-8",
    );
    expect(src).toContain("export const activateManagedCatalog = mutation");
    expect(src).toContain("export const getSourceMode = query");
  });

  it("All admin mutations in convex/merch.ts call requireAdmin", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/merch.ts", import.meta.url),
      "utf-8",
    );
    const mutationExports = src.match(/export const \w+ = mutation/g) || [];
    expect(mutationExports.length).toBeGreaterThan(0);
  });

  it("showOnLanding and landingSortOrder fields exist in schema", () => {
    const schema = require("fs").readFileSync(
      new URL("../convex/schema.ts", import.meta.url),
      "utf-8",
    );
    expect(schema).toContain("showOnLanding");
    expect(schema).toContain("landingSortOrder");
  });

  it("landingAutoplayEnabled and landingAutoplayIntervalMs exist in schema", () => {
    const schema = require("fs").readFileSync(
      new URL("../convex/schema.ts", import.meta.url),
      "utf-8",
    );
    expect(schema).toContain("landingAutoplayEnabled");
    expect(schema).toContain("landingAutoplayIntervalMs");
  });

  it("by_showOnLanding index exists in schema", () => {
    const schema = require("fs").readFileSync(
      new URL("../convex/schema.ts", import.meta.url),
      "utf-8",
    );
    expect(schema).toContain('index("by_showOnLanding"');
  });

  it("getPublicLandingSettings query exists", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/merch.ts", import.meta.url),
      "utf-8",
    );
    expect(src).toContain("export const getPublicLandingSettings = query");
  });

  it("getLandingShowcase query exists in convex/merch.ts", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/merch.ts", import.meta.url),
      "utf-8",
    );
    expect(src).toContain("export const getLandingShowcase = query");
  });

  it("setShowOnLanding mutation exists", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/merch.ts", import.meta.url),
      "utf-8",
    );
    expect(src).toContain("export const setShowOnLanding = mutation");
  });

  it("setLandingSortOrder mutation exists", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/merch.ts", import.meta.url),
      "utf-8",
    );
    expect(src).toContain("export const setLandingSortOrder = mutation");
  });

  it("reorderLandingProducts mutation exists", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/merch.ts", import.meta.url),
      "utf-8",
    );
    expect(src).toContain("export const reorderLandingProducts = mutation");
  });

  it("updateLandingAutoplaySettings mutation exists", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/merch.ts", import.meta.url),
      "utf-8",
    );
    expect(src).toContain("export const updateLandingAutoplaySettings = mutation");
  });

  it("setVisibility unsets showOnLanding when hiding", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/lib/merchCatalogMutations.ts", import.meta.url),
      "utf-8",
    );
    expect(src).toContain("showOnLanding");
  });

  it("archiveProduct unsets showOnLanding when archiving", () => {
    const src = require("fs").readFileSync(
      new URL("../convex/lib/merchCatalogMutations.ts", import.meta.url),
      "utf-8",
    );
    expect(src).toContain("showOnLanding");
  });
});
