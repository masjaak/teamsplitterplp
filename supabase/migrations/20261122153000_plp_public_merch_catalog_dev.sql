-- Typed, read-only DEV projection for the managed public merch catalog.
-- Original Convex payloads remain in the immutable compatibility archive.
BEGIN;

DO $preflight$
DECLARE
  v_products bigint;
  v_images bigint;
  v_variants bigint;
  v_settings bigint;
  v_bad bigint;
BEGIN
  SELECT count(*) FILTER (WHERE collection_name='merchProducts'),
    count(*) FILTER (WHERE collection_name='merchProductImages'),
    count(*) FILTER (WHERE collection_name='merchProductVariants'),
    count(*) FILTER (WHERE collection_name='merchSettings')
  INTO v_products,v_images,v_variants,v_settings
  FROM plp_runtime.compat_documents;
  IF v_products<>1 OR v_images<>9 OR v_variants<>0 OR v_settings<>1 THEN
    RAISE EXCEPTION 'PLP merch snapshot inventory changed: products %, images %, variants %, settings %',
      v_products,v_images,v_variants,v_settings;
  END IF;
  SELECT count(*) INTO v_bad FROM plp_runtime.compat_documents source
  WHERE (source.collection_name='merchProducts' AND (
      jsonb_typeof(payload->'slug') IS DISTINCT FROM 'string'
      OR jsonb_typeof(payload->'name') IS DISTINCT FROM 'string'
      OR jsonb_typeof(payload->'category') IS DISTINCT FROM 'string'
      OR jsonb_typeof(payload->'status') IS DISTINCT FROM 'string'
      OR jsonb_typeof(payload->'shortDescription') IS DISTINCT FROM 'string'
      OR jsonb_typeof(payload->'isVisible') IS DISTINCT FROM 'boolean'
      OR jsonb_typeof(payload->'isFeatured') IS DISTINCT FROM 'boolean'
      OR jsonb_typeof(payload->'sortOrder') IS DISTINCT FROM 'number'
      OR jsonb_typeof(payload->'createdAt') IS DISTINCT FROM 'number'
      OR jsonb_typeof(payload->'updatedAt') IS DISTINCT FROM 'number'
      OR (payload?'description' AND jsonb_typeof(payload->'description') NOT IN ('string','null'))
      OR (payload?'story' AND jsonb_typeof(payload->'story') NOT IN ('string','null'))
      OR (payload?'priceAmount' AND jsonb_typeof(payload->'priceAmount') NOT IN ('number','null'))
      OR (payload?'priceLabel' AND jsonb_typeof(payload->'priceLabel') NOT IN ('string','null'))
      OR (payload?'sizeLabels' AND jsonb_typeof(payload->'sizeLabels') NOT IN ('array','null'))
      OR (jsonb_typeof(payload->'sizeLabels')='array' AND EXISTS (
        SELECT 1 FROM jsonb_array_elements(payload->'sizeLabels') AS size_value(value)
        WHERE jsonb_typeof(size_value.value) IS DISTINCT FROM 'string'))
      OR (payload?'isOrderable' AND jsonb_typeof(payload->'isOrderable') NOT IN ('boolean','null'))
      OR (payload?'showOnLanding' AND jsonb_typeof(payload->'showOnLanding') NOT IN ('boolean','null'))
      OR (payload?'landingSortOrder' AND jsonb_typeof(payload->'landingSortOrder') NOT IN ('number','null'))
      OR (payload?'archivedAt' AND jsonb_typeof(payload->'archivedAt') NOT IN ('number','null'))
    )) OR (source.collection_name='merchProductImages' AND (
      jsonb_typeof(payload->'productId') IS DISTINCT FROM 'string'
      OR jsonb_typeof(payload->'storageId') IS DISTINCT FROM 'string'
      OR coalesce(payload->>'role','') NOT IN ('cover','gallery')
      OR jsonb_typeof(payload->'alt') IS DISTINCT FROM 'string'
      OR jsonb_typeof(payload->'sortOrder') IS DISTINCT FROM 'number'
      OR jsonb_typeof(payload->'createdAt') IS DISTINCT FROM 'number'
      OR (payload?'createdBy' AND jsonb_typeof(payload->'createdBy') NOT IN ('string','null'))
    )) OR (source.collection_name='merchSettings' AND (
      coalesce(payload->>'sourceMode','') NOT IN ('static_fallback','managed')
      OR jsonb_typeof(payload->'updatedAt') IS DISTINCT FROM 'number'
      OR (payload?'landingAutoplayEnabled' AND jsonb_typeof(payload->'landingAutoplayEnabled') NOT IN ('boolean','null'))
      OR (payload?'landingAutoplayIntervalMs' AND jsonb_typeof(payload->'landingAutoplayIntervalMs') NOT IN ('number','null'))
      OR (payload?'orderingMode' AND jsonb_typeof(payload->'orderingMode') NOT IN ('string','null'))
    ));
  IF v_bad<>0 THEN RAISE EXCEPTION 'PLP merch source has % invalid field variants',v_bad; END IF;
  IF EXISTS (
    SELECT 1 FROM plp_runtime.compat_documents image
    LEFT JOIN plp_runtime.compat_documents product
      ON product.collection_name='merchProducts' AND product.convex_id=image.payload->>'productId'
    WHERE image.collection_name='merchProductImages' AND product.convex_id IS NULL
  ) THEN RAISE EXCEPTION 'PLP merch image has an unresolved product reference'; END IF;
