-- DEV analytics event and counter projection with a public, bounded write RPC.
BEGIN;

CREATE TABLE IF NOT EXISTS plp_domain.analytics_events (
  convex_id text PRIMARY KEY,
  event_type text NOT NULL CHECK (event_type IN ('landing_view','app_open','sign_in_seen')),
  path text NOT NULL,
  referrer text,
  anonymous_session_id text,
  clerk_user_id text,
  event_id text,
  created_at_ms double precision NOT NULL CHECK (created_at_ms>=0),
  source_run_id uuid REFERENCES plp_migration.import_runs(run_id) ON DELETE RESTRICT,
  record_origin text NOT NULL DEFAULT 'snapshot' CHECK (record_origin IN ('snapshot','supabase_write')),
  loaded_at timestamptz NOT NULL DEFAULT now(),
  source_payload jsonb NOT NULL CHECK (
    jsonb_typeof(source_payload)='object' AND source_payload->>'_id'=convex_id
  )
);
CREATE INDEX IF NOT EXISTS analytics_events_type_created_idx
  ON plp_domain.analytics_events(event_type,created_at_ms DESC,convex_id DESC);
CREATE INDEX IF NOT EXISTS analytics_events_clerk_user_idx
  ON plp_domain.analytics_events(clerk_user_id,created_at_ms DESC)
  WHERE clerk_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS analytics_events_session_created_idx
  ON plp_domain.analytics_events(anonymous_session_id,created_at_ms DESC)
  WHERE anonymous_session_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS analytics_events_event_id_uq
  ON plp_domain.analytics_events(event_id) WHERE event_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS plp_domain.analytics_counters (
  convex_id text PRIMARY KEY,
  key text NOT NULL UNIQUE,
  landing_views double precision NOT NULL CHECK (landing_views>=0),
  app_opens double precision NOT NULL CHECK (app_opens>=0),
  sign_ins double precision NOT NULL CHECK (sign_ins>=0),
  backfilled_at_ms double precision CHECK (backfilled_at_ms>=0),
  updated_at_ms double precision NOT NULL CHECK (updated_at_ms>=0),
  source_run_id uuid REFERENCES plp_migration.import_runs(run_id) ON DELETE RESTRICT,
  record_origin text NOT NULL DEFAULT 'snapshot' CHECK (record_origin IN ('snapshot','supabase_write')),
  loaded_at timestamptz NOT NULL DEFAULT now(),
  source_payload jsonb NOT NULL CHECK (
    jsonb_typeof(source_payload)='object' AND source_payload->>'_id'=convex_id
  )
);

ALTER TABLE plp_domain.analytics_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.analytics_events FORCE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.analytics_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.analytics_counters FORCE ROW LEVEL SECURITY;
REVOKE ALL ON plp_domain.analytics_events FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON plp_domain.analytics_counters FROM PUBLIC,anon,authenticated,service_role;

DO $preflight$
DECLARE
  v_run_id uuid;
  v_events bigint;
  v_invalid_events bigint;
  v_duplicate_event_ids bigint;
  v_counters bigint;
  v_invalid_counters bigint;
