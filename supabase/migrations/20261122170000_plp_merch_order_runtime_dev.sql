-- DEV-only request-order transaction and owner-scoped receipt readback.
-- This flow records order requests; it does not charge customers or confirm payment.
BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('plp_domain.merch_products') IS NULL
    OR to_regclass('plp_domain.merch_product_variants') IS NULL
    OR to_regclass('plp_domain.merch_settings') IS NULL
    OR to_regclass('plp_domain.profiles') IS NULL THEN
    RAISE EXCEPTION 'Typed merch and member profile projections are required before order runtime';
  END IF;
  IF (SELECT count(*) FROM plp_runtime.compat_documents
      WHERE collection_name IN ('merchOrders','merchOrderItems','merchOrderEvents'))<>0 THEN
    RAISE EXCEPTION 'Unexpected historical merch orders; reconcile the snapshot before order runtime';
  END IF;
END $preflight$;

CREATE TABLE IF NOT EXISTS plp_domain.merch_orders (
  convex_id text PRIMARY KEY,
  order_number text NOT NULL UNIQUE,
  owner_subject text NOT NULL,
  profile_id text REFERENCES plp_domain.profiles(convex_id) ON DELETE SET NULL,
  status text NOT NULL CHECK(status='submitted'),
  currency text NOT NULL CHECK(currency='IDR'),
  subtotal_amount numeric NOT NULL CHECK(subtotal_amount>=0),
  total_amount numeric NOT NULL CHECK(total_amount>=0),
  total_quantity integer NOT NULL CHECK(total_quantity BETWEEN 1 AND 50),
  line_count integer NOT NULL CHECK(line_count BETWEEN 1 AND 20),
  contact_name text NOT NULL,
  contact_phone text NOT NULL,
  customer_note text,
  idempotency_key text NOT NULL,
  submitted_at_ms double precision NOT NULL,
  created_at_ms double precision NOT NULL,
  updated_at_ms double precision NOT NULL,
  source_run_id uuid REFERENCES plp_migration.import_runs(run_id) ON DELETE RESTRICT,
  record_origin text NOT NULL DEFAULT 'supabase_write'
    CHECK(record_origin IN ('snapshot','supabase_write')),
  source_payload jsonb NOT NULL CHECK(jsonb_typeof(source_payload)='object'
    AND source_payload->>'_id'=convex_id),
  UNIQUE(owner_subject,idempotency_key)
);
CREATE INDEX IF NOT EXISTS merch_orders_status_submitted_idx
  ON plp_domain.merch_orders(status,submitted_at_ms DESC);
CREATE INDEX IF NOT EXISTS merch_orders_owner_submitted_idx
  ON plp_domain.merch_orders(owner_subject,submitted_at_ms DESC);

CREATE TABLE IF NOT EXISTS plp_domain.merch_order_items (
  convex_id text PRIMARY KEY,
  order_id text NOT NULL REFERENCES plp_domain.merch_orders(convex_id) ON DELETE CASCADE,
  product_id text NOT NULL REFERENCES plp_domain.merch_products(convex_id) ON DELETE RESTRICT,
  variant_id text NOT NULL REFERENCES plp_domain.merch_product_variants(convex_id) ON DELETE RESTRICT,
  product_slug_snapshot text NOT NULL,
  product_name_snapshot text NOT NULL,
  variant_name_snapshot text NOT NULL,
  size_label_snapshot text,
  color_label_snapshot text,
  sku_snapshot text NOT NULL,
  unit_price_amount numeric NOT NULL CHECK(unit_price_amount>=0),
  quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 50),
  line_total_amount numeric NOT NULL CHECK(line_total_amount>=0),
  cover_media_id_snapshot uuid,
  created_at_ms double precision NOT NULL,
  source_run_id uuid REFERENCES plp_migration.import_runs(run_id) ON DELETE RESTRICT,
  record_origin text NOT NULL DEFAULT 'supabase_write'
    CHECK(record_origin IN ('snapshot','supabase_write')),
  source_payload jsonb NOT NULL CHECK(jsonb_typeof(source_payload)='object'
    AND source_payload->>'_id'=convex_id)
);
CREATE INDEX IF NOT EXISTS merch_order_items_order_idx
  ON plp_domain.merch_order_items(order_id,created_at_ms,convex_id);

CREATE TABLE IF NOT EXISTS plp_domain.merch_order_events (
  convex_id text PRIMARY KEY,
  order_id text NOT NULL REFERENCES plp_domain.merch_orders(convex_id) ON DELETE CASCADE,
  event_type text NOT NULL,
  actor_subject text NOT NULL,
  actor_role text NOT NULL,
  metadata text,
  created_at_ms double precision NOT NULL,
  source_run_id uuid REFERENCES plp_migration.import_runs(run_id) ON DELETE RESTRICT,
  record_origin text NOT NULL DEFAULT 'supabase_write'
    CHECK(record_origin IN ('snapshot','supabase_write')),
  source_payload jsonb NOT NULL CHECK(jsonb_typeof(source_payload)='object'
    AND source_payload->>'_id'=convex_id)
);
CREATE INDEX IF NOT EXISTS merch_order_events_order_created_idx
  ON plp_domain.merch_order_events(order_id,created_at_ms,convex_id);