END $preflight$;

CREATE TABLE IF NOT EXISTS plp_domain.merch_products (
  convex_id text PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  category text NOT NULL CHECK (category IN ('apparel','sticker','patch','accessory','other')),
  status text NOT NULL CHECK (status IN ('in_development','coming_soon','available')),
  short_description text NOT NULL,
  description text,
  story text,
  price_amount double precision,
  price_label text,
  size_labels text[] NOT NULL DEFAULT '{}',
  size_guide_text text,
  materials text,
  care_instructions text,
  production_note text,
  is_visible boolean NOT NULL,
  is_featured boolean NOT NULL,
  sort_order double precision NOT NULL,
  show_on_landing boolean,
  landing_sort_order double precision,
  archived_at_ms double precision,
  created_at_ms double precision NOT NULL,
  is_orderable boolean,
  updated_at_ms double precision NOT NULL,
  created_by text,
  updated_by text,
  source_run_id uuid NOT NULL REFERENCES plp_migration.import_runs(run_id) ON DELETE RESTRICT,
  record_origin text NOT NULL DEFAULT 'snapshot' CHECK (record_origin IN ('snapshot','supabase_write')),
  source_payload jsonb NOT NULL CHECK (jsonb_typeof(source_payload)='object'
    AND source_payload->>'_id'=convex_id)
);
CREATE INDEX IF NOT EXISTS merch_products_visible_order_idx
  ON plp_domain.merch_products(is_visible,sort_order,convex_id);
CREATE INDEX IF NOT EXISTS merch_products_featured_idx
  ON plp_domain.merch_products(is_featured,sort_order,convex_id);

CREATE TABLE IF NOT EXISTS plp_domain.merch_product_images (
  convex_id text PRIMARY KEY,
  product_id text NOT NULL REFERENCES plp_domain.merch_products(convex_id) ON DELETE CASCADE,
  storage_id text NOT NULL,
  role text NOT NULL CHECK (role IN ('cover','gallery')),
  alt text NOT NULL,
  sort_order double precision NOT NULL,
  created_at_ms double precision NOT NULL,
  created_by text,
  source_run_id uuid NOT NULL REFERENCES plp_migration.import_runs(run_id) ON DELETE RESTRICT,
  record_origin text NOT NULL DEFAULT 'snapshot' CHECK (record_origin IN ('snapshot','supabase_write')),
  source_payload jsonb NOT NULL CHECK (jsonb_typeof(source_payload)='object'
    AND source_payload->>'_id'=convex_id)
);
CREATE INDEX IF NOT EXISTS merch_product_images_public_idx
  ON plp_domain.merch_product_images(product_id,role,sort_order,convex_id);
