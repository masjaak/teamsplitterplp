-- DEV public landing media projection. R2 object keys and Convex storage IDs
-- stay server-side; browsers receive safe direct URLs or public UUID aliases.
BEGIN;

DO $preflight$
DECLARE
  v_missing_aliases bigint;
  v_alias_count bigint;
BEGIN
  IF pg_catalog.to_regclass('plp_domain.landing_image_assets') IS NULL
    OR pg_catalog.to_regclass('plp_runtime.media_assets') IS NULL
    OR pg_catalog.to_regclass('plp_runtime.compat_documents') IS NULL THEN
    RAISE EXCEPTION 'PLP landing media source tables are missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='plp_runtime' AND table_name='media_assets'
      AND column_name='public_media_id'
  ) THEN RAISE EXCEPTION 'PLP public media aliases are missing'; END IF;

  WITH media_refs AS (
    SELECT source.storage_id AS convex_storage_id
    FROM plp_domain.landing_image_assets source
    WHERE source.is_active IS TRUE
      AND (
        source.slot_key IN (
          'hero_visual','hero','community_visual','community','mabar_moment_visual','mabar',
          'tournament_visual','tournament','spotlight','app_preview_visual','apps'
        )
        OR pg_catalog.lower(coalesce(source.section_key,''))='upcoming_event'
        OR source.slot_key LIKE 'upcoming_event_%'
        OR source.slide_key LIKE 'upcoming_event_%'
      )
      AND source.storage_id IS NOT NULL
      AND jsonb_array_length(
        CASE WHEN jsonb_typeof(source.images)='array' THEN source.images ELSE '[]'::jsonb END
      )=0
    UNION
    SELECT image.value->>'storageId'
    FROM plp_domain.landing_image_assets source
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(source.images)='array' THEN source.images ELSE '[]'::jsonb END
    ) AS image(value)
    WHERE source.is_active IS TRUE
      AND (
        source.slot_key IN (
          'hero_visual','hero','community_visual','community','mabar_moment_visual','mabar',
          'tournament_visual','tournament','spotlight','app_preview_visual','apps'
        )
        OR pg_catalog.lower(coalesce(source.section_key,''))='upcoming_event'
        OR source.slot_key LIKE 'upcoming_event_%'
        OR source.slide_key LIKE 'upcoming_event_%'
      )
      AND image.value->>'storageId' IS NOT NULL
      AND coalesce(image.value->>'isActive','true') IN ('true','1')
  )
  SELECT count(*) FILTER (WHERE media.public_media_id IS NULL),
    count(*) FILTER (WHERE media.public_media_id IS NOT NULL)
  INTO v_missing_aliases,v_alias_count
  FROM media_refs source
  LEFT JOIN plp_runtime.media_assets media
    ON media.convex_storage_id=source.convex_storage_id
      AND media.r2_bucket='plp-media-dev'
      AND media.public_media_id IS NOT NULL
      AND media.public_access_enabled IS FALSE
      AND media.r2_object_key='convex/'||media.convex_storage_id
      AND media.mime_type IN ('image/jpeg','image/png','image/webp')
      AND media.byte_count>0
      AND media.sha256 ~ '^[a-f0-9]{64}$';

  IF v_missing_aliases<>0 OR v_alias_count=0 THEN
    RAISE EXCEPTION 'PLP public R2 alias inventory is incomplete (missing %, usable %)',
      v_missing_aliases,v_alias_count;
  END IF;
END
$preflight$;

CREATE TABLE IF NOT EXISTS public.plp_public_landing_assets_invalidation_v1 (
  id text PRIMARY KEY CHECK (id='current'),
  updated_at_ms double precision NOT NULL CHECK (updated_at_ms>=0)
);
ALTER TABLE public.plp_public_landing_assets_invalidation_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plp_public_landing_assets_invalidation_v1 FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.plp_public_landing_assets_invalidation_v1
  FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.plp_public_landing_assets_invalidation_v1 TO anon,authenticated;
