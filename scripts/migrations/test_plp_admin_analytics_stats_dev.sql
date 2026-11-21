-- DEV-only admin analytics read and coarse Realtime signal contract.
BEGIN;

DO $fixture$
DECLARE
  v_now bigint := (pg_catalog.date_part('epoch',pg_catalog.clock_timestamp())*1000)::bigint;
BEGIN
  INSERT INTO plp_app.admins(id,username,password_hash,salt,iterations,label)
  VALUES
    ('analytics-admin-contract','analytics-admin-contract',pg_catalog.repeat('0',64),'00',1,'Fixture'),
    ('analytics-no-dashboard-contract','analytics-no-dashboard-contract',pg_catalog.repeat('0',64),'00',1,'Fixture')
  ON CONFLICT(id) DO NOTHING;
  INSERT INTO plp_app.admin_access(admin_id,role,status,permissions)
  VALUES
    ('analytics-admin-contract','admin','active',ARRAY['dashboard']),
    ('analytics-no-dashboard-contract','admin','active',ARRAY['member_review'])
  ON CONFLICT(admin_id) DO NOTHING;
  INSERT INTO plp_app.admin_sessions(token_hash,admin_id,expires_at_ms)
  VALUES
    (pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.repeat('c',64),'UTF8')),'hex'),
      'analytics-admin-contract',v_now+3600000),
    (pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.repeat('d',64),'UTF8')),'hex'),
      'analytics-no-dashboard-contract',v_now+3600000)
  ON CONFLICT(token_hash) DO NOTHING;
END
$fixture$;

UPDATE public.plp_admin_analytics_signal_v1 SET updated_at_ms=0 WHERE singleton;
INSERT INTO plp_domain.analytics_events(
  convex_id,event_type,path,anonymous_session_id,event_id,created_at_ms,
  record_origin,source_payload
) VALUES (
  'analyticsEvents:admin-contract','landing_view','/admin-contract','admin-contract-session',
  'analytics-admin-contract-event',
  pg_catalog.date_part('epoch',pg_catalog.clock_timestamp())*1000,'supabase_write',
  pg_catalog.jsonb_build_object('_id','analyticsEvents:admin-contract','eventType','landing_view',
    'path','/admin-contract','anonymousSessionId','admin-contract-session',
    'eventId','analytics-admin-contract-event',
    'createdAt',pg_catalog.date_part('epoch',pg_catalog.clock_timestamp())*1000)
);

SET LOCAL ROLE service_role;
DO $authorized$
DECLARE v_stats jsonb;
BEGIN
  IF NOT has_function_privilege('anon','public.plp_admin_analytics_stats_v1(text)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.plp_admin_analytics_stats_v1(text)','EXECUTE') THEN
    RAISE EXCEPTION 'Admin analytics RPC grants are not service-role only';
  END IF;
  v_stats := public.plp_admin_analytics_stats_v1(pg_catalog.repeat('c',64));
  IF v_stats->>'complete' IS NULL
    OR jsonb_array_length(v_stats#>'{landingViews,trend7d}')<>7
    OR jsonb_array_length(v_stats#>'{appOpens,trend7d}')<>7
    OR (v_stats#>>'{landingViews,last7d}')::integer<1
    OR v_stats ? 'clerkUserId' THEN
    RAISE EXCEPTION 'Admin analytics response is incomplete or leaks event rows';
  END IF;

  BEGIN
    PERFORM public.plp_admin_analytics_stats_v1(pg_catalog.repeat('d',64));
    RAISE EXCEPTION 'Admin without dashboard capability was accepted';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  BEGIN
    PERFORM public.plp_admin_analytics_stats_v1(pg_catalog.repeat('e',64));
    RAISE EXCEPTION 'Invalid admin session was accepted';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;
END
$authorized$;
RESET ROLE;

DO $signal$
DECLARE v_after double precision;
BEGIN
  SELECT updated_at_ms INTO v_after FROM public.plp_admin_analytics_signal_v1 WHERE singleton;
  IF v_after<=0 THEN RAISE EXCEPTION 'Analytics insert did not emit Realtime invalidation'; END IF;
END
$signal$;

ROLLBACK;