CREATE INDEX IF NOT EXISTS merch_product_images_storage_idx
  ON plp_domain.merch_product_images(storage_id);

CREATE TABLE IF NOT EXISTS plp_domain.merch_product_variants (
  convex_id text PRIMARY KEY,
  product_id text NOT NULL REFERENCES plp_domain.merch_products(convex_id) ON DELETE CASCADE,
  sku text NOT NULL,
  name text NOT NULL,
  size_label text,
  color_label text,
  price_amount double precision,
  is_active boolean NOT NULL,
  sort_order double precision NOT NULL,
  created_at_ms double precision NOT NULL,
  updated_at_ms double precision NOT NULL,
  created_by text,
  updated_by text,
  source_run_id uuid NOT NULL REFERENCES plp_migration.import_runs(run_id) ON DELETE RESTRICT,
  record_origin text NOT NULL DEFAULT 'snapshot' CHECK (record_origin IN ('snapshot','supabase_write')),
  source_payload jsonb NOT NULL CHECK (jsonb_typeof(source_payload)='object'
    AND source_payload->>'_id'=convex_id),
  UNIQUE(sku)
);
CREATE INDEX IF NOT EXISTS merch_variants_public_idx
  ON plp_domain.merch_product_variants(product_id,is_active,sort_order,convex_id);

CREATE TABLE IF NOT EXISTS plp_domain.merch_settings (
  convex_id text PRIMARY KEY,
  source_mode text NOT NULL CHECK (source_mode IN ('static_fallback','managed')),
  landing_autoplay_enabled boolean,
  landing_autoplay_interval_ms double precision,
  ordering_mode text,
  updated_at_ms double precision NOT NULL,
  updated_by text,
  source_run_id uuid NOT NULL REFERENCES plp_migration.import_runs(run_id) ON DELETE RESTRICT,
  record_origin text NOT NULL DEFAULT 'snapshot' CHECK (record_origin IN ('snapshot','supabase_write')),
  source_payload jsonb NOT NULL CHECK (jsonb_typeof(source_payload)='object'
    AND source_payload->>'_id'=convex_id)
);

ALTER TABLE plp_domain.merch_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.merch_products FORCE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.merch_product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.merch_product_images FORCE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.merch_product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.merch_product_variants FORCE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.merch_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.merch_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON plp_domain.merch_products,plp_domain.merch_product_images,
  plp_domain.merch_product_variants,plp_domain.merch_settings
  FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA plp_domain,plp_runtime TO service_role;
GRANT SELECT (convex_id,is_visible,archived_at_ms)
  ON plp_domain.merch_products TO service_role;
GRANT SELECT (product_id,storage_id) ON plp_domain.merch_product_images TO service_role;

INSERT INTO plp_domain.merch_products(
  convex_id,slug,name,category,status,short_description,description,story,price_amount,price_label,
  size_labels,size_guide_text,materials,care_instructions,production_note,is_visible,is_featured,
  sort_order,show_on_landing,landing_sort_order,archived_at_ms,created_at_ms,is_orderable,
  updated_at_ms,created_by,updated_by,source_run_id,source_payload
)
SELECT source.convex_id,payload->>'slug',payload->>'name',payload->>'category',payload->>'status',
  payload->>'shortDescription',payload->>'description',payload->>'story',
  nullif(payload->>'priceAmount','')::double precision,payload->>'priceLabel',
  CASE WHEN jsonb_typeof(payload->'sizeLabels')='array'
    THEN ARRAY(SELECT jsonb_array_elements_text(payload->'sizeLabels')) ELSE '{}'::text[] END,
  payload->>'sizeGuideText',payload->>'materials',payload->>'careInstructions',payload->>'productionNote',
  (payload->>'isVisible')::boolean,(payload->>'isFeatured')::boolean,(payload->>'sortOrder')::double precision,
  nullif(payload->>'showOnLanding','')::boolean,
  nullif(payload->>'landingSortOrder','')::double precision,
  nullif(payload->>'archivedAt','')::double precision,
  (payload->>'createdAt')::double precision,nullif(payload->>'isOrderable','')::boolean,
  (payload->>'updatedAt')::double precision,payload->>'createdBy',payload->>'updatedBy',source.source_run_id,payload
