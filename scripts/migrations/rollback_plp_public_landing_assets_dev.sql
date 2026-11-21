-- DEV-only rollback for the public landing asset descriptor slice.
BEGIN;

DROP TRIGGER IF EXISTS plp_public_landing_assets_source_invalidation
  ON plp_domain.landing_image_assets;
DROP TRIGGER IF EXISTS plp_public_landing_assets_media_invalidation
  ON plp_runtime.media_assets;
DROP FUNCTION IF EXISTS plp_runtime.invalidate_public_landing_assets_v1();

DO $publication$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public'
      AND tablename='plp_public_landing_assets_invalidation_v1'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime DROP TABLE public.plp_public_landing_assets_invalidation_v1';
  END IF;
END
$publication$;

DROP FUNCTION IF EXISTS public.plp_public_landing_assets_v1();
DROP FUNCTION IF EXISTS plp_runtime.public_landing_assets_internal_v1();
DROP TABLE IF EXISTS public.plp_public_landing_assets_invalidation_v1;

COMMIT;
