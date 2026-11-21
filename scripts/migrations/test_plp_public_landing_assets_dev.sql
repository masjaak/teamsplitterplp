-- DEV contract test. Transactionally update one fixture row and roll it back.
BEGIN;

DO $test$
DECLARE
  v_assets jsonb;
  v_asset_id text;
  v_stream_before double precision;
  v_stream_after double precision;
  v_asset jsonb;
  v_image jsonb;
BEGIN
  IF NOT has_function_privilege('anon','public.plp_public_landing_assets_v1()','EXECUTE')
    OR NOT has_schema_privilege('anon','plp_runtime','USAGE')
    OR NOT has_function_privilege('anon','plp_runtime.public_landing_assets_internal_v1()','EXECUTE')
    OR has_function_privilege('anon','public.plp_media_public_lookup_v1(uuid,text)','EXECUTE')
    OR has_table_privilege('anon','plp_runtime.media_assets','SELECT')
    OR NOT has_table_privilege('anon','public.plp_public_landing_assets_invalidation_v1','SELECT')
    OR has_table_privilege('anon','public.plp_public_landing_assets_invalidation_v1','INSERT') THEN
    RAISE EXCEPTION 'Public landing asset grants are not scoped';
  END IF;

  SELECT public.plp_public_landing_assets_v1() INTO v_assets;
  IF jsonb_typeof(v_assets->'assets')<>'array'
    OR jsonb_array_length(v_assets->'assets')=0
    OR jsonb_typeof(v_assets->'upcomingEventSlides')<>'array'
    OR jsonb_array_length(v_assets->'upcomingEventSlides')=0 THEN
    RAISE EXCEPTION 'Public landing media projection is empty or malformed';
  END IF;
  IF v_assets::text ~ '"(storageId|convex_id|convex_storage_id|r2_object_key|sha256)"' THEN
    RAISE EXCEPTION 'Private media identifiers leaked into the public asset projection';
  END IF;

  FOR v_asset IN
    SELECT value FROM jsonb_array_elements(v_assets->'assets') AS asset_entry(value)
    UNION ALL
    SELECT value FROM jsonb_array_elements(v_assets->'upcomingEventSlides') AS event_entry(value)
  LOOP
    FOR v_image IN SELECT value FROM jsonb_array_elements(v_asset->'images') AS image_entry(value) LOOP
      IF v_image->>'publicMediaId' IS NOT NULL AND
        public.plp_media_public_lookup_v1(
          (v_image->>'publicMediaId')::uuid,'plp-media-dev'
        ) IS NULL THEN
        RAISE EXCEPTION 'Public media alias does not resolve to an active R2 object';
      END IF;
    END LOOP;
  END LOOP;

  SELECT convex_id INTO v_asset_id
  FROM plp_domain.landing_image_assets
  WHERE is_active IS TRUE
    AND slot_key IN (
      'hero_visual','hero','community_visual','community','mabar_moment_visual','mabar',
      'tournament_visual','tournament','spotlight','app_preview_visual','apps'
    )
  ORDER BY convex_id LIMIT 1;
  IF v_asset_id IS NULL THEN RAISE EXCEPTION 'No public landing asset fixture exists'; END IF;

  SELECT updated_at_ms INTO v_stream_before
  FROM public.plp_public_landing_assets_invalidation_v1 WHERE id='current';
  UPDATE plp_domain.landing_image_assets
  SET updated_at_ms=updated_at_ms+0.001
  WHERE convex_id=v_asset_id;
  SELECT updated_at_ms INTO v_stream_after
  FROM public.plp_public_landing_assets_invalidation_v1 WHERE id='current';
  IF v_stream_after<=v_stream_before THEN
    RAISE EXCEPTION 'Landing asset update did not invalidate the public Realtime stream';
  END IF;
END
$test$;

ROLLBACK;