FROM plp_runtime.compat_documents source WHERE collection_name='merchProducts'
ON CONFLICT(convex_id) DO NOTHING;

INSERT INTO plp_domain.merch_product_images(
  convex_id,product_id,storage_id,role,alt,sort_order,created_at_ms,created_by,source_run_id,source_payload
)
SELECT source.convex_id,payload->>'productId',payload->>'storageId',payload->>'role',payload->>'alt',
  (payload->>'sortOrder')::double precision,(payload->>'createdAt')::double precision,
  payload->>'createdBy',source.source_run_id,payload
FROM plp_runtime.compat_documents source WHERE collection_name='merchProductImages'
ON CONFLICT(convex_id) DO NOTHING;

INSERT INTO plp_domain.merch_product_variants(
  convex_id,product_id,sku,name,size_label,color_label,price_amount,is_active,sort_order,
  created_at_ms,updated_at_ms,created_by,updated_by,source_run_id,source_payload
)
SELECT source.convex_id,payload->>'productId',payload->>'sku',payload->>'name',payload->>'sizeLabel',
  payload->>'colorLabel',nullif(payload->>'priceAmount','')::double precision,
  (payload->>'isActive')::boolean,(payload->>'sortOrder')::double precision,
  (payload->>'createdAt')::double precision,(payload->>'updatedAt')::double precision,
  payload->>'createdBy',payload->>'updatedBy',source.source_run_id,payload
FROM plp_runtime.compat_documents source WHERE collection_name='merchProductVariants'
ON CONFLICT(convex_id) DO NOTHING;

INSERT INTO plp_domain.merch_settings(
  convex_id,source_mode,landing_autoplay_enabled,landing_autoplay_interval_ms,ordering_mode,
  updated_at_ms,updated_by,source_run_id,source_payload
)
SELECT convex_id,payload->>'sourceMode',nullif(payload->>'landingAutoplayEnabled','')::boolean,
  nullif(payload->>'landingAutoplayIntervalMs','')::double precision,payload->>'orderingMode',
  (payload->>'updatedAt')::double precision,payload->>'updatedBy',source_run_id,payload
FROM plp_runtime.compat_documents WHERE collection_name='merchSettings'
ON CONFLICT(convex_id) DO NOTHING;

DO $verify_projection$
BEGIN
  IF (SELECT count(*) FROM plp_domain.merch_products WHERE record_origin='snapshot')<>1
    OR (SELECT count(*) FROM plp_domain.merch_product_images WHERE record_origin='snapshot')<>9
    OR (SELECT count(*) FROM plp_domain.merch_product_variants WHERE record_origin='snapshot')<>0
    OR (SELECT count(*) FROM plp_domain.merch_settings WHERE record_origin='snapshot')<>1 THEN
    RAISE EXCEPTION 'PLP typed merch projection does not match the 71-collection source inventory';
  END IF;
  IF EXISTS (SELECT 1 FROM plp_domain.merch_product_images image
    LEFT JOIN plp_domain.merch_products product ON product.convex_id=image.product_id
    WHERE product.convex_id IS NULL) THEN
    RAISE EXCEPTION 'PLP typed merch image reference is unresolved';
  END IF;
END $verify_projection$;