CREATE TABLE IF NOT EXISTS plp_app.merch_order_runtime_controls (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  enabled boolean NOT NULL DEFAULT false,
  catalog_authority_transferred boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE plp_app.merch_order_runtime_controls ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_app.merch_order_runtime_controls FORCE ROW LEVEL SECURITY;
REVOKE ALL ON plp_app.merch_order_runtime_controls FROM PUBLIC,anon,authenticated,service_role;
-- Only an owner-controlled migration may transfer catalog write authority from Convex.
INSERT INTO plp_app.merch_order_runtime_controls(singleton,enabled,catalog_authority_transferred)
VALUES(true,false,false) ON CONFLICT(singleton) DO NOTHING;

ALTER TABLE plp_domain.merch_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.merch_orders FORCE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.merch_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.merch_order_items FORCE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.merch_order_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.merch_order_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON plp_domain.merch_orders,plp_domain.merch_order_items,plp_domain.merch_order_events
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION plp_app.clean_merch_order_text_v1(p_value text,p_max integer)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $function$
  SELECT pg_catalog.left(pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(p_value,''),
    '[[:space:]]+',' ','g')),greatest(0,p_max))
$function$;
CREATE OR REPLACE FUNCTION plp_app.normalize_merch_order_phone_v1(p_value text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $function$
DECLARE v_digits text:=pg_catalog.regexp_replace(coalesce(p_value,''),'[^0-9]','','g');
BEGIN
  IF pg_catalog.left(v_digits,1)='0' THEN
    v_digits:='62'||pg_catalog.substr(v_digits,2);
  ELSIF pg_catalog.left(v_digits,2)='62' AND pg_catalog.length(v_digits)>2 THEN
    NULL;
  ELSIF pg_catalog.length(v_digits) BETWEEN 10 AND 13 THEN
    v_digits:='62'||v_digits;
  END IF;
  RETURN v_digits;
END
$function$;
CREATE OR REPLACE FUNCTION plp_app.require_merch_order_profile_v1(p_user_id text)
RETURNS plp_domain.profiles LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE v_profile plp_domain.profiles;
BEGIN
  SELECT * INTO v_profile FROM plp_domain.profiles
    WHERE clerk_user_id=p_user_id LIMIT 1 FOR UPDATE;
  IF NOT FOUND OR v_profile.member_status IS DISTINCT FROM 'verified_member'
    OR v_profile.moderation_status IN ('blocked','security_review')
    OR coalesce(v_profile.membership_deactivated_at_ms,0)<>0
    OR coalesce(v_profile.membership_deleted_at_ms,0)<>0
    OR nullif(pg_catalog.btrim(v_profile.display_name),'') IS NULL
    OR nullif(pg_catalog.btrim(v_profile.whatsapp_name),'') IS NULL
    OR (nullif(pg_catalog.btrim(v_profile.ingame_nickname_display),'') IS NULL
      AND nullif(pg_catalog.btrim(v_profile.ingame_nickname),'') IS NULL)
    OR (nullif(pg_catalog.btrim(v_profile.mobile_legend_id),'') IS NULL
      AND nullif(pg_catalog.btrim(v_profile.mlbb_id),'') IS NULL)
    OR nullif(pg_catalog.btrim(v_profile.main_role),'') IS NULL
    OR nullif(pg_catalog.btrim(v_profile.current_rank),'') IS NULL
    OR nullif(pg_catalog.btrim(v_profile.province),'') IS NULL
    OR nullif(pg_catalog.btrim(v_profile.city_or_regency),'') IS NULL
    OR nullif(pg_catalog.btrim(v_profile.reason_to_join),'') IS NULL
    OR v_profile.culture_consent IS DISTINCT FROM true THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='merch_member_ineligible';
  END IF;
  RETURN v_profile;
END
$function$;

CREATE OR REPLACE FUNCTION plp_app.merch_checkout_preview_internal_v1(p_lines jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $function$
DECLARE
  v_settings plp_domain.merch_settings;
  v_group record;
  v_variant plp_domain.merch_product_variants;
  v_product plp_domain.merch_products;
  v_quantity integer;
  v_price numeric;
  v_cover_id uuid;
  v_valid boolean;
  v_error text;
  v_first_error text;
  v_result_lines jsonb:='[]'::jsonb;
  v_subtotal numeric:=0;
  v_total_quantity integer:=0;
  v_line_count integer:=0;
  v_all_valid boolean:=true;
  v_runtime_enabled boolean:=false;
  v_catalog_authority_transferred boolean:=false;
BEGIN
  IF p_lines IS NULL OR jsonb_typeof(p_lines) IS DISTINCT FROM 'array'
    OR octet_length(p_lines::text)>32768 OR jsonb_array_length(p_lines)>100 THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Invalid checkout lines.';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_lines) AS line(value)
    WHERE jsonb_typeof(value) IS DISTINCT FROM 'object'
      OR value-'variantId'-'quantity'<>'{}'::jsonb
      OR jsonb_typeof(value->'variantId') IS DISTINCT FROM 'string'
      OR length(value->>'variantId') NOT BETWEEN 1 AND 128
      OR jsonb_typeof(value->'quantity') IS DISTINCT FROM 'number') THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Invalid checkout lines.';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_lines) AS line(value)
    WHERE (value->>'quantity')::numeric<>trunc((value->>'quantity')::numeric)
      OR (value->>'quantity')::numeric NOT BETWEEN 1 AND 10) THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Invalid checkout quantity.';
  END IF;
  SELECT * INTO v_settings FROM plp_domain.merch_settings
    ORDER BY updated_at_ms,convex_id LIMIT 1;
  SELECT enabled,catalog_authority_transferred
    INTO v_runtime_enabled,v_catalog_authority_transferred
    FROM plp_app.merch_order_runtime_controls WHERE singleton;
  IF v_runtime_enabled IS DISTINCT FROM true OR v_catalog_authority_transferred IS DISTINCT FROM true THEN
    RETURN jsonb_build_object('ok',false,'error','Pemesanan merch belum dibuka.',
      'orderingMode','disabled','lines','[]'::jsonb,'subtotal',0,
      'totalQuantity',0,'lineCount',0,'currency','IDR');
  END IF;
  IF v_settings.source_mode IS DISTINCT FROM 'managed' THEN
    RETURN jsonb_build_object('ok',false,'error','Katalog merch belum tersedia.',
      'orderingMode',coalesce(v_settings.ordering_mode,'disabled'),'lines','[]'::jsonb,
      'subtotal',0,'totalQuantity',0,'lineCount',0,'currency','IDR');
  END IF;
  FOR v_group IN
    SELECT value->>'variantId' AS variant_id,
      sum((value->>'quantity')::numeric) AS quantity,min(ordinality) AS first_position
    FROM jsonb_array_elements(p_lines) WITH ORDINALITY AS line(value,ordinality)
    GROUP BY value->>'variantId' ORDER BY min(ordinality)
  LOOP
    v_quantity:=v_group.quantity::integer;
    v_variant:=NULL; v_product:=NULL; v_price:=NULL; v_cover_id:=NULL;
    v_valid:=false; v_error:=NULL;
    IF v_group.quantity>10 THEN
      v_error:='Jumlah barang tidak valid. Maksimum 10 per varian.';
      v_all_valid:=false;
      IF v_first_error IS NULL THEN v_first_error:=v_error; END IF;
      v_result_lines:=v_result_lines||jsonb_build_array(jsonb_build_object(
        'variantId',v_group.variant_id,'quantity',v_quantity,'productSlug','','productName','',
        'variantName','','sizeLabel',NULL,'colorLabel',NULL,'sku','',
        'unitPrice',NULL,'lineTotal',0,'coverMediaId',NULL,'valid',false,'error',v_error));
      CONTINUE;
    END IF;
    SELECT * INTO v_variant FROM plp_domain.merch_product_variants
      WHERE convex_id=v_group.variant_id;
    IF NOT FOUND THEN
      v_error:='Varian tidak ditemukan.';
    ELSIF NOT v_variant.is_active THEN
      v_error:='Varian '||v_variant.name||' tidak lagi tersedia.';
    ELSE
      SELECT * INTO v_product FROM plp_domain.merch_products
        WHERE convex_id=v_variant.product_id;
      IF NOT FOUND THEN
        v_error:='Produk tidak ditemukan.';
      ELSIF NOT v_product.is_visible OR v_product.archived_at_ms IS NOT NULL
        OR v_product.status<>'available' OR v_product.is_orderable IS DISTINCT FROM true THEN
        v_error:=v_product.name||' tidak dapat dipesan saat ini.';
      ELSE
        v_price:=coalesce(v_variant.price_amount,v_product.price_amount)::numeric;
        IF v_price IS NULL OR v_price<0 THEN
          v_error:='Harga varian '||v_variant.name||' belum tersedia.';
        ELSE
          SELECT media.public_media_id INTO v_cover_id
          FROM plp_domain.merch_product_images image
          JOIN plp_runtime.media_assets media ON media.convex_storage_id=image.storage_id
          WHERE image.product_id=v_product.convex_id AND image.role='cover'
            AND media.r2_bucket='plp-media-dev' AND media.public_media_id IS NOT NULL
            AND media.mime_type IN ('image/jpeg','image/png','image/webp')
          ORDER BY image.sort_order,image.convex_id LIMIT 1;
          v_valid:=true;
          v_line_count:=v_line_count+1;
          v_total_quantity:=v_total_quantity+v_quantity;
          v_subtotal:=v_subtotal+v_price*v_quantity;
        END IF;
      END IF;
    END IF;
    IF NOT v_valid THEN
      v_all_valid:=false;
      IF v_first_error IS NULL THEN v_first_error:=v_error; END IF;
      v_result_lines:=v_result_lines||jsonb_build_array(jsonb_build_object(
        'variantId',v_group.variant_id,'quantity',v_quantity,
        'productSlug',coalesce(v_product.slug,''),'productName',coalesce(v_product.name,''),
        'variantName',coalesce(v_variant.name,''),'sizeLabel',v_variant.size_label,
        'colorLabel',v_variant.color_label,'sku',coalesce(v_variant.sku,''),
        'unitPrice',v_price,'lineTotal',0,'coverMediaId',v_cover_id,'valid',false,'error',v_error));
    ELSE
      v_result_lines:=v_result_lines||jsonb_build_array(jsonb_build_object(
        'variantId',v_group.variant_id,'quantity',v_quantity,'productSlug',v_product.slug,
        'productName',v_product.name,'variantName',v_variant.name,
        'sizeLabel',v_variant.size_label,'colorLabel',v_variant.color_label,'sku',v_variant.sku,
        'unitPrice',v_price,'lineTotal',v_price*v_quantity,'coverMediaId',v_cover_id,
        'valid',true,'error',NULL));
    END IF;
  END LOOP;
  RETURN jsonb_build_object('ok',v_all_valid,'error',v_first_error,
    'orderingMode',coalesce(v_settings.ordering_mode,'disabled'),'lines',v_result_lines,
    'subtotal',v_subtotal,'totalQuantity',v_total_quantity,'lineCount',v_line_count,'currency','IDR');
