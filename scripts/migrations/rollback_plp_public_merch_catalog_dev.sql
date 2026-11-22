-- Disable the staged catalog surface without touching the immutable source archive or R2 bytes.
BEGIN;
DO $guard$
BEGIN
  IF EXISTS (SELECT 1 FROM plp_domain.merch_products WHERE record_origin='supabase_write')
    OR EXISTS (SELECT 1 FROM plp_domain.merch_product_images WHERE record_origin='supabase_write')
    OR EXISTS (SELECT 1 FROM plp_domain.merch_product_variants WHERE record_origin='supabase_write')
    OR EXISTS (SELECT 1 FROM plp_domain.merch_settings WHERE record_origin='supabase_write') THEN
    RAISE EXCEPTION 'refusing rollback after Supabase merch writes';
  END IF;
END $guard$;

DROP TRIGGER IF EXISTS merch_settings_public_signal ON plp_domain.merch_settings;
DROP TRIGGER IF EXISTS merch_variants_public_signal ON plp_domain.merch_product_variants;
DROP TRIGGER IF EXISTS merch_images_public_signal ON plp_domain.merch_product_images;
DROP TRIGGER IF EXISTS merch_products_public_signal ON plp_domain.merch_products;
DROP FUNCTION IF EXISTS plp_app.sync_public_merch_signal_v1();
DROP FUNCTION IF EXISTS public.plp_public_merch_catalog_v1();
DROP FUNCTION IF EXISTS plp_app.public_merch_catalog_internal_v1();
DROP FUNCTION IF EXISTS plp_app.public_merch_product_v1(text);

DO $publication$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime'
    AND schemaname='public' AND tablename='plp_public_merch_signal_v1') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime DROP TABLE public.plp_public_merch_signal_v1';
  END IF;
END $publication$;
DROP TABLE IF EXISTS public.plp_public_merch_signal_v1;
DROP TABLE IF EXISTS plp_domain.merch_product_variants;
DROP TABLE IF EXISTS plp_domain.merch_product_images;
DROP TABLE IF EXISTS plp_domain.merch_settings;
DROP TABLE IF EXISTS plp_domain.merch_products;

-- Public merch aliases remain inert; the restored resolver only accepts landing assets.
CREATE OR REPLACE FUNCTION public.plp_media_public_lookup_v1(p_public_media_id uuid,p_bucket text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $function$
  SELECT jsonb_build_object('r2_bucket',media.r2_bucket,'r2_object_key',media.r2_object_key,
    'mime_type',media.mime_type,'byte_count',media.byte_count)
  FROM plp_runtime.media_assets media
  WHERE p_bucket IN ('plp-media-dev','plp-media-prod') AND media.public_media_id=p_public_media_id
    AND media.r2_bucket=p_bucket AND media.public_media_id IS NOT NULL
    AND media.r2_object_key='convex/'||media.convex_storage_id AND media.public_access_enabled IS FALSE
    AND media.mime_type IN ('image/jpeg','image/png','image/webp') AND media.byte_count>0
    AND EXISTS (SELECT 1 FROM plp_domain.landing_image_assets asset
      WHERE asset.is_active IS TRUE AND (
        (asset.storage_id=media.convex_storage_id AND jsonb_array_length(CASE
          WHEN jsonb_typeof(asset.images)='array' THEN asset.images ELSE '[]'::jsonb END)=0)
        OR EXISTS(SELECT 1 FROM jsonb_array_elements(CASE
          WHEN jsonb_typeof(asset.images)='array' THEN asset.images ELSE '[]'::jsonb END) image
          WHERE image->>'storageId'=media.convex_storage_id
            AND coalesce(image->>'isActive','true') IN ('true','1'))))
  LIMIT 1
$function$;
REVOKE ALL ON FUNCTION public.plp_media_public_lookup_v1(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.plp_media_public_lookup_v1(uuid,text) TO service_role;
COMMIT;