CREATE TABLE IF NOT EXISTS public.plp_public_merch_signal_v1 (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  version bigint NOT NULL DEFAULT 0 CHECK(version>=0),
  updated_at_ms double precision NOT NULL DEFAULT 0 CHECK(updated_at_ms>=0)
);
INSERT INTO public.plp_public_merch_signal_v1(singleton,version,updated_at_ms)
VALUES(true,0,date_part('epoch',clock_timestamp())*1000)
ON CONFLICT(singleton) DO NOTHING;
ALTER TABLE public.plp_public_merch_signal_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plp_public_merch_signal_v1 FORCE ROW LEVEL SECURITY;
ALTER TABLE public.plp_public_merch_signal_v1 REPLICA IDENTITY FULL;
REVOKE ALL ON public.plp_public_merch_signal_v1 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.plp_public_merch_signal_v1 TO anon,authenticated;
DROP POLICY IF EXISTS plp_public_merch_signal_v1_read ON public.plp_public_merch_signal_v1;
CREATE POLICY plp_public_merch_signal_v1_read ON public.plp_public_merch_signal_v1
  FOR SELECT TO anon,authenticated USING(singleton);

CREATE OR REPLACE FUNCTION plp_app.sync_public_merch_signal_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
BEGIN
  UPDATE public.plp_public_merch_signal_v1 SET version=version+1,
    updated_at_ms=date_part('epoch',clock_timestamp())*1000 WHERE singleton;
  RETURN NULL;
END
$function$;
REVOKE ALL ON FUNCTION plp_app.sync_public_merch_signal_v1()
  FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS merch_products_public_signal ON plp_domain.merch_products;
CREATE TRIGGER merch_products_public_signal AFTER INSERT OR UPDATE OR DELETE ON plp_domain.merch_products
  FOR EACH STATEMENT EXECUTE FUNCTION plp_app.sync_public_merch_signal_v1();
DROP TRIGGER IF EXISTS merch_images_public_signal ON plp_domain.merch_product_images;
CREATE TRIGGER merch_images_public_signal AFTER INSERT OR UPDATE OR DELETE ON plp_domain.merch_product_images
  FOR EACH STATEMENT EXECUTE FUNCTION plp_app.sync_public_merch_signal_v1();
DROP TRIGGER IF EXISTS merch_variants_public_signal ON plp_domain.merch_product_variants;
CREATE TRIGGER merch_variants_public_signal AFTER INSERT OR UPDATE OR DELETE ON plp_domain.merch_product_variants
  FOR EACH STATEMENT EXECUTE FUNCTION plp_app.sync_public_merch_signal_v1();
DROP TRIGGER IF EXISTS merch_settings_public_signal ON plp_domain.merch_settings;
CREATE TRIGGER merch_settings_public_signal AFTER INSERT OR UPDATE OR DELETE ON plp_domain.merch_settings
  FOR EACH STATEMENT EXECUTE FUNCTION plp_app.sync_public_merch_signal_v1();

-- Assign an opaque URL alias only to verified private R2 images attached to visible products.
UPDATE plp_runtime.media_assets media SET public_media_id=gen_random_uuid()
WHERE media.public_media_id IS NULL AND media.r2_bucket='plp-media-dev'
  AND media.r2_object_key='convex/'||media.convex_storage_id
  AND media.public_access_enabled IS FALSE
  AND media.mime_type IN ('image/jpeg','image/png','image/webp') AND media.byte_count>0
  AND EXISTS (SELECT 1 FROM plp_domain.merch_product_images image
    JOIN plp_domain.merch_products product ON product.convex_id=image.product_id
    WHERE image.storage_id=media.convex_storage_id AND product.is_visible IS TRUE
      AND product.archived_at_ms IS NULL);