END
$function$;

CREATE OR REPLACE FUNCTION plp_app.submit_merch_order_internal_v1(p_order jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $function$
DECLARE
  v_user_id text:=nullif(auth.jwt()->>'sub','');
  v_profile plp_domain.profiles;
  v_settings plp_domain.merch_settings;
  v_idempotency_key text;
  v_existing plp_domain.merch_orders;
  v_contact_name text;
  v_contact_phone text;
  v_customer_note text;
  v_group record;
  v_variant plp_domain.merch_product_variants;
  v_product plp_domain.merch_products;
  v_quantity integer;
  v_total_quantity integer:=0;
  v_line_count integer:=0;
  v_unit_price numeric;
  v_subtotal numeric:=0;
  v_order_id text;
  v_order_number text;
  v_attempt integer:=0;
  v_suffix text;
  v_now double precision:=date_part('epoch',clock_timestamp())*1000;
  v_item_snapshot jsonb;
  v_item_id text;
  v_event_id text;
  v_items jsonb:='[]'::jsonb;
  v_cover_id uuid;
  v_orders_enabled boolean;
  v_catalog_authority_transferred boolean;
BEGIN
  IF v_user_id IS NULL OR (auth.jwt()->>'role') IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='authenticated Clerk session required';
  END IF;
  SELECT enabled,catalog_authority_transferred
    INTO v_orders_enabled,v_catalog_authority_transferred
    FROM plp_app.merch_order_runtime_controls
    WHERE singleton FOR SHARE;
  IF v_orders_enabled IS DISTINCT FROM true OR v_catalog_authority_transferred IS DISTINCT FROM true THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='merch_orders_disabled';
  END IF;
  v_profile:=plp_app.require_merch_order_profile_v1(v_user_id);
  IF p_order IS NULL OR jsonb_typeof(p_order) IS DISTINCT FROM 'object'
    OR octet_length(p_order::text)>65536
    OR p_order-ARRAY['lines','contactName','contactPhone','customerNote','idempotencyKey']<>'{}'::jsonb
    OR jsonb_typeof(p_order->'lines') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_order->'contactName') IS DISTINCT FROM 'string'
    OR jsonb_typeof(p_order->'contactPhone') IS DISTINCT FROM 'string'
    OR jsonb_typeof(p_order->'idempotencyKey') IS DISTINCT FROM 'string'
    OR (p_order?'customerNote' AND jsonb_typeof(p_order->'customerNote') IS DISTINCT FROM 'string') THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Invalid order request.';
  END IF;
  v_idempotency_key:=plp_app.clean_merch_order_text_v1(p_order->>'idempotencyKey',100);
  IF v_idempotency_key IS NULL OR v_idempotency_key='' THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='merch_order_idempotency_invalid';
  END IF;
  SELECT * INTO v_settings FROM plp_domain.merch_settings
    ORDER BY updated_at_ms,convex_id LIMIT 1;
  IF v_settings.source_mode IS DISTINCT FROM 'managed'
    OR coalesce(v_settings.ordering_mode,'disabled')<>'request_order' THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='merch_orders_disabled';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('plp-merch-order:'||v_user_id||':'||v_idempotency_key,0));
  SELECT * INTO v_existing FROM plp_domain.merch_orders
    WHERE owner_subject=v_user_id AND idempotency_key=v_idempotency_key;
  IF FOUND THEN
    RETURN jsonb_build_object('orderId',v_existing.convex_id,'orderNumber',v_existing.order_number,'created',false);
  END IF;

  v_contact_name:=plp_app.clean_merch_order_text_v1(p_order->>'contactName',120);
  IF v_contact_name IS NULL OR length(v_contact_name)<2 OR v_contact_name ~ '<[^>]*>' THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='merch_order_contact_invalid';
  END IF;
  v_contact_phone:=plp_app.normalize_merch_order_phone_v1(
    plp_app.clean_merch_order_text_v1(p_order->>'contactPhone',20));
  IF length(v_contact_phone) NOT BETWEEN 10 AND 15 OR v_contact_phone !~ '^62[0-9]+$' THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='merch_order_contact_invalid';
  END IF;
  v_customer_note:=CASE WHEN coalesce(p_order->>'customerNote','')=''
    THEN NULL ELSE plp_app.clean_merch_order_text_v1(p_order->>'customerNote',500) END;

  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_order->'lines') AS line(value)
    WHERE jsonb_typeof(value) IS DISTINCT FROM 'object'
      OR value-'variantId'-'quantity'<>'{}'::jsonb
      OR jsonb_typeof(value->'variantId') IS DISTINCT FROM 'string'
      OR length(value->>'variantId') NOT BETWEEN 1 AND 128
      OR jsonb_typeof(value->'quantity') IS DISTINCT FROM 'number') THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Invalid order lines.';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_order->'lines') AS line(value)
    WHERE (value->>'quantity')::numeric<>trunc((value->>'quantity')::numeric)
      OR (value->>'quantity')::numeric NOT BETWEEN 1 AND 10) THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='merch_order_limits_exceeded';
  END IF;
  SELECT count(DISTINCT value->>'variantId') INTO v_line_count
    FROM jsonb_array_elements(p_order->'lines') AS line(value);
  IF v_line_count=0 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='merch_order_empty'; END IF;
  IF v_line_count>20 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='merch_order_limits_exceeded'; END IF;

  v_line_count:=0;
  FOR v_group IN
    SELECT value->>'variantId' AS variant_id,sum((value->>'quantity')::numeric) AS quantity,
      min(ordinality) AS first_position
    FROM jsonb_array_elements(p_order->'lines') WITH ORDINALITY AS line(value,ordinality)
    GROUP BY value->>'variantId' ORDER BY min(ordinality)
  LOOP
    IF v_group.quantity>10 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='merch_order_limits_exceeded'; END IF;
    v_quantity:=v_group.quantity::integer;
    SELECT * INTO v_variant FROM plp_domain.merch_product_variants
      WHERE convex_id=v_group.variant_id FOR UPDATE;
    IF NOT FOUND OR v_variant.is_active IS DISTINCT FROM true THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='merch_order_variant_unavailable';
    END IF;
    SELECT * INTO v_product FROM plp_domain.merch_products
      WHERE convex_id=v_variant.product_id FOR UPDATE;
    IF NOT FOUND OR v_product.is_visible IS DISTINCT FROM true OR v_product.archived_at_ms IS NOT NULL
      OR v_product.status<>'available' OR v_product.is_orderable IS DISTINCT FROM true THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='merch_order_variant_unavailable';
    END IF;
    v_unit_price:=coalesce(v_variant.price_amount,v_product.price_amount)::numeric;
    IF v_unit_price IS NULL OR v_unit_price<0 THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='merch_order_price_missing';
    END IF;
    SELECT media.public_media_id INTO v_cover_id
    FROM plp_domain.merch_product_images image
    JOIN plp_runtime.media_assets media ON media.convex_storage_id=image.storage_id
    WHERE image.product_id=v_product.convex_id AND image.role='cover'
      AND media.r2_bucket='plp-media-dev' AND media.public_media_id IS NOT NULL
      AND media.r2_object_key='convex/'||media.convex_storage_id AND media.public_access_enabled IS FALSE
      AND media.mime_type IN ('image/jpeg','image/png','image/webp') AND media.byte_count>0
    ORDER BY image.sort_order,image.convex_id LIMIT 1;
    v_items:=v_items||jsonb_build_array(jsonb_build_object(
      'productId',v_product.convex_id,'variantId',v_variant.convex_id,
      'productSlugSnapshot',v_product.slug,'productNameSnapshot',v_product.name,
      'variantNameSnapshot',v_variant.name,'sizeLabelSnapshot',v_variant.size_label,
      'colorLabelSnapshot',v_variant.color_label,'skuSnapshot',v_variant.sku,
      'unitPriceAmount',v_unit_price,'quantity',v_quantity,'lineTotalAmount',v_unit_price*v_quantity,
      'coverMediaIdSnapshot',v_cover_id));
    v_total_quantity:=v_total_quantity+v_quantity;
    v_subtotal:=v_subtotal+(v_unit_price*v_quantity);
    v_line_count:=v_line_count+1;
  END LOOP;
  IF v_total_quantity>50 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='merch_order_limits_exceeded'; END IF;
  IF v_total_quantity=0 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='merch_order_empty'; END IF;

  LOOP
    SELECT string_agg(substr('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
      floor(random()*36)::integer+1,1),'' ORDER BY digit.idx)
      INTO v_suffix FROM generate_series(1,6) AS digit(idx);
    v_order_number:='PLP-'||to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYYMMDD')||'-'||v_suffix;
    PERFORM pg_advisory_xact_lock(hashtextextended('plp-merch-order-number:'||v_order_number,0));
    EXIT WHEN NOT EXISTS (SELECT 1 FROM plp_domain.merch_orders WHERE order_number=v_order_number);
    v_attempt:=v_attempt+1;
    IF v_attempt>10 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='merch_order_number_unavailable'; END IF;
  END LOOP;
  v_order_id:='merchOrders:supabase:'||gen_random_uuid()::text;
  v_now:=date_part('epoch',clock_timestamp())*1000;
  INSERT INTO plp_domain.merch_orders(
    convex_id,order_number,owner_subject,profile_id,status,currency,subtotal_amount,total_amount,
    total_quantity,line_count,contact_name,contact_phone,customer_note,idempotency_key,
    submitted_at_ms,created_at_ms,updated_at_ms,record_origin,source_payload
  ) VALUES (
    v_order_id,v_order_number,v_user_id,v_profile.convex_id,'submitted','IDR',v_subtotal,v_subtotal,
    v_total_quantity,v_line_count,v_contact_name,v_contact_phone,v_customer_note,v_idempotency_key,
    v_now,v_now,v_now,'supabase_write',jsonb_build_object(
      '_id',v_order_id,'orderNumber',v_order_number,'ownerSubject',v_user_id,
      'profileId',v_profile.convex_id,'status','submitted','currency','IDR',
      'subtotalAmount',v_subtotal,'totalAmount',v_subtotal,'totalQuantity',v_total_quantity,
      'lineCount',v_line_count,'contactName',v_contact_name,'contactPhone',v_contact_phone,
      'customerNote',v_customer_note,'idempotencyKey',v_idempotency_key,
      'submittedAt',v_now,'createdAt',v_now,'updatedAt',v_now
    )
  );
  FOR v_item_snapshot IN SELECT value FROM jsonb_array_elements(v_items) AS item(value)
  LOOP
    v_item_id:='merchOrderItems:supabase:'||gen_random_uuid()::text;
    INSERT INTO plp_domain.merch_order_items(
      convex_id,order_id,product_id,variant_id,product_slug_snapshot,product_name_snapshot,
      variant_name_snapshot,size_label_snapshot,color_label_snapshot,sku_snapshot,
      unit_price_amount,quantity,line_total_amount,cover_media_id_snapshot,created_at_ms,
      record_origin,source_payload
    ) VALUES (
      v_item_id,v_order_id,v_item_snapshot->>'productId',v_item_snapshot->>'variantId',
      v_item_snapshot->>'productSlugSnapshot',v_item_snapshot->>'productNameSnapshot',
      v_item_snapshot->>'variantNameSnapshot',v_item_snapshot->>'sizeLabelSnapshot',
      v_item_snapshot->>'colorLabelSnapshot',v_item_snapshot->>'skuSnapshot',
      (v_item_snapshot->>'unitPriceAmount')::numeric,(v_item_snapshot->>'quantity')::integer,
      (v_item_snapshot->>'lineTotalAmount')::numeric,nullif(v_item_snapshot->>'coverMediaIdSnapshot','')::uuid,
      v_now,'supabase_write',v_item_snapshot||jsonb_build_object('_id',v_item_id,'orderId',v_order_id,'createdAt',v_now)
    );
  END LOOP;
  v_event_id:='merchOrderEvents:supabase:'||gen_random_uuid()::text;
  INSERT INTO plp_domain.merch_order_events(
    convex_id,order_id,event_type,actor_subject,actor_role,metadata,created_at_ms,record_origin,source_payload
  ) VALUES (
    v_event_id,v_order_id,'order_submitted',v_user_id,'member',
    jsonb_build_object('lineCount',v_line_count,'totalQuantity',v_total_quantity,'totalAmount',v_subtotal)::text,
    v_now,'supabase_write',jsonb_build_object('_id',v_event_id,'orderId',v_order_id,
      'eventType','order_submitted','actorSubject',v_user_id,'actorRole','member',
      'createdAt',v_now,'metadata',jsonb_build_object('lineCount',v_line_count,
        'totalQuantity',v_total_quantity,'totalAmount',v_subtotal)::text)
  );
  RETURN jsonb_build_object('orderId',v_order_id,'orderNumber',v_order_number,'created',true);