BEGIN
  SELECT run_id INTO v_run_id
  FROM plp_migration.import_runs
  WHERE source_deployment='mellow-ermine-742'
    AND source_environment='production'
    AND status IN ('imported','reconciled')
  ORDER BY completed_at DESC NULLS LAST
  LIMIT 1;
  IF v_run_id IS NULL THEN RAISE EXCEPTION 'Verified PLP analytics snapshot import missing'; END IF;

  SELECT count(*),count(*) FILTER (WHERE
    payload->>'_id' IS DISTINCT FROM convex_id
    OR jsonb_typeof(payload->'eventType') IS DISTINCT FROM 'string'
    OR payload->>'eventType' NOT IN ('landing_view','app_open','sign_in_seen')
    OR jsonb_typeof(payload->'path') IS DISTINCT FROM 'string'
    OR jsonb_typeof(payload->'createdAt') IS DISTINCT FROM 'number'
    OR (payload ? 'referrer' AND jsonb_typeof(payload->'referrer') NOT IN ('string','null'))
    OR (payload ? 'anonymousSessionId'
      AND jsonb_typeof(payload->'anonymousSessionId') NOT IN ('string','null'))
    OR (payload ? 'clerkUserId'
      AND jsonb_typeof(payload->'clerkUserId') NOT IN ('string','null'))
    OR (payload ? 'eventId' AND jsonb_typeof(payload->'eventId') NOT IN ('string','null'))
  ) INTO v_events,v_invalid_events
  FROM plp_migration.documents
  WHERE run_id=v_run_id AND collection_name='analyticsEvents';
  IF v_events<>15742 OR v_invalid_events<>0 THEN
    RAISE EXCEPTION 'Analytics event source inventory/variants changed (rows %, invalid %)',
      v_events,v_invalid_events;
  END IF;

  SELECT count(*) INTO v_duplicate_event_ids
  FROM (
    SELECT payload->>'eventId'
    FROM plp_migration.documents
    WHERE run_id=v_run_id AND collection_name='analyticsEvents'
      AND payload->>'eventId' IS NOT NULL
    GROUP BY payload->>'eventId'
    HAVING count(*)>1
  ) duplicates;
  IF v_duplicate_event_ids<>0 THEN
    RAISE EXCEPTION 'Analytics snapshot contains duplicate event IDs';
  END IF;

  SELECT count(*),count(*) FILTER (WHERE
    payload->>'_id' IS DISTINCT FROM convex_id
    OR payload->>'key' IS DISTINCT FROM 'global'
    OR jsonb_typeof(payload->'landingViews') IS DISTINCT FROM 'number'
    OR jsonb_typeof(payload->'appOpens') IS DISTINCT FROM 'number'
    OR jsonb_typeof(payload->'signIns') IS DISTINCT FROM 'number'
    OR jsonb_typeof(payload->'updatedAt') IS DISTINCT FROM 'number'
    OR (payload ? 'backfilledAt'
      AND jsonb_typeof(payload->'backfilledAt') NOT IN ('number','null'))
  ) INTO v_counters,v_invalid_counters
  FROM plp_migration.documents
  WHERE run_id=v_run_id AND collection_name='analyticsCounters';
  IF v_counters<>1 OR v_invalid_counters<>0 THEN
    RAISE EXCEPTION 'Analytics counter source inventory/variants changed (rows %, invalid %)',
      v_counters,v_invalid_counters;
  END IF;

  IF (SELECT count(*) FROM plp_domain.analytics_events)<>0
    OR (SELECT count(*) FROM plp_domain.analytics_counters)<>0 THEN
    RAISE EXCEPTION 'Existing analytics projections; refusing overwrite';
  END IF;
  IF EXISTS (
    SELECT 1 FROM plp_migration.id_map mapping
    WHERE mapping.run_id=v_run_id
      AND mapping.collection_name IN ('analyticsEvents','analyticsCounters')
      AND mapping.target_table<>CASE mapping.collection_name
        WHEN 'analyticsEvents' THEN 'plp_domain.analytics_events'
        ELSE 'plp_domain.analytics_counters' END
  ) THEN RAISE EXCEPTION 'Analytics source IDs are mapped to another target'; END IF;
  IF EXISTS (
    SELECT 1 FROM plp_migration.id_map mapping
    WHERE mapping.run_id=v_run_id
      AND mapping.collection_name IN ('analyticsEvents','analyticsCounters')
      AND mapping.target_table=CASE mapping.collection_name
        WHEN 'analyticsEvents' THEN 'plp_domain.analytics_events'
        ELSE 'plp_domain.analytics_counters' END
      AND mapping.target_id<>mapping.convex_id
  ) THEN RAISE EXCEPTION 'Analytics source ID map target does not preserve source IDs'; END IF;
END
$preflight$;

