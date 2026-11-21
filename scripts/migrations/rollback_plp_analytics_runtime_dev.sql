-- DEV-only rollback for the typed analytics projection and event RPC.
BEGIN;

DO $rollback_guard$
BEGIN
  IF EXISTS (
    SELECT 1 FROM plp_domain.analytics_events WHERE record_origin='supabase_write'
  ) OR EXISTS (
    SELECT 1 FROM plp_domain.analytics_counters WHERE record_origin='supabase_write'
  ) THEN
    RAISE EXCEPTION 'Cannot rollback analytics with Supabase writes; reconcile them first';
  END IF;
END
$rollback_guard$;

DROP FUNCTION IF EXISTS public.plp_record_analytics_event_v1(text,text,text,text,text);
DROP FUNCTION IF EXISTS plp_runtime.record_analytics_event_internal_v1(text,text,text,text,text);
DROP TABLE IF EXISTS plp_domain.analytics_events;
DROP TABLE IF EXISTS plp_domain.analytics_counters;

COMMIT;
