-- DEV contract test. The synthetic events and counter updates are rolled back.
BEGIN;
SELECT pg_catalog.set_config('request.jwt.claims','{}',true);
CREATE TEMP TABLE analytics_counter_before ON COMMIT DROP AS
SELECT landing_views,app_opens,sign_ins FROM plp_domain.analytics_counters WHERE key='global';

DO $grants$
BEGIN
  IF NOT has_function_privilege('anon','public.plp_record_analytics_event_v1(text,text,text,text,text)','EXECUTE')
    OR has_table_privilege('anon','plp_domain.analytics_events','SELECT')
    OR has_table_privilege('anon','plp_domain.analytics_events','INSERT')
    OR has_table_privilege('authenticated','plp_domain.analytics_events','UPDATE')
    OR has_table_privilege('anon','plp_domain.analytics_counters','SELECT')
    OR has_function_privilege('anon','plp_runtime.record_analytics_event_internal_v1(text,text,text,text,text)','EXECUTE')
    OR has_function_privilege('authenticated','plp_runtime.record_analytics_event_internal_v1(text,text,text,text,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Analytics table/RPC grants are not scoped';
  END IF;
END
$grants$;

SET LOCAL ROLE anon;
DO $anonymous$
DECLARE
  v_first jsonb;
  v_duplicate jsonb;
  v_failed boolean := false;
BEGIN
  v_first := public.plp_record_analytics_event_v1(
    'landing_view','/analytics-contract','https://contract.example',
    'analytics-contract-session','analytics-contract-event'
  );
  v_duplicate := public.plp_record_analytics_event_v1(
    'landing_view','/analytics-contract','https://contract.example',
    'analytics-contract-session','analytics-contract-event'
  );
  IF v_first IS DISTINCT FROM '{"ok":true,"duplicate":false}'::jsonb
    OR v_duplicate IS DISTINCT FROM '{"ok":true,"duplicate":true}'::jsonb THEN
    RAISE EXCEPTION 'Analytics event idempotency mismatch';
  END IF;
  BEGIN
    PERFORM public.plp_record_analytics_event_v1(
      'app_open','/home',NULL,NULL,'analytics-contract-anonymous-app-open'
    );
  EXCEPTION WHEN SQLSTATE '42501' THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN RAISE EXCEPTION 'Anonymous app-open was accepted without a verified subject'; END IF;

  v_failed := false;
  BEGIN
    PERFORM public.plp_record_analytics_event_v1(
      'arbitrary','/',NULL,'analytics-contract-session','analytics-contract-invalid'
    );
  EXCEPTION WHEN SQLSTATE '22023' THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN RAISE EXCEPTION 'Invalid analytics event type was accepted'; END IF;
END
$anonymous$;

RESET ROLE;
SELECT pg_catalog.set_config(
  'request.jwt.claims','{"sub":"clerk:analytics-contract-user","role":"authenticated"}',true
);
SET LOCAL ROLE authenticated;
DO $authenticated$
DECLARE v_result jsonb;
BEGIN
  v_result := public.plp_record_analytics_event_v1(
    'app_open','/home',NULL,NULL,'analytics-contract-authenticated-app-open'
  );
  IF v_result IS DISTINCT FROM '{"ok":true,"duplicate":false}'::jsonb THEN
    RAISE EXCEPTION 'Authenticated analytics event write failed';
  END IF;
END
$authenticated$;

RESET ROLE;
DO $readback$
DECLARE
  v_before analytics_counter_before%ROWTYPE;
  v_after plp_domain.analytics_counters%ROWTYPE;
BEGIN
  SELECT * INTO v_before FROM analytics_counter_before;
  SELECT * INTO v_after FROM plp_domain.analytics_counters WHERE key='global';
  IF v_after.landing_views IS DISTINCT FROM v_before.landing_views+1
    OR v_after.app_opens IS DISTINCT FROM v_before.app_opens+1
    OR v_after.sign_ins IS DISTINCT FROM v_before.sign_ins
    OR (v_after.source_payload->>'landingViews')::double precision IS DISTINCT FROM v_after.landing_views
    OR (v_after.source_payload->>'appOpens')::double precision IS DISTINCT FROM v_after.app_opens
    OR (v_after.source_payload->>'signIns')::double precision IS DISTINCT FROM v_after.sign_ins
    OR (v_after.source_payload->>'updatedAt')::double precision IS DISTINCT FROM v_after.updated_at_ms THEN
    RAISE EXCEPTION 'Analytics counter or compatibility payload did not increment exactly once';
  END IF;
  IF EXISTS (
    SELECT 1 FROM plp_domain.analytics_events
    WHERE event_id='analytics-contract-event' AND clerk_user_id IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Client-supplied Clerk identity was persisted';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM plp_domain.analytics_events
    WHERE event_id='analytics-contract-authenticated-app-open'
      AND clerk_user_id='clerk:analytics-contract-user'
  ) THEN
    RAISE EXCEPTION 'Analytics identity was not derived from the request JWT subject';
  END IF;
END
$readback$;

ROLLBACK;