DO $media_verify$
DECLARE v_unmapped bigint;
BEGIN
  SELECT count(*) INTO v_unmapped FROM plp_domain.merch_product_images image
  JOIN plp_domain.merch_products product ON product.convex_id=image.product_id
  LEFT JOIN plp_runtime.media_assets media ON media.convex_storage_id=image.storage_id
    AND media.r2_bucket='plp-media-dev' AND media.public_media_id IS NOT NULL
    AND media.r2_object_key='convex/'||media.convex_storage_id
    AND media.public_access_enabled IS FALSE
    AND media.mime_type IN ('image/jpeg','image/png','image/webp') AND media.byte_count>0
  WHERE product.is_visible IS TRUE AND product.archived_at_ms IS NULL
    AND media.convex_storage_id IS NULL;
  IF v_unmapped<>0 THEN
    RAISE EXCEPTION 'A visible PLP merch product image has no verified DEV R2 public alias (% unmapped)',v_unmapped;
  END IF;
END $media_verify$;

CREATE OR REPLACE FUNCTION plp_app.public_merch_product_v1(p_product_id text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $function$
  SELECT jsonb_build_object(
    'slug',product.slug,'name',product.name,'category',product.category,
    'categoryLabel',CASE product.category WHEN 'apparel' THEN 'Apparel' WHEN 'sticker' THEN 'Sticker'
      WHEN 'patch' THEN 'Patch' WHEN 'accessory' THEN 'Accessory' ELSE 'Other' END,
    'status',product.status,'shortDescription',product.short_description,
    'description',product.description,'story',product.story,'priceAmount',product.price_amount,
    'priceLabel',product.price_label,'sizeLabels',to_jsonb(product.size_labels),
    'sizeGuideText',product.size_guide_text,'materials',product.materials,
    'careInstructions',product.care_instructions,'productionNote',product.production_note,
    'isFeatured',product.is_featured,'sortOrder',product.sort_order,
    'isOrderable',product.is_orderable IS TRUE AND product.is_visible IS TRUE
      AND product.archived_at_ms IS NULL AND product.status='available'
      AND EXISTS(SELECT 1 FROM plp_domain.merch_product_images cover
        JOIN plp_runtime.media_assets media ON media.convex_storage_id=cover.storage_id
        WHERE cover.product_id=product.convex_id AND cover.role='cover'
          AND media.public_media_id IS NOT NULL AND media.r2_bucket='plp-media-dev'
          AND media.r2_object_key='convex/'||media.convex_storage_id
          AND media.public_access_enabled IS FALSE
          AND media.mime_type IN ('image/jpeg','image/png','image/webp') AND media.byte_count>0)
      AND EXISTS(SELECT 1 FROM plp_domain.merch_product_variants variant
        WHERE variant.product_id=product.convex_id AND variant.is_active IS TRUE),
    'coverMediaId',(SELECT media.public_media_id FROM plp_domain.merch_product_images cover
      JOIN plp_runtime.media_assets media ON media.convex_storage_id=cover.storage_id
      WHERE cover.product_id=product.convex_id AND cover.role='cover'
        AND media.public_media_id IS NOT NULL AND media.r2_bucket='plp-media-dev'
        AND media.r2_object_key='convex/'||media.convex_storage_id
        AND media.public_access_enabled IS FALSE
        AND media.mime_type IN ('image/jpeg','image/png','image/webp') AND media.byte_count>0
      ORDER BY cover.sort_order,cover.convex_id LIMIT 1),
    'images',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'publicMediaId',media.public_media_id,'alt',image.alt,'role',image.role,'sortOrder',image.sort_order
    ) ORDER BY image.sort_order,CASE image.role WHEN 'cover' THEN 0 ELSE 1 END,image.convex_id)
    FROM plp_domain.merch_product_images image
    LEFT JOIN plp_runtime.media_assets media ON media.convex_storage_id=image.storage_id
      AND media.r2_bucket='plp-media-dev' AND media.public_media_id IS NOT NULL
      AND media.r2_object_key='convex/'||media.convex_storage_id AND media.public_access_enabled IS FALSE
      AND media.mime_type IN ('image/jpeg','image/png','image/webp') AND media.byte_count>0
    WHERE image.product_id=product.convex_id),'[]'::jsonb),
    'variants',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'variantId',variant.convex_id,'sku',variant.sku,'name',variant.name,
      'sizeLabel',variant.size_label,'colorLabel',variant.color_label,
      'resolvedPrice',coalesce(variant.price_amount,product.price_amount),'sortOrder',variant.sort_order
    ) ORDER BY variant.sort_order,variant.convex_id)
    FROM plp_domain.merch_product_variants variant
    WHERE variant.product_id=product.convex_id AND variant.is_active IS TRUE),'[]'::jsonb)
  )
  FROM plp_domain.merch_products product
  WHERE product.convex_id=p_product_id AND product.is_visible IS TRUE AND product.archived_at_ms IS NULL