DROP POLICY IF EXISTS plp_public_landing_assets_invalidation_v1_select
  ON public.plp_public_landing_assets_invalidation_v1;
CREATE POLICY plp_public_landing_assets_invalidation_v1_select
  ON public.plp_public_landing_assets_invalidation_v1
  FOR SELECT TO anon,authenticated USING (true);
ALTER TABLE public.plp_public_landing_assets_invalidation_v1 REPLICA IDENTITY FULL;
INSERT INTO public.plp_public_landing_assets_invalidation_v1(id,updated_at_ms)
VALUES ('current',pg_catalog.date_part('epoch',pg_catalog.clock_timestamp())*1000)
ON CONFLICT(id) DO NOTHING;

CREATE OR REPLACE FUNCTION plp_runtime.public_landing_assets_internal_v1()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $function$
  WITH source_rows AS (
    SELECT source.*,
      compat.payload AS source_payload,
      (
        pg_catalog.lower(coalesce(source.section_key,''))='upcoming_event'
        OR source.slot_key LIKE 'upcoming_event_%'
        OR source.slide_key LIKE 'upcoming_event_%'
      ) AS is_event
    FROM plp_domain.landing_image_assets source
    LEFT JOIN plp_runtime.compat_documents compat
      ON compat.collection_name='landingImageAssets'
      AND compat.convex_id=source.convex_id
    WHERE source.slot_key IN (
      'hero_visual','hero','community_visual','community','mabar_moment_visual','mabar',
      'tournament_visual','tournament','spotlight','app_preview_visual','apps'
    )
      OR pg_catalog.lower(coalesce(source.section_key,''))='upcoming_event'
      OR source.slot_key LIKE 'upcoming_event_%'
      OR source.slide_key LIKE 'upcoming_event_%'
  ), source_assets AS (
    SELECT source_rows.*,
      CASE WHEN source_rows.is_event
        THEN coalesce(nullif(source_rows.slide_key,''),source_rows.slot_key)
        ELSE CASE source_rows.slot_key
          WHEN 'hero' THEN 'hero_visual'
          WHEN 'community' THEN 'community_visual'
          WHEN 'mabar' THEN 'mabar_moment_visual'
          WHEN 'tournament' THEN 'tournament_visual'
          WHEN 'spotlight' THEN 'tournament_visual'
          WHEN 'apps' THEN 'app_preview_visual'
          ELSE source_rows.slot_key
        END
      END AS canonical_slot
    FROM source_rows
  ), raw_images AS (
    SELECT source.convex_id,source.is_event,source.updated_at_ms,source.alt_text,source.caption,
      image.value AS image_value,image.ordinality
    FROM source_assets source
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(source.images)='array' THEN source.images ELSE '[]'::jsonb END
    ) WITH ORDINALITY AS image(value,ordinality)
    WHERE source.is_active IS TRUE
      AND jsonb_array_length(
      CASE WHEN jsonb_typeof(source.images)='array' THEN source.images ELSE '[]'::jsonb END
    )>0
    UNION ALL
    SELECT source.convex_id,source.is_event,source.updated_at_ms,source.alt_text,source.caption,
      jsonb_build_object(
        'storageId',source.storage_id,
        'imageUrl',source.source_payload->>'imageUrl',
        'resolvedUrl',source.source_payload->>'resolvedUrl',
        'alt',source.alt_text,
        'caption',source.caption,
        'sortOrder',1,
        'isActive',true,
        'updatedAt',source.updated_at_ms
      ),1::bigint
    FROM source_assets source
    WHERE source.is_active IS TRUE
      AND jsonb_array_length(
      CASE WHEN jsonb_typeof(source.images)='array' THEN source.images ELSE '[]'::jsonb END
    )=0
      AND (
        source.storage_id IS NOT NULL
        OR source.source_payload->>'imageUrl' IS NOT NULL
        OR source.source_payload->>'resolvedUrl' IS NOT NULL
      )
  ), resolved_images AS (
    SELECT image.convex_id,image.is_event,image.ordinality,
      CASE
        WHEN jsonb_typeof(image.image_value->'sortOrder')='number'
          THEN (image.image_value->>'sortOrder')::double precision
        ELSE image.ordinality::double precision
      END AS sort_order,
      CASE
        WHEN jsonb_typeof(image.image_value->'isActive')='boolean'
          THEN (image.image_value->>'isActive')::boolean
        ELSE true
      END AS is_active,
      CASE
        WHEN image.image_value->>'imageUrl' LIKE '/%'
          OR image.image_value->>'imageUrl' ~* '^https?://'
          THEN image.image_value->>'imageUrl'
        WHEN image.image_value->>'resolvedUrl' LIKE '/%'
          OR image.image_value->>'resolvedUrl' ~* '^https?://'
          THEN image.image_value->>'resolvedUrl'
        ELSE NULL
      END AS direct_url,
      media.public_media_id,
      CASE WHEN jsonb_typeof(image.image_value->'alt')='string'
        THEN image.image_value->>'alt' ELSE image.alt_text END AS alt,
      CASE WHEN jsonb_typeof(image.image_value->'caption')='string'
        THEN image.image_value->>'caption' ELSE image.caption END AS caption,
      CASE WHEN image.image_value->>'updatedAt' ~ '^[0-9]+(\.[0-9]+)?$'
        THEN (image.image_value->>'updatedAt')::double precision
        ELSE image.updated_at_ms END AS updated_at_ms
    FROM raw_images image
    LEFT JOIN plp_runtime.media_assets media
      ON media.convex_storage_id=image.image_value->>'storageId'
        AND media.r2_bucket='plp-media-dev'
        AND media.public_media_id IS NOT NULL
        AND media.public_access_enabled IS FALSE
        AND media.r2_object_key='convex/'||media.convex_storage_id
        AND media.mime_type IN ('image/jpeg','image/png','image/webp')
        AND media.byte_count>0
        AND media.sha256 ~ '^[a-f0-9]{64}$'
    WHERE image.is_active IS NOT FALSE
  ), ranked_images AS (
    SELECT image.*,
      pg_catalog.row_number() OVER (
        PARTITION BY image.convex_id ORDER BY image.sort_order,image.ordinality
      ) AS image_rank
    FROM resolved_images image
    WHERE image.is_active IS TRUE
  ), images_by_asset AS (
    SELECT image.convex_id,
      coalesce(jsonb_agg(jsonb_build_object(
        'publicMediaId',image.public_media_id,
        'directUrl',image.direct_url,
        'alt',image.alt,
        'caption',image.caption,
        'sortOrder',image.sort_order,
        'isActive',image.is_active,
        'updatedAt',image.updated_at_ms
      ) ORDER BY image.sort_order,image.ordinality)
        FILTER (
          WHERE image.public_media_id IS NOT NULL
            OR image.direct_url IS NOT NULL
            OR image.is_event IS TRUE
        ),'[]'::jsonb)
        AS images
    FROM ranked_images image
    WHERE image.image_rank<=2
    GROUP BY image.convex_id
  ), ranked_assets AS (
    SELECT source.*,coalesce(images.images,'[]'::jsonb) AS public_images,
      CASE
        WHEN source.sort_order IS NOT NULL THEN source.sort_order
        WHEN source.canonical_slot='upcoming_event_charity_match' THEN 0
        WHEN source.canonical_slot='upcoming_event_perang_bintang' THEN 1
        ELSE 2147483647
      END AS event_sort_order,
      pg_catalog.row_number() OVER (
        PARTITION BY source.is_event,source.canonical_slot
        ORDER BY
          CASE WHEN source.is_event THEN
            (CASE WHEN jsonb_array_length(coalesce(images.images,'[]'::jsonb))>0 THEN 1000 ELSE 0 END)
            +least(coalesce(source.updated_at_ms,source.created_at_ms,0),9999999999)
          ELSE
            (CASE WHEN jsonb_array_length(coalesce(images.images,'[]'::jsonb))>0 THEN 1000 ELSE 0 END)
            +(CASE WHEN source.is_active THEN 100 ELSE 0 END)
            +(CASE WHEN source.slot_key=source.canonical_slot THEN 10 ELSE 0 END)
            +least(coalesce(source.updated_at_ms,source.created_at_ms,0),9999999999)
          END DESC,
          source.convex_id DESC
      ) AS slot_rank
    FROM source_assets source
    LEFT JOIN images_by_asset images USING (convex_id)
  )
  SELECT jsonb_build_object(
    'assets',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'slotKey',asset.canonical_slot,
        'legacySlotKey',CASE asset.canonical_slot
          WHEN 'hero_visual' THEN 'hero'
          WHEN 'community_visual' THEN 'community'
          WHEN 'mabar_moment_visual' THEN 'mabar'
          WHEN 'tournament_visual' THEN 'tournament'
          WHEN 'app_preview_visual' THEN 'apps'
          ELSE NULL END,
        'label',asset.label,
        'section',coalesce(asset.source_payload->>'section',CASE asset.canonical_slot
          WHEN 'hero_visual' THEN 'Hero'
          WHEN 'community_visual' THEN 'Community'
          WHEN 'mabar_moment_visual' THEN 'Mabar / Turnamen'
          WHEN 'tournament_visual' THEN 'Mabar / Turnamen'
          WHEN 'app_preview_visual' THEN 'PLP Apps'
          ELSE NULL END),
        'altText',asset.alt_text,
        'caption',asset.caption,
        'isActive',asset.is_active,
        'updatedAt',asset.updated_at_ms,
        'createdAt',asset.created_at_ms,
        'images',asset.public_images
      ) ORDER BY asset.canonical_slot)
      FROM ranked_assets asset
      WHERE asset.slot_rank=1 AND asset.is_event IS FALSE
    ),'[]'::jsonb),
    'upcomingEventSlides',coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'slideKey',slide.canonical_slot,
        'label',slide.label,
        'description',coalesce(slide.source_payload->>'description',''),
        'altText',slide.alt_text,
        'caption',coalesce(slide.caption,slide.public_images->0->>'caption'),
        'sortOrder',slide.event_sort_order,
        'createdAt',slide.created_at_ms,
        'updatedAt',slide.updated_at_ms,
        'images',slide.public_images
      ) ORDER BY slide.event_sort_order,slide.created_at_ms,slide.convex_id)
      FROM (
        SELECT event.*
        FROM ranked_assets event
        WHERE event.slot_rank=1 AND event.is_event IS TRUE AND event.is_active IS TRUE
          AND jsonb_array_length(event.public_images)>0
        ORDER BY event.event_sort_order,event.created_at_ms,event.convex_id
        LIMIT 8
      ) slide
    ),'[]'::jsonb)
  )
