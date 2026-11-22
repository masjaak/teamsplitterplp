-- Remove only the staged request-order API; keep the merch catalog and R2 aliases.
BEGIN;
DO $guard$
BEGIN
  IF EXISTS (SELECT 1 FROM plp_domain.merch_orders WHERE record_origin='supabase_write')
    OR EXISTS (SELECT 1 FROM plp_domain.merch_order_items WHERE record_origin='supabase_write')
    OR EXISTS (SELECT 1 FROM plp_domain.merch_order_events WHERE record_origin='supabase_write') THEN
    RAISE EXCEPTION 'refusing rollback after Supabase merch order writes';
  END IF;
END $guard$;

DROP FUNCTION IF EXISTS public.plp_my_merch_order_v1(text);
DROP FUNCTION IF EXISTS public.plp_submit_merch_order_v1(jsonb);
DROP FUNCTION IF EXISTS public.plp_merch_checkout_preview_v1(jsonb);
DROP FUNCTION IF EXISTS public.plp_merch_ordering_admin_v1(text,text,jsonb);
DROP FUNCTION IF EXISTS plp_app.my_merch_order_internal_v1(text);
DROP FUNCTION IF EXISTS plp_app.submit_merch_order_internal_v1(jsonb);
DROP FUNCTION IF EXISTS plp_app.merch_checkout_preview_internal_v1(jsonb);
DROP FUNCTION IF EXISTS plp_app.merch_ordering_readiness_internal_v1();
DROP FUNCTION IF EXISTS plp_app.require_merch_order_profile_v1(text);
DROP FUNCTION IF EXISTS plp_app.normalize_merch_order_phone_v1(text);
DROP FUNCTION IF EXISTS plp_app.clean_merch_order_text_v1(text,integer);
DROP TABLE IF EXISTS plp_domain.merch_order_events;
DROP TABLE IF EXISTS plp_domain.merch_order_items;
DROP TABLE IF EXISTS plp_domain.merch_orders;
DROP TABLE IF EXISTS plp_app.merch_order_runtime_controls;
COMMIT;
