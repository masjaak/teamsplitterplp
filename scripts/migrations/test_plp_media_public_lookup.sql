-- DEV-only contract regression. Roll back all synthetic rows.
BEGIN;

INSERT INTO plp_domain.landing_image_assets (
  convex_id, slot_key, label, alt_text, is_active, created_at_ms, updated_at_ms, storage_id, images
) VALUES
  ('media-test-public', 'home', 'Fixture', 'Fixture image', true, 1, 1, 'plp-test-media-public', NULL),
  ('media-test-inactive', 'home', 'Fixture', 'Inactive image', false, 1, 1, 'plp-test-media-inactive', NULL),
  ('media-test-nested', 'home', 'Fixture', 'Nested image', true, 1, 1, NULL,
    '[{"storageId":"plp-test-media-nested","isActive":true}]'::jsonb),
  ('media-test-nested-inactive', 'home', 'Fixture', 'Inactive nested image', true, 1, 1, NULL,
    '[{"storageId":"plp-test-media-nested-inactive","isActive":false}]'::jsonb);

INSERT INTO plp_runtime.media_assets (
  convex_storage_id, public_media_id, r2_bucket, r2_object_key, mime_type, byte_count, sha256,
  source_run_id, verified_at
) VALUES
  ('plp-test-media-public', '10000000-0000-4000-8000-000000000001', 'plp-media-dev', 'convex/plp-test-media-public', 'image/webp', 4, repeat('a', 64), '00000000-0000-0000-0000-000000000000', now()),
  ('plp-test-media-inactive', '10000000-0000-4000-8000-000000000002', 'plp-media-dev', 'convex/plp-test-media-inactive', 'image/webp', 4, repeat('b', 64), '00000000-0000-0000-0000-000000000000', now()),
  ('plp-test-media-nested', '10000000-0000-4000-8000-000000000003', 'plp-media-dev', 'convex/plp-test-media-nested', 'image/png', 4, repeat('c', 64), '00000000-0000-0000-0000-000000000000', now()),
  ('plp-test-media-nested-inactive', '10000000-0000-4000-8000-000000000004', 'plp-media-dev', 'convex/plp-test-media-nested-inactive', 'image/png', 4, repeat('d', 64), '00000000-0000-0000-0000-000000000000', now()),
  ('plp-test-media-private', NULL, 'plp-media-dev', 'convex/plp-test-media-private', 'image/jpeg', 4, repeat('e', 64), '00000000-0000-0000-0000-000000000000', now());

DO $$
DECLARE found jsonb;
BEGIN
  found := public.plp_media_public_lookup_v1('10000000-0000-4000-8000-000000000001', 'plp-media-dev');
  IF found->>'r2_object_key' IS DISTINCT FROM 'convex/plp-test-media-public' THEN
    RAISE EXCEPTION 'Active legacy landing media was not found';
  END IF;
  found := public.plp_media_public_lookup_v1('10000000-0000-4000-8000-000000000003', 'plp-media-dev');
  IF found->>'r2_object_key' IS DISTINCT FROM 'convex/plp-test-media-nested' THEN
    RAISE EXCEPTION 'Active nested landing media was not found';
  END IF;
  IF public.plp_media_public_lookup_v1('10000000-0000-4000-8000-000000000002', 'plp-media-dev') IS NOT NULL
    OR public.plp_media_public_lookup_v1('10000000-0000-4000-8000-000000000004', 'plp-media-dev') IS NOT NULL
    OR public.plp_media_public_lookup_v1('10000000-0000-4000-8000-000000000005', 'plp-media-dev') IS NOT NULL
    OR public.plp_media_public_lookup_v1('10000000-0000-4000-8000-000000000099', 'plp-media-dev') IS NOT NULL
    OR public.plp_media_public_lookup_v1('10000000-0000-4000-8000-000000000001', 'plp-media-prod') IS NOT NULL THEN
    RAISE EXCEPTION 'Inactive, unreferenced, or wrong-bucket media was returned';
  END IF;
  IF has_function_privilege('anon', 'public.plp_media_public_lookup_v1(uuid,text)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.plp_media_public_lookup_v1(uuid,text)', 'EXECUTE')
    OR NOT has_function_privilege('service_role', 'public.plp_media_public_lookup_v1(uuid,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Media lookup grants are not service-role-only';
  END IF;
END $$;

ROLLBACK;