$function$;
REVOKE ALL ON FUNCTION plp_runtime.public_landing_assets_internal_v1()
  FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA plp_runtime TO anon,authenticated;
GRANT EXECUTE ON FUNCTION plp_runtime.public_landing_assets_internal_v1() TO anon,authenticated;

CREATE OR REPLACE FUNCTION public.plp_public_landing_assets_v1()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $function$
  SELECT plp_runtime.public_landing_assets_internal_v1()
$function$;
COMMENT ON FUNCTION public.plp_public_landing_assets_v1() IS
  'Returns public landing copy and random R2 media aliases only; storage IDs and object keys stay private.';
REVOKE ALL ON FUNCTION public.plp_public_landing_assets_v1()
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.plp_public_landing_assets_v1() TO anon,authenticated;

CREATE OR REPLACE FUNCTION plp_runtime.invalidate_public_landing_assets_v1()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
BEGIN
  INSERT INTO public.plp_public_landing_assets_invalidation_v1(id,updated_at_ms)
  VALUES ('current',pg_catalog.date_part('epoch',pg_catalog.clock_timestamp())*1000)
  ON CONFLICT(id) DO UPDATE SET updated_at_ms=excluded.updated_at_ms;
  RETURN NULL;
END
$function$;
REVOKE ALL ON FUNCTION plp_runtime.invalidate_public_landing_assets_v1()
  FROM PUBLIC,anon,authenticated,service_role;