$function$;

CREATE OR REPLACE FUNCTION plp_app.public_merch_catalog_internal_v1()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $function$
WITH settings AS (
  SELECT source_mode,coalesce(landing_autoplay_enabled,true) AS autoplay,
    coalesce(landing_autoplay_interval_ms,6000) AS autoplay_interval
  FROM plp_domain.merch_settings ORDER BY updated_at_ms,convex_id LIMIT 1
), visible AS (
  SELECT product.* FROM plp_domain.merch_products product
  WHERE product.is_visible IS TRUE AND product.archived_at_ms IS NULL
), ranked AS (
  SELECT product.convex_id,product.slug,product.is_featured,product.sort_order,
    plp_app.public_merch_product_v1(product.convex_id) AS detail
  FROM visible product
), featured AS (
  SELECT detail FROM ranked ORDER BY is_featured DESC,sort_order,convex_id LIMIT 1
), public_products AS (
  SELECT coalesce(jsonb_agg(detail ORDER BY sort_order,convex_id),'[]'::jsonb) AS value FROM ranked
), showcase AS (
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'slug',detail->>'slug','name',detail->>'name','category',detail->>'category',
    'categoryLabel',detail->>'categoryLabel','status',detail->>'status',
    'shortDescription',detail->>'shortDescription','priceLabel',detail->'priceLabel',
    'isFeatured',detail->'isFeatured','landingSortOrder',coalesce(product.landing_sort_order,999),
    'coverMediaId',cover.public_media_id,'coverAlt',cover.alt,'images',detail->'images'
  ) ORDER BY product.is_featured DESC,coalesce(product.landing_sort_order,999),product.slug),'[]'::jsonb) AS value
  FROM ranked
  JOIN plp_domain.merch_products product ON product.convex_id=ranked.convex_id
  JOIN LATERAL (
    SELECT image.alt,media.public_media_id
    FROM plp_domain.merch_product_images image
    JOIN plp_runtime.media_assets media ON media.convex_storage_id=image.storage_id
      AND media.r2_bucket='plp-media-dev' AND media.public_media_id IS NOT NULL
      AND media.r2_object_key='convex/'||media.convex_storage_id AND media.public_access_enabled IS FALSE
      AND media.mime_type IN ('image/jpeg','image/png','image/webp') AND media.byte_count>0
    WHERE image.product_id=product.convex_id AND image.role='cover'
    ORDER BY image.sort_order,image.convex_id LIMIT 1
  ) cover ON true
  WHERE product.is_featured IS TRUE OR product.show_on_landing IS TRUE
)
SELECT jsonb_build_object(
  'sourceMode',coalesce(settings.source_mode,'static_fallback'),
  'products',CASE WHEN coalesce(settings.source_mode,'static_fallback')='managed'
    THEN public_products.value ELSE '[]'::jsonb END,
  'featuredProduct',CASE WHEN coalesce(settings.source_mode,'static_fallback')='managed'
    THEN (SELECT detail FROM featured) ELSE NULL END,
  'landingShowcase',CASE WHEN coalesce(settings.source_mode,'static_fallback')='managed'
    THEN showcase.value ELSE '[]'::jsonb END,
  'settings',jsonb_build_object('landingAutoplayEnabled',coalesce(settings.autoplay,true),
    'landingAutoplayIntervalMs',coalesce(settings.autoplay_interval,6000))
)
FROM (SELECT true) singleton LEFT JOIN settings ON true
CROSS JOIN public_products CROSS JOIN showcase
$function$;