END
$function$;

CREATE OR REPLACE FUNCTION plp_app.my_merch_order_internal_v1(p_order_number text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $function$
DECLARE v_user_id text:=nullif(auth.jwt()->>'sub',''); v_order plp_domain.merch_orders;
BEGIN
  IF v_user_id IS NULL OR (auth.jwt()->>'role') IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='authenticated Clerk session required';
  END IF;
  SELECT * INTO v_order FROM plp_domain.merch_orders
    WHERE order_number=p_order_number AND owner_subject=v_user_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'orderNumber',v_order.order_number,'status',v_order.status,'currency',v_order.currency,
    'subtotalAmount',v_order.subtotal_amount,'totalAmount',v_order.total_amount,
    'totalQuantity',v_order.total_quantity,'lineCount',v_order.line_count,
    'contactName',v_order.contact_name,'contactPhone',v_order.contact_phone,
    'customerNote',v_order.customer_note,'submittedAt',v_order.submitted_at_ms,'createdAt',v_order.created_at_ms,
    'items',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'productSlugSnapshot',item.product_slug_snapshot,'productNameSnapshot',item.product_name_snapshot,
      'variantNameSnapshot',item.variant_name_snapshot,'sizeLabelSnapshot',item.size_label_snapshot,
      'colorLabelSnapshot',item.color_label_snapshot,'skuSnapshot',item.sku_snapshot,
      'unitPriceAmount',item.unit_price_amount,'quantity',item.quantity,
      'lineTotalAmount',item.line_total_amount,'coverMediaIdSnapshot',item.cover_media_id_snapshot
    ) ORDER BY item.created_at_ms,item.convex_id) FROM plp_domain.merch_order_items item
      WHERE item.order_id=v_order.convex_id),'[]'::jsonb),
    'events',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'eventType',event.event_type,'actorRole',event.actor_role,'createdAt',event.created_at_ms
    ) ORDER BY event.created_at_ms,event.convex_id) FROM plp_domain.merch_order_events event
      WHERE event.order_id=v_order.convex_id),'[]'::jsonb)
  );
