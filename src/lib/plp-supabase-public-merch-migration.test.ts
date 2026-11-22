import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  "supabase/migrations/20261122153000_plp_public_merch_catalog_dev.sql",
  "utf8",
);
const contract = readFileSync("scripts/migrations/test_plp_public_merch_catalog_dev.sql", "utf8");
const rollback = readFileSync(
  "scripts/migrations/rollback_plp_public_merch_catalog_dev.sql",
  "utf8",
);

describe("Supabase DEV managed merch catalog contract", () => {
  it("projects source IDs, variants, images, and source payload into typed tables", () => {
    expect(migration).toContain("plp_domain.merch_products");
    expect(migration).toContain("plp_domain.merch_product_images");
    expect(migration).toContain("plp_domain.merch_product_variants");
    expect(migration).toContain("plp_domain.merch_settings");
    expect(migration).toContain("source_run_id");
    expect(migration).toContain("source_payload");
    expect(migration).toContain("visible PLP merch product image has no verified DEV R2 public alias");
    expect(migration).toContain("merchProducts");
    expect(migration).toContain("merchProductImages");
    expect(migration).toContain("merchProductVariants");
    expect(migration).toContain("merchSettings");
    expect(contract).toContain("Public merch source mode disagrees with typed settings");
  });

  it("serves only visible catalog fields and R2 aliases under read-only grants", () => {
    expect(migration).toContain("public.plp_public_merch_catalog_v1()");
    expect(migration).toMatch(
      /CREATE OR REPLACE FUNCTION public\.plp_public_merch_catalog_v1\(\)[\s\S]*?SECURITY DEFINER SET search_path = ''/,
    );
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.plp_public_merch_catalog_v1() FROM PUBLIC,anon,authenticated,service_role");
    expect(migration).toContain("product.is_visible IS TRUE");
    expect(migration).toContain("product.archived_at_ms IS NULL");
    expect(migration).toContain("public_media_id");
    expect(migration).toContain("plp_public_merch_signal_v1");
    expect(migration).toContain(
      "GRANT EXECUTE ON FUNCTION public.plp_public_merch_catalog_v1() TO anon,authenticated",
    );
    expect(migration).toContain("plp_domain.merch_product_images");
    expect(contract).toContain("Private merch metadata leaked from the public catalog");
    expect(rollback).toContain("refusing rollback after Supabase merch writes");
  });
});