REVOKE ALL ON FUNCTION plp_app.public_merch_product_v1(text),
  plp_app.public_merch_catalog_internal_v1() FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.plp_public_merch_catalog_v1()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $function$
  SELECT plp_app.public_merch_catalog_internal_v1()
$function$;
REVOKE ALL ON FUNCTION public.plp_public_merch_catalog_v1() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.plp_public_merch_catalog_v1() TO anon,authenticated;

CREATE OR REPLACE FUNCTION public.plp_media_public_lookup_v1(p_public_media_id uuid,p_bucket text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $function$
  SELECT jsonb_build_object('r2_bucket',media.r2_bucket,'r2_object_key',media.r2_object_key,
    'mime_type',media.mime_type,'byte_count',media.byte_count)
  FROM plp_runtime.media_assets media
  WHERE p_bucket IN ('plp-media-dev','plp-media-prod') AND media.public_media_id=p_public_media_id
    AND media.r2_bucket=p_bucket AND media.public_media_id IS NOT NULL
    AND media.r2_object_key='convex/'||media.convex_storage_id AND media.public_access_enabled IS FALSE
    AND media.mime_type IN ('image/jpeg','image/png','image/webp') AND media.byte_count>0
    AND (
      EXISTS (SELECT 1 FROM plp_domain.landing_image_assets asset
        WHERE asset.is_active IS TRUE AND (
          (asset.storage_id=media.convex_storage_id AND jsonb_array_length(
            CASE WHEN jsonb_typeof(asset.images)='array' THEN asset.images ELSE '[]'::jsonb END)=0)
          OR EXISTS(SELECT 1 FROM jsonb_array_elements(CASE
            WHEN jsonb_typeof(asset.images)='array' THEN asset.images ELSE '[]'::jsonb END) image
            WHERE image->>'storageId'=media.convex_storage_id
              AND coalesce(image->>'isActive','true') IN ('true','1'))))
      OR EXISTS (SELECT 1 FROM plp_domain.merch_product_images image
        JOIN plp_domain.merch_products product ON product.convex_id=image.product_id
        WHERE image.storage_id=media.convex_storage_id AND product.is_visible IS TRUE
          AND product.archived_at_ms IS NULL)
    )
  LIMIT 1
$function$;
REVOKE ALL ON FUNCTION public.plp_media_public_lookup_v1(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.plp_media_public_lookup_v1(uuid,text) TO service_role;

DO $publication$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime'
    AND schemaname='public' AND tablename='plp_public_merch_signal_v1') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.plp_public_merch_signal_v1;
  END IF;
END $publication$;

DO $verify$
DECLARE v_catalog jsonb;
BEGIN
  v_catalog:=public.plp_public_merch_catalog_v1();
  IF jsonb_array_length(v_catalog->'products')<>CASE WHEN v_catalog->>'sourceMode'='managed' THEN 1 ELSE 0 END
    OR (v_catalog::text LIKE '%storageId%' OR v_catalog::text LIKE '%source_payload%') THEN
    RAISE EXCEPTION 'PLP public merch projection leaked private fields or changed source count';
  END IF;
  IF has_table_privilege('anon','plp_domain.merch_products','SELECT')
    OR has_table_privilege('authenticated','plp_domain.merch_product_images','SELECT')
    OR has_column_privilege('service_role','plp_domain.merch_products','source_payload','SELECT')
    OR has_function_privilege('anon','plp_app.public_merch_catalog_internal_v1()','EXECUTE')
    OR NOT has_function_privilege('anon','public.plp_public_merch_catalog_v1()','EXECUTE') THEN
    RAISE EXCEPTION 'PLP public merch privileges are not scoped correctly';
  END IF;
END $verify$;
COMMIT;