END
$function$;

CREATE OR REPLACE FUNCTION plp_app.merch_ordering_readiness_internal_v1()
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $function$
DECLARE
  v_settings plp_domain.merch_settings;
  v_source_mode text;
  v_ordering_mode text;
  v_product_count integer:=0;
  v_active_variant_count integer:=0;
  v_priced_variant_count integer:=0;
  v_catalog_authority_transferred boolean:=false;
  v_runtime_enabled boolean:=false;
  v_issues text[]:=ARRAY[]::text[];
BEGIN
  SELECT * INTO v_settings FROM plp_domain.merch_settings
    ORDER BY updated_at_ms,convex_id LIMIT 1;
  SELECT enabled,catalog_authority_transferred INTO v_runtime_enabled,v_catalog_authority_transferred
    FROM plp_app.merch_order_runtime_controls WHERE singleton;
  v_source_mode:=coalesce(v_settings.source_mode,'static_fallback');
  v_ordering_mode:=CASE WHEN v_runtime_enabled AND v_catalog_authority_transferred
    THEN coalesce(v_settings.ordering_mode,'disabled') ELSE 'disabled' END;

  WITH valid_products AS (
    SELECT convex_id,price_amount FROM plp_domain.merch_products
    WHERE is_orderable IS TRUE AND is_visible IS TRUE AND archived_at_ms IS NULL
      AND status='available'
  ), counts AS (
    SELECT count(DISTINCT product.convex_id)::integer AS product_count,
      count(variant.convex_id) FILTER (WHERE variant.is_active IS TRUE)::integer AS active_count,
      count(variant.convex_id) FILTER (WHERE variant.is_active IS TRUE
        AND coalesce(variant.price_amount,product.price_amount) IS NOT NULL
        AND coalesce(variant.price_amount,product.price_amount)>=0)::integer AS priced_count
    FROM valid_products product
    LEFT JOIN plp_domain.merch_product_variants variant ON variant.product_id=product.convex_id
  )
  SELECT product_count,active_count,priced_count
    INTO v_product_count,v_active_variant_count,v_priced_variant_count FROM counts;

  IF v_source_mode<>'managed' THEN v_issues:=array_append(v_issues,'Katalog belum dalam mode managed.'); END IF;
  IF NOT v_catalog_authority_transferred THEN
    v_issues:=array_append(v_issues,'Kepemilikan katalog Supabase belum diverifikasi.');
  END IF;
  IF v_product_count=0 THEN v_issues:=array_append(v_issues,'Belum ada produk yang siap dipesan.'); END IF;
  IF v_active_variant_count=0 THEN v_issues:=array_append(v_issues,'Tidak ada varian aktif.'); END IF;
  IF v_priced_variant_count=0 AND v_active_variant_count>0 THEN
    v_issues:=array_append(v_issues,'Tidak ada varian dengan harga numerik.');
  END IF;
  RETURN jsonb_build_object(
    'ready',cardinality(v_issues)=0,'issues',to_jsonb(v_issues),
    'catalogAuthorityTransferred',v_catalog_authority_transferred,
    'orderingMode',v_ordering_mode,'sourceMode',v_source_mode,
    'orderableProductCount',v_product_count,'activeVariantCount',v_active_variant_count,
    'pricedVariantCount',v_priced_variant_count
  );
