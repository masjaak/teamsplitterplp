-- Run after 20261122153000_plp_public_merch_catalog_dev.sql on Supabase DEV.
-- This contract is read-only and does not alter the imported catalog.
BEGIN;
DO $test$
DECLARE v_catalog jsonb; v_source_mode text; v_visible bigint; v_public bigint;
BEGIN
  v_catalog:=public.plp_public_merch_catalog_v1();
  SELECT source_mode INTO v_source_mode FROM plp_domain.merch_settings
    ORDER BY updated_at_ms,convex_id LIMIT 1;
  SELECT count(*) INTO v_visible FROM plp_domain.merch_products
    WHERE is_visible IS TRUE AND archived_at_ms IS NULL;
  IF v_catalog->>'sourceMode' IS DISTINCT FROM v_source_mode THEN
    RAISE EXCEPTION 'Public merch source mode disagrees with typed settings';
  END IF;
  IF v_source_mode='managed' THEN
    SELECT jsonb_array_length(v_catalog->'products') INTO v_public;
    IF v_public<>v_visible THEN RAISE EXCEPTION 'Managed public merch product count mismatch'; END IF;
  ELSIF jsonb_array_length(v_catalog->'products')<>0 OR v_catalog->'featuredProduct'<>'null'::jsonb THEN
    RAISE EXCEPTION 'Static merch mode exposed a managed product';
  END IF;
  IF v_catalog::text ~ 'storageId|source_payload|source_run_id|convex_id|r2_object_key|createdBy|updatedBy' THEN
    RAISE EXCEPTION 'Private merch metadata leaked from the public catalog';
  END IF;
  IF has_table_privilege('anon','plp_domain.merch_products','SELECT')
    OR has_table_privilege('authenticated','plp_domain.merch_product_images','SELECT')
    OR has_column_privilege('service_role','plp_domain.merch_products','source_payload','SELECT')
    OR has_table_privilege('anon','public.plp_public_merch_signal_v1','UPDATE')
    OR NOT has_function_privilege('anon','public.plp_public_merch_catalog_v1()','EXECUTE') THEN
    RAISE EXCEPTION 'Public merch RLS or function grants are not correct';
  END IF;
  IF v_source_mode='managed' AND EXISTS (
    SELECT 1 FROM plp_domain.merch_products product
    WHERE product.is_visible IS TRUE AND product.archived_at_ms IS NULL
      AND EXISTS (SELECT 1 FROM plp_domain.merch_product_images image
        WHERE image.product_id=product.convex_id AND image.role='cover')
      AND NOT EXISTS (SELECT 1 FROM plp_domain.merch_product_images image
        JOIN plp_runtime.media_assets media ON media.convex_storage_id=image.storage_id
        WHERE image.product_id=product.convex_id AND image.role='cover'
          AND media.r2_bucket='plp-media-dev' AND media.public_media_id IS NOT NULL)
  ) THEN RAISE EXCEPTION 'Visible managed product cover has no verified R2 alias'; END IF;
END
$test$;
ROLLBACK;