DO $backfill$
DECLARE v_run_id uuid;
BEGIN
  SELECT run_id INTO v_run_id
  FROM plp_migration.import_runs
  WHERE source_deployment='mellow-ermine-742'
    AND source_environment='production'
    AND status IN ('imported','reconciled')
  ORDER BY completed_at DESC NULLS LAST
  LIMIT 1;

  INSERT INTO plp_domain.analytics_events(
    convex_id,event_type,path,referrer,anonymous_session_id,clerk_user_id,event_id,
    created_at_ms,source_run_id,record_origin,source_payload
  )
  SELECT source.convex_id,source.payload->>'eventType',source.payload->>'path',
    source.payload->>'referrer',source.payload->>'anonymousSessionId',
    source.payload->>'clerkUserId',source.payload->>'eventId',
    (source.payload->>'createdAt')::double precision,source.run_id,'snapshot',source.payload
  FROM plp_migration.documents source
  WHERE source.run_id=v_run_id AND source.collection_name='analyticsEvents';

  INSERT INTO plp_domain.analytics_counters(
    convex_id,key,landing_views,app_opens,sign_ins,backfilled_at_ms,updated_at_ms,
    source_run_id,record_origin,source_payload
  )
  SELECT source.convex_id,source.payload->>'key',
    (source.payload->>'landingViews')::double precision,
    (source.payload->>'appOpens')::double precision,
    (source.payload->>'signIns')::double precision,
    nullif(source.payload->>'backfilledAt','')::double precision,
    (source.payload->>'updatedAt')::double precision,source.run_id,'snapshot',source.payload
  FROM plp_migration.documents source
  WHERE source.run_id=v_run_id AND source.collection_name='analyticsCounters';

  INSERT INTO plp_migration.id_map(run_id,collection_name,convex_id,target_table,target_id)
  SELECT source.run_id,source.collection_name,source.convex_id,
    CASE source.collection_name
      WHEN 'analyticsEvents' THEN 'plp_domain.analytics_events'
      ELSE 'plp_domain.analytics_counters' END,
    source.convex_id
  FROM plp_migration.documents source
  WHERE source.run_id=v_run_id
    AND source.collection_name IN ('analyticsEvents','analyticsCounters')
  ON CONFLICT(run_id,collection_name,convex_id) DO NOTHING;
END
$backfill$;

DO $verify_projection$
DECLARE v_run_id uuid; v_differences bigint;
BEGIN
  SELECT run_id INTO v_run_id
  FROM plp_migration.import_runs
  WHERE source_deployment='mellow-ermine-742'
    AND source_environment='production'
    AND status IN ('imported','reconciled')
  ORDER BY completed_at DESC NULLS LAST
  LIMIT 1;

  IF (SELECT count(*) FROM plp_domain.analytics_events)<>15742
    OR (SELECT count(*) FROM plp_domain.analytics_counters)<>1 THEN
    RAISE EXCEPTION 'Analytics projection row totals mismatch';
  END IF;
  SELECT count(*) INTO v_differences
  FROM plp_migration.documents source
  LEFT JOIN plp_domain.analytics_events target
    ON target.convex_id=source.convex_id AND target.source_run_id=source.run_id
  LEFT JOIN plp_migration.id_map mapping
    ON mapping.run_id=source.run_id AND mapping.collection_name=source.collection_name
      AND mapping.convex_id=source.convex_id
  WHERE source.run_id=v_run_id AND source.collection_name='analyticsEvents'
    AND (target.convex_id IS NULL OR target.source_payload IS DISTINCT FROM source.payload
      OR target.event_type IS DISTINCT FROM source.payload->>'eventType'
      OR target.path IS DISTINCT FROM source.payload->>'path'
      OR target.referrer IS DISTINCT FROM source.payload->>'referrer'
      OR target.anonymous_session_id IS DISTINCT FROM source.payload->>'anonymousSessionId'
      OR target.clerk_user_id IS DISTINCT FROM source.payload->>'clerkUserId'
      OR target.event_id IS DISTINCT FROM source.payload->>'eventId'
      OR target.created_at_ms IS DISTINCT FROM (source.payload->>'createdAt')::double precision
      OR mapping.target_table IS DISTINCT FROM 'plp_domain.analytics_events'
      OR mapping.target_id IS DISTINCT FROM source.convex_id);
  IF v_differences<>0 THEN RAISE EXCEPTION 'Analytics event projection has % mismatches',v_differences; END IF;

  SELECT count(*) INTO v_differences
  FROM plp_migration.documents source
  LEFT JOIN plp_domain.analytics_counters target
    ON target.convex_id=source.convex_id AND target.source_run_id=source.run_id
  LEFT JOIN plp_migration.id_map mapping
    ON mapping.run_id=source.run_id AND mapping.collection_name=source.collection_name
      AND mapping.convex_id=source.convex_id
  WHERE source.run_id=v_run_id AND source.collection_name='analyticsCounters'
    AND (target.convex_id IS NULL OR target.source_payload IS DISTINCT FROM source.payload
      OR target.key IS DISTINCT FROM source.payload->>'key'
      OR target.landing_views IS DISTINCT FROM (source.payload->>'landingViews')::double precision
      OR target.app_opens IS DISTINCT FROM (source.payload->>'appOpens')::double precision
      OR target.sign_ins IS DISTINCT FROM (source.payload->>'signIns')::double precision
      OR target.backfilled_at_ms IS DISTINCT FROM nullif(source.payload->>'backfilledAt','')::double precision
      OR target.updated_at_ms IS DISTINCT FROM (source.payload->>'updatedAt')::double precision
      OR mapping.target_table IS DISTINCT FROM 'plp_domain.analytics_counters'
      OR mapping.target_id IS DISTINCT FROM source.convex_id);
  IF v_differences<>0 THEN RAISE EXCEPTION 'Analytics counter projection has % mismatches',v_differences; END IF;
