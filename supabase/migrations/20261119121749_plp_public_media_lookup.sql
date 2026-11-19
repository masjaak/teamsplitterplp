-- Service-only lookup; the browser receives only bytes for an active public landing asset.
BEGIN;

GRANT USAGE ON SCHEMA plp_domain, plp_runtime TO service_role;
GRANT SELECT ON plp_domain.landing_image_assets, plp_runtime.media_assets TO service_role;

ALTER TABLE plp_runtime.media_assets
  ADD COLUMN IF NOT EXISTS public_media_id uuid;

CREATE UNIQUE INDEX IF NOT EXISTS plp_runtime_media_public_id_idx
  ON plp_runtime.media_assets(public_media_id)
  WHERE public_media_id IS NOT NULL;

-- shortcut: seed current active landing rows only; assign aliases in the Supabase asset writer before enabling new R2 uploads.
UPDATE plp_runtime.media_assets AS m
SET public_media_id = gen_random_uuid()
WHERE m.public_media_id IS NULL
  AND m.r2_bucket IN ('plp-media-dev', 'plp-media-prod')
  AND m.mime_type IN ('image/jpeg', 'image/png', 'image/webp')
  AND EXISTS (
    SELECT 1
    FROM plp_domain.landing_image_assets AS a
    WHERE a.is_active IS TRUE
      AND (
        (
          a.storage_id = m.convex_storage_id
          AND jsonb_array_length(
            CASE WHEN jsonb_typeof(a.images) = 'array' THEN a.images ELSE '[]'::jsonb END
          ) = 0
        )
        OR EXISTS (
          SELECT 1
          FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(a.images) = 'array' THEN a.images ELSE '[]'::jsonb END
          ) AS image
          WHERE image->>'storageId' = m.convex_storage_id
            AND COALESCE(image->>'isActive', 'true') IN ('true', '1')
        )
      )
  );

CREATE OR REPLACE FUNCTION public.plp_media_public_lookup_v1(
  p_public_media_id uuid,
  p_bucket text
) RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'r2_bucket', m.r2_bucket,
    'r2_object_key', m.r2_object_key,
    'mime_type', m.mime_type,
    'byte_count', m.byte_count
  )
  FROM plp_runtime.media_assets AS m
  WHERE p_bucket IN ('plp-media-dev', 'plp-media-prod')
    AND m.public_media_id = p_public_media_id
    AND m.r2_bucket = p_bucket
    AND m.public_media_id IS NOT NULL
    AND m.r2_object_key = 'convex/' || m.convex_storage_id
    AND m.public_access_enabled IS FALSE
    AND m.mime_type IN ('image/jpeg', 'image/png', 'image/webp')
    AND m.byte_count > 0
    AND EXISTS (
      SELECT 1
      FROM plp_domain.landing_image_assets AS a
      WHERE a.is_active IS TRUE
        AND (
          (
            a.storage_id = m.convex_storage_id
            AND jsonb_array_length(
              CASE WHEN jsonb_typeof(a.images) = 'array' THEN a.images ELSE '[]'::jsonb END
            ) = 0
          )
          OR EXISTS (
            SELECT 1
            FROM jsonb_array_elements(
              CASE WHEN jsonb_typeof(a.images) = 'array' THEN a.images ELSE '[]'::jsonb END
            ) AS image
            WHERE image->>'storageId' = m.convex_storage_id
              AND COALESCE(image->>'isActive', 'true') IN ('true', '1')
          )
        )
    )
  LIMIT 1
$$;

REVOKE ALL ON FUNCTION public.plp_media_public_lookup_v1(uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.plp_media_public_lookup_v1(uuid, text)
  TO service_role;

COMMIT;
