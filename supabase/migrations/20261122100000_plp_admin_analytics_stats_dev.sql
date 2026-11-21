-- DEV admin analytics read RPC and coarse, data-free Realtime invalidation.
BEGIN;

CREATE TABLE IF NOT EXISTS public.plp_admin_analytics_signal_v1 (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  updated_at_ms double precision NOT NULL CHECK (updated_at_ms>=0)
);
INSERT INTO public.plp_admin_analytics_signal_v1(singleton,updated_at_ms)
VALUES (true,floor(pg_catalog.date_part('epoch',pg_catalog.clock_timestamp())*1000/15000)*15000)
ON CONFLICT (singleton) DO NOTHING;
ALTER TABLE public.plp_admin_analytics_signal_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plp_admin_analytics_signal_v1 FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.plp_admin_analytics_signal_v1 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.plp_admin_analytics_signal_v1 TO anon,authenticated;
DROP POLICY IF EXISTS plp_admin_analytics_signal_select
  ON public.plp_admin_analytics_signal_v1;
CREATE POLICY plp_admin_analytics_signal_select
  ON public.plp_admin_analytics_signal_v1 FOR SELECT TO anon,authenticated USING (true);
ALTER TABLE public.plp_admin_analytics_signal_v1 REPLICA IDENTITY FULL;

CREATE OR REPLACE FUNCTION plp_runtime.bump_admin_analytics_signal_v1()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  v_bucket_ms double precision := floor(
    pg_catalog.date_part('epoch',pg_catalog.clock_timestamp())*1000/15000
  )*15000;
BEGIN
  UPDATE public.plp_admin_analytics_signal_v1
  SET updated_at_ms=v_bucket_ms
  WHERE singleton AND updated_at_ms<v_bucket_ms;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION plp_runtime.bump_admin_analytics_signal_v1()
  FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS plp_admin_analytics_signal_after_event
  ON plp_domain.analytics_events;
CREATE TRIGGER plp_admin_analytics_signal_after_event
AFTER INSERT ON plp_domain.analytics_events
FOR EACH ROW EXECUTE FUNCTION plp_runtime.bump_admin_analytics_signal_v1();

DO $publication$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_publication WHERE pubname='supabase_realtime')
    AND NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_publication_tables
      WHERE pubname='supabase_realtime' AND schemaname='public'
        AND tablename='plp_admin_analytics_signal_v1'
    ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.plp_admin_analytics_signal_v1';
  END IF;
END
$publication$;