END
$verify_projection$;

CREATE OR REPLACE FUNCTION plp_runtime.record_analytics_event_internal_v1(
  p_event_type text,
  p_path text,
  p_referrer text,
  p_anonymous_session_id text,
  p_event_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  v_now double precision := pg_catalog.date_part('epoch',pg_catalog.clock_timestamp())*1000;
  v_user_id text;
  v_session_id text;
  v_path text;
  v_referrer text;
  v_event_id text;
  v_rate_key text;
  v_recent_count bigint;
  v_event_row_id text := 'analyticsEvents:supabase:'||pg_catalog.gen_random_uuid()::text;
  v_inserted_id text;
  v_landing_increment double precision := 0;
  v_open_increment double precision := 0;
  v_sign_in_increment double precision := 0;
BEGIN
  IF p_event_type IS NULL OR p_event_type NOT IN ('landing_view','app_open','sign_in_seen') THEN
    RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='analytics_event_type_invalid';
  END IF;
  v_user_id := nullif(pg_catalog.left(pg_catalog.btrim(pg_catalog.regexp_replace(
    coalesce(auth.jwt()->>'sub',''),'[[:space:]]+',' ','g')),96),'');
  IF p_event_type<>'landing_view' AND v_user_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='analytics_identity_required';
  END IF;
  v_path := pg_catalog.left(pg_catalog.btrim(pg_catalog.regexp_replace(
    coalesce(p_path,''),'[[:space:]]+',' ','g')),120);
  IF v_path='' THEN v_path := '/'; END IF;
  v_referrer := nullif(pg_catalog.left(pg_catalog.btrim(pg_catalog.regexp_replace(
    coalesce(p_referrer,''),'[[:space:]]+',' ','g')),160),'');
  v_session_id := nullif(pg_catalog.left(pg_catalog.btrim(pg_catalog.regexp_replace(
    coalesce(p_anonymous_session_id,''),'[[:space:]]+',' ','g')),80),'');
  v_event_id := nullif(pg_catalog.left(pg_catalog.btrim(pg_catalog.regexp_replace(
    coalesce(p_event_id,''),'[[:space:]]+',' ','g')),240),'');
  IF v_user_id IS NULL AND v_session_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='analytics_session_required';
  END IF;

  v_rate_key := coalesce(v_session_id,'user:'||v_user_id);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('plp-analytics:'||v_rate_key,0));
  IF v_event_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM plp_domain.analytics_events WHERE event_id=v_event_id
  ) THEN
    RETURN pg_catalog.jsonb_build_object('ok',true,'duplicate',true);
  END IF;
  SELECT count(*) INTO v_recent_count
  FROM plp_domain.analytics_events
  WHERE created_at_ms>=v_now-3600000
    AND ((v_session_id IS NOT NULL AND anonymous_session_id=v_session_id)
      OR (v_session_id IS NULL AND clerk_user_id=v_user_id));
  IF v_recent_count>=120 THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='analytics_rate_limited';
  END IF;

  INSERT INTO plp_domain.analytics_events(
    convex_id,event_type,path,referrer,anonymous_session_id,clerk_user_id,event_id,
    created_at_ms,record_origin,source_payload
  ) VALUES (
    v_event_row_id,p_event_type,v_path,v_referrer,v_session_id,v_user_id,v_event_id,
    v_now,'supabase_write',pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      '_id',v_event_row_id,'eventType',p_event_type,'path',v_path,'referrer',v_referrer,
      'anonymousSessionId',v_session_id,'clerkUserId',v_user_id,'eventId',v_event_id,'createdAt',v_now
    ))
  ) ON CONFLICT (event_id) WHERE event_id IS NOT NULL DO NOTHING
  RETURNING convex_id INTO v_inserted_id;
  IF v_inserted_id IS NULL THEN
    RETURN pg_catalog.jsonb_build_object('ok',true,'duplicate',true);
  END IF;

  v_landing_increment := CASE WHEN p_event_type='landing_view' THEN 1 ELSE 0 END;
  v_open_increment := CASE WHEN p_event_type='app_open' THEN 1 ELSE 0 END;
  v_sign_in_increment := CASE WHEN p_event_type='sign_in_seen' THEN 1 ELSE 0 END;
  INSERT INTO plp_domain.analytics_counters AS stored(
    convex_id,key,landing_views,app_opens,sign_ins,backfilled_at_ms,updated_at_ms,
    record_origin,source_payload
  ) VALUES (
    'analyticsCounters:supabase:global','global',v_landing_increment,v_open_increment,
    v_sign_in_increment,NULL,v_now,'supabase_write',
    pg_catalog.jsonb_build_object('_id','analyticsCounters:supabase:global','key','global',
      'landingViews',v_landing_increment,'appOpens',v_open_increment,'signIns',v_sign_in_increment,
      'updatedAt',v_now)
  ) ON CONFLICT (key) DO UPDATE SET
    landing_views=stored.landing_views+excluded.landing_views,
    app_opens=stored.app_opens+excluded.app_opens,
    sign_ins=stored.sign_ins+excluded.sign_ins,
    updated_at_ms=excluded.updated_at_ms,
    source_payload=stored.source_payload||pg_catalog.jsonb_build_object(
      'landingViews',stored.landing_views+excluded.landing_views,
      'appOpens',stored.app_opens+excluded.app_opens,
      'signIns',stored.sign_ins+excluded.sign_ins,
      'updatedAt',excluded.updated_at_ms
    ),
    record_origin='supabase_write';

  RETURN pg_catalog.jsonb_build_object('ok',true,'duplicate',false);