DROP TRIGGER IF EXISTS plp_public_landing_assets_source_invalidation
  ON plp_domain.landing_image_assets;
CREATE TRIGGER plp_public_landing_assets_source_invalidation
  AFTER INSERT OR UPDATE OR DELETE ON plp_domain.landing_image_assets
  FOR EACH STATEMENT EXECUTE FUNCTION plp_runtime.invalidate_public_landing_assets_v1();
DROP TRIGGER IF EXISTS plp_public_landing_assets_media_invalidation
  ON plp_runtime.media_assets;
CREATE TRIGGER plp_public_landing_assets_media_invalidation
  AFTER INSERT OR UPDATE OR DELETE ON plp_runtime.media_assets
  FOR EACH STATEMENT EXECUTE FUNCTION plp_runtime.invalidate_public_landing_assets_v1();

DO $publication$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public'
      AND tablename='plp_public_landing_assets_invalidation_v1'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.plp_public_landing_assets_invalidation_v1';
  END IF;
END
$publication$;

DO $verify$
BEGIN
  IF NOT has_function_privilege('anon','public.plp_public_landing_assets_v1()','EXECUTE')
    OR NOT has_schema_privilege('anon','plp_runtime','USAGE')
    OR NOT has_function_privilege('anon','plp_runtime.public_landing_assets_internal_v1()','EXECUTE')
    OR NOT has_table_privilege('anon','public.plp_public_landing_assets_invalidation_v1','SELECT')
    OR has_table_privilege('anon','public.plp_public_landing_assets_invalidation_v1','INSERT')
    OR has_table_privilege('authenticated','public.plp_public_landing_assets_invalidation_v1','UPDATE')
    OR has_table_privilege('anon','plp_runtime.media_assets','SELECT')
    OR NOT (SELECT relrowsecurity AND relforcerowsecurity
      FROM pg_catalog.pg_class WHERE oid='public.plp_public_landing_assets_invalidation_v1'::regclass)
    OR (SELECT prosecdef FROM pg_catalog.pg_proc
      WHERE oid='public.plp_public_landing_assets_v1()'::regprocedure)
    OR NOT (SELECT prosecdef FROM pg_catalog.pg_proc
      WHERE oid='plp_runtime.public_landing_assets_internal_v1()'::regprocedure)
    OR NOT (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_catalog.pg_proc
      WHERE oid='public.plp_public_landing_assets_v1()'::regprocedure)
    OR NOT (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_catalog.pg_proc
      WHERE oid='plp_runtime.public_landing_assets_internal_v1()'::regprocedure)
    OR NOT (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_catalog.pg_proc
      WHERE oid='plp_runtime.invalidate_public_landing_assets_v1()'::regprocedure)
    OR NOT EXISTS (SELECT 1 FROM public.plp_public_landing_assets_invalidation_v1 WHERE id='current')
    OR NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_publication_tables
      WHERE pubname='supabase_realtime' AND schemaname='public'
        AND tablename='plp_public_landing_assets_invalidation_v1'
    ) THEN
    RAISE EXCEPTION 'Public landing assets boundary or Realtime stream is incomplete';
  END IF;
END
$verify$;

COMMIT;