CREATE OR REPLACE FUNCTION public.plp_admin_analytics_stats_v1(p_admin_token text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  v_session jsonb := public.plp_admin_session_v1(p_admin_token);
  v_now_ms double precision := pg_catalog.date_part('epoch',pg_catalog.statement_timestamp())*1000;
  v_today_ms double precision;
  v_last24h_ms double precision;
  v_seven_days_ago_ms double precision;
  v_landing_events double precision[];
  v_app_open_events double precision[];
  v_sign_in_events double precision[];
  v_app_events double precision[];
  v_active_users bigint;
  v_landing_today bigint;
  v_app_last24h bigint;
  v_landing_trend jsonb;
  v_app_trend jsonb;
  v_landing_total double precision;
  v_app_open_total double precision;
  v_sign_in_total double precision;
  v_captured_at double precision;
  v_complete boolean;
BEGIN
  IF v_session IS NULL OR (
    coalesce(v_session #>> '{access,role}','')<>'superadmin'
    AND NOT (coalesce(v_session #> '{access,permissions}','[]'::jsonb) ? 'dashboard')
  ) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='ADMIN_RBAC_FORBIDDEN';
  END IF;

  v_today_ms := floor(v_now_ms/86400000)*86400000;
  v_last24h_ms := v_now_ms-86400000;
  v_seven_days_ago_ms := v_now_ms-604800000;

  SELECT coalesce(pg_catalog.array_agg(events.created_at_ms
      ORDER BY events.created_at_ms,events.convex_id),ARRAY[]::double precision[])
  INTO v_landing_events
  FROM (
    SELECT convex_id,created_at_ms FROM plp_domain.analytics_events
    WHERE event_type='landing_view' AND created_at_ms>=v_seven_days_ago_ms
    ORDER BY created_at_ms,convex_id LIMIT 2000
  ) events;
  SELECT coalesce(pg_catalog.array_agg(events.created_at_ms
      ORDER BY events.created_at_ms,events.convex_id),ARRAY[]::double precision[])
  INTO v_app_open_events
  FROM (
    SELECT convex_id,created_at_ms FROM plp_domain.analytics_events
    WHERE event_type='app_open' AND created_at_ms>=v_seven_days_ago_ms
    ORDER BY created_at_ms,convex_id LIMIT 2000
  ) events;
  SELECT coalesce(pg_catalog.array_agg(events.created_at_ms
      ORDER BY events.created_at_ms,events.convex_id),ARRAY[]::double precision[])
  INTO v_sign_in_events
  FROM (
    SELECT convex_id,created_at_ms FROM plp_domain.analytics_events
    WHERE event_type='sign_in_seen' AND created_at_ms>=v_seven_days_ago_ms
    ORDER BY created_at_ms,convex_id LIMIT 2000
  ) events;

  SELECT count(DISTINCT events.clerk_user_id) INTO v_active_users
  FROM (
    (SELECT convex_id,created_at_ms,clerk_user_id FROM plp_domain.analytics_events
      WHERE event_type='app_open' AND created_at_ms>=v_seven_days_ago_ms
      ORDER BY created_at_ms,convex_id LIMIT 2000)
    UNION ALL
    (SELECT convex_id,created_at_ms,clerk_user_id FROM plp_domain.analytics_events
      WHERE event_type='sign_in_seen' AND created_at_ms>=v_seven_days_ago_ms
      ORDER BY created_at_ms,convex_id LIMIT 2000)
  ) events
  WHERE events.created_at_ms>=v_last24h_ms AND events.clerk_user_id IS NOT NULL;

  SELECT count(*) INTO v_landing_today
  FROM pg_catalog.unnest(v_landing_events) AS events(created_at_ms)
  WHERE events.created_at_ms>=v_today_ms;
  v_app_events := v_app_open_events||v_sign_in_events;
  SELECT count(*) INTO v_app_last24h
  FROM pg_catalog.unnest(v_app_events) AS events(created_at_ms)
  WHERE events.created_at_ms>=v_last24h_ms;

  SELECT coalesce(pg_catalog.jsonb_agg(daily.event_count ORDER BY daily.offset_days),'[]'::jsonb)
  INTO v_landing_trend
  FROM (
    SELECT days.offset_days,(
      SELECT count(*) FROM pg_catalog.unnest(v_landing_events) AS events(created_at_ms)
      WHERE events.created_at_ms>=v_today_ms+days.offset_days*86400000
        AND events.created_at_ms<v_today_ms+(days.offset_days+1)*86400000
    ) AS event_count
    FROM pg_catalog.generate_series(-6,0) AS days(offset_days)
  ) daily;
  SELECT coalesce(pg_catalog.jsonb_agg(daily.event_count ORDER BY daily.offset_days),'[]'::jsonb)
  INTO v_app_trend
  FROM (
    SELECT days.offset_days,(
      SELECT count(*) FROM pg_catalog.unnest(v_app_events) AS events(created_at_ms)
      WHERE events.created_at_ms>=v_today_ms+days.offset_days*86400000
        AND events.created_at_ms<v_today_ms+(days.offset_days+1)*86400000
    ) AS event_count
    FROM pg_catalog.generate_series(-6,0) AS days(offset_days)
  ) daily;

  SELECT landing_views,app_opens,sign_ins,backfilled_at_ms
  INTO v_landing_total,v_app_open_total,v_sign_in_total,v_captured_at
  FROM plp_domain.analytics_counters WHERE key='global';
  v_complete := coalesce(v_captured_at>0,false);

  RETURN pg_catalog.jsonb_build_object(
    'complete',v_complete,
    'capturedAt',CASE WHEN v_complete THEN v_captured_at END,
    'recentCapped',
      pg_catalog.cardinality(v_landing_events)>=2000
      OR pg_catalog.cardinality(v_app_open_events)>=2000
      OR pg_catalog.cardinality(v_sign_in_events)>=2000,
    'landingViews',pg_catalog.jsonb_build_object(
      'total',CASE WHEN v_complete THEN coalesce(v_landing_total,0) END,
      'today',v_landing_today,
      'last7d',pg_catalog.cardinality(v_landing_events),
      'trend7d',v_landing_trend
    ),
    'appOpens',pg_catalog.jsonb_build_object(
      'total',CASE WHEN v_complete THEN coalesce(v_app_open_total,0)+coalesce(v_sign_in_total,0) END,
      'last24h',v_app_last24h,
      'activeUsersLast24h',v_active_users,
      'trend7d',v_app_trend
    )
  );
END
$function$;
REVOKE ALL ON FUNCTION public.plp_admin_analytics_stats_v1(text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.plp_admin_analytics_stats_v1(text) TO service_role;

DO $verify$
BEGIN
  IF has_function_privilege('anon','public.plp_admin_analytics_stats_v1(text)','EXECUTE')
    OR has_function_privilege('authenticated','public.plp_admin_analytics_stats_v1(text)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.plp_admin_analytics_stats_v1(text)','EXECUTE')
    OR NOT (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
      FROM pg_catalog.pg_proc
      WHERE oid='public.plp_admin_analytics_stats_v1(text)'::regprocedure)
    OR has_table_privilege('anon','plp_admin_analytics_signal_v1','UPDATE')
    OR has_table_privilege('authenticated','plp_admin_analytics_signal_v1','INSERT')
    OR NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_publication_tables
      WHERE pubname='supabase_realtime' AND schemaname='public'
        AND tablename='plp_admin_analytics_signal_v1'
    ) THEN
    RAISE EXCEPTION 'Admin analytics RPC or Realtime boundary is incomplete';
  END IF;
END
$verify$;

COMMIT;