END
$function$;
REVOKE ALL ON FUNCTION plp_runtime.record_analytics_event_internal_v1(text,text,text,text,text)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.plp_record_analytics_event_v1(
  p_event_type text,
  p_path text,
  p_referrer text DEFAULT NULL,
  p_anonymous_session_id text DEFAULT NULL,
  p_event_id text DEFAULT NULL
) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $function$
  SELECT plp_runtime.record_analytics_event_internal_v1(
    p_event_type,p_path,p_referrer,p_anonymous_session_id,p_event_id
  )
$function$;
REVOKE ALL ON FUNCTION public.plp_record_analytics_event_v1(text,text,text,text,text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.plp_record_analytics_event_v1(text,text,text,text,text)
  TO anon,authenticated;

DO $verify$
BEGIN
  IF NOT has_function_privilege('anon','public.plp_record_analytics_event_v1(text,text,text,text,text)','EXECUTE')
    OR has_table_privilege('anon','plp_domain.analytics_events','SELECT')
    OR has_table_privilege('authenticated','plp_domain.analytics_events','INSERT')
    OR has_table_privilege('anon','plp_domain.analytics_counters','UPDATE')
    OR has_function_privilege('anon','plp_runtime.record_analytics_event_internal_v1(text,text,text,text,text)','EXECUTE')
    OR has_function_privilege('authenticated','plp_runtime.record_analytics_event_internal_v1(text,text,text,text,text)','EXECUTE')
    OR NOT (SELECT prosecdef FROM pg_catalog.pg_proc
      WHERE oid='public.plp_record_analytics_event_v1(text,text,text,text,text)'::regprocedure)
    OR NOT (SELECT prosecdef FROM pg_catalog.pg_proc
      WHERE oid='plp_runtime.record_analytics_event_internal_v1(text,text,text,text,text)'::regprocedure)
    OR NOT (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_catalog.pg_proc
      WHERE oid='plp_runtime.record_analytics_event_internal_v1(text,text,text,text,text)'::regprocedure)
    OR NOT (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_catalog.pg_proc
      WHERE oid='public.plp_record_analytics_event_v1(text,text,text,text,text)'::regprocedure)
    OR (SELECT public_rpc.proowner<>internal_rpc.proowner
      FROM pg_catalog.pg_proc public_rpc,pg_catalog.pg_proc internal_rpc
      WHERE public_rpc.oid='public.plp_record_analytics_event_v1(text,text,text,text,text)'::regprocedure
        AND internal_rpc.oid='plp_runtime.record_analytics_event_internal_v1(text,text,text,text,text)'::regprocedure)
    OR NOT EXISTS (SELECT 1 FROM plp_domain.analytics_counters WHERE key='global') THEN
    RAISE EXCEPTION 'Analytics event RPC boundary or projection is incomplete';
  END IF;
END
$verify$;

COMMIT;