END
$function$;

CREATE OR REPLACE FUNCTION public.plp_merch_ordering_admin_v1(
  p_admin_token text,p_operation text,p_args jsonb
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  v_session jsonb;
  v_admin_id text;
  v_admin_label text;
  v_mode text;
  v_now double precision:=date_part('epoch',clock_timestamp())*1000;
  v_settings plp_domain.merch_settings;
  v_readiness jsonb;
BEGIN
  v_session:=public.plp_admin_session_v1(p_admin_token);
  IF v_session IS NULL OR (
    coalesce(v_session #>> '{access,role}','')<>'superadmin'
    AND NOT (coalesce(v_session #> '{access,permissions}','[]'::jsonb) ? 'merch')
  ) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='ADMIN_RBAC_FORBIDDEN';
  END IF;
  v_admin_id:=v_session #>> '{admin,_id}';
  v_admin_label:=v_session #>> '{admin,label}';

  IF p_operation='getMerchOrderingReadiness' THEN
    IF p_args IS NOT NULL AND (jsonb_typeof(p_args) IS DISTINCT FROM 'object'
      OR p_args<>'{}'::jsonb) THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Invalid merch ordering request.';
    END IF;
    RETURN plp_app.merch_ordering_readiness_internal_v1();
  END IF;
  IF p_operation IS DISTINCT FROM 'setMerchOrderingMode'
    OR p_args IS NULL OR jsonb_typeof(p_args) IS DISTINCT FROM 'object'
    OR p_args-ARRAY['orderingMode']<>'{}'::jsonb
    OR jsonb_typeof(p_args->'orderingMode') IS DISTINCT FROM 'string'
    OR p_args->>'orderingMode' NOT IN ('disabled','request_order') THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Invalid merch ordering request.';
  END IF;

  v_mode:=p_args->>'orderingMode';
  PERFORM pg_advisory_xact_lock(hashtextextended('plp-merch-ordering-admin',0));
  SELECT * INTO v_settings FROM plp_domain.merch_settings
    ORDER BY updated_at_ms,convex_id LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='merch_ordering_settings_missing';
  END IF;
  IF v_mode='request_order' THEN
    v_readiness:=plp_app.merch_ordering_readiness_internal_v1();
    IF v_readiness->>'ready'<>'true' THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='merch_ordering_not_ready';
    END IF;
  END IF;

  UPDATE plp_app.merch_order_runtime_controls SET enabled=(v_mode='request_order'),updated_at=now()
    WHERE singleton;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='merch_orders_disabled'; END IF;
  UPDATE plp_domain.merch_settings SET ordering_mode=v_mode,updated_at_ms=v_now,
    updated_by=v_admin_label,record_origin='supabase_write',
    source_payload=source_payload||jsonb_build_object(
      'orderingMode',v_mode,'updatedAt',v_now,'updatedBy',v_admin_label
    ) WHERE convex_id=v_settings.convex_id;
  INSERT INTO plp_app.admin_audit_logs(action,actor_admin_id,metadata)
    VALUES('merch_ordering_mode_changed',v_admin_id,
      jsonb_build_object('orderingMode',v_mode,'runtimeEnabled',v_mode='request_order'));
  RETURN jsonb_build_object('ok',true,'orderingMode',v_mode);
END
$function$;

REVOKE ALL ON FUNCTION plp_app.clean_merch_order_text_v1(text,integer),
  plp_app.normalize_merch_order_phone_v1(text),
  plp_app.require_merch_order_profile_v1(text),
  plp_app.merch_checkout_preview_internal_v1(jsonb),
  plp_app.submit_merch_order_internal_v1(jsonb),
  plp_app.my_merch_order_internal_v1(text),
  plp_app.merch_ordering_readiness_internal_v1()
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.plp_merch_checkout_preview_v1(p_lines jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
BEGIN
  IF nullif(auth.jwt()->>'sub','') IS NULL OR (auth.jwt()->>'role') IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='authenticated Clerk session required';
  END IF;
  RETURN plp_app.merch_checkout_preview_internal_v1(p_lines);
END
$function$;

CREATE OR REPLACE FUNCTION public.plp_submit_merch_order_v1(p_order jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
BEGIN
  RETURN plp_app.submit_merch_order_internal_v1(p_order);
END
$function$;

CREATE OR REPLACE FUNCTION public.plp_my_merch_order_v1(p_order_number text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
BEGIN
  RETURN plp_app.my_merch_order_internal_v1(p_order_number);
END
$function$;

REVOKE ALL ON FUNCTION public.plp_merch_checkout_preview_v1(jsonb),
  public.plp_submit_merch_order_v1(jsonb),public.plp_my_merch_order_v1(text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.plp_merch_checkout_preview_v1(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.plp_submit_merch_order_v1(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.plp_my_merch_order_v1(text) TO authenticated;
REVOKE ALL ON FUNCTION public.plp_merch_ordering_admin_v1(text,text,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.plp_merch_ordering_admin_v1(text,text,jsonb) TO service_role;

DO $verify$
BEGIN
  IF (SELECT count(*) FROM plp_domain.merch_orders)<>0
    OR (SELECT count(*) FROM plp_domain.merch_order_items)<>0
    OR (SELECT count(*) FROM plp_domain.merch_order_events)<>0 THEN
    RAISE EXCEPTION 'Order runtime migration must not import or overwrite historical orders';
  END IF;
  IF (SELECT enabled FROM plp_app.merch_order_runtime_controls WHERE singleton) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Merch order runtime must remain disabled until Supabase admin ownership is verified';
  END IF;
  IF (SELECT catalog_authority_transferred FROM plp_app.merch_order_runtime_controls
      WHERE singleton) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Supabase catalog authority must remain untransferred until its cutover is verified';
  END IF;
  IF has_table_privilege('anon','plp_domain.merch_orders','SELECT')
    OR has_table_privilege('authenticated','plp_domain.merch_orders','SELECT')
    OR has_table_privilege('authenticated','plp_domain.merch_order_items','INSERT')
    OR has_function_privilege('anon','public.plp_submit_merch_order_v1(jsonb)','EXECUTE')
    OR has_function_privilege('authenticated','plp_app.submit_merch_order_internal_v1(jsonb)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.plp_submit_merch_order_v1(jsonb)','EXECUTE')
    OR has_function_privilege('anon','public.plp_merch_ordering_admin_v1(text,text,jsonb)','EXECUTE')
    OR has_function_privilege('authenticated','public.plp_merch_ordering_admin_v1(text,text,jsonb)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.plp_merch_ordering_admin_v1(text,text,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'Merch order access grants are unsafe';
  END IF;
END $verify$;
COMMIT;
