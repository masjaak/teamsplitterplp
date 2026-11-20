BEGIN;

CREATE TABLE IF NOT EXISTS plp_domain.distribution_snapshots (
  convex_id text PRIMARY KEY,
  status text NOT NULL,
  uploaded_at_ms double precision NOT NULL,
  generated_at_ms double precision,
  published_at_ms double precision,
  total_cities double precision NOT NULL,
  source_run_id uuid NOT NULL REFERENCES plp_migration.import_runs(run_id) ON DELETE RESTRICT,
  record_origin text NOT NULL DEFAULT 'snapshot' CHECK (record_origin IN ('snapshot','supabase_write')),
  loaded_at timestamptz NOT NULL DEFAULT now(),
  source_payload jsonb NOT NULL CHECK (jsonb_typeof(source_payload)='object'),
  CONSTRAINT distribution_snapshot_id_matches_source
    CHECK (NOT (source_payload ? '_id') OR source_payload->>'_id'=convex_id)
);
CREATE INDEX IF NOT EXISTS distribution_snapshots_active_order_idx
  ON plp_domain.distribution_snapshots(
    status,(coalesce(published_at_ms,generated_at_ms,uploaded_at_ms)) DESC,convex_id DESC
  );
ALTER TABLE plp_domain.distribution_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.distribution_snapshots FORCE ROW LEVEL SECURITY;
REVOKE ALL ON plp_domain.distribution_snapshots FROM PUBLIC,anon,authenticated,service_role;

DO $preflight$
DECLARE
  v_run_id uuid;
  v_rows bigint;
  v_invalid bigint;
  v_existing bigint;
BEGIN
  SELECT run_id INTO v_run_id FROM plp_migration.import_runs
  WHERE source_deployment='mellow-ermine-742'
    AND source_environment='production'
    AND status IN ('imported','reconciled')
  ORDER BY completed_at DESC NULLS LAST LIMIT 1;
  IF v_run_id IS NULL THEN RAISE EXCEPTION 'Verified PLP distribution snapshot import missing'; END IF;

  SELECT count(*),count(*) FILTER (WHERE
    nullif(payload->>'_id','') IS DISTINCT FROM convex_id
    OR nullif(payload->>'status','') IS NULL
    OR payload->>'uploadedAt' IS NULL OR payload->>'uploadedAt' !~ '^[0-9]+(\.[0-9]+)?$'
    OR payload->>'totalCities' IS NULL OR payload->>'totalCities' !~ '^[0-9]+(\.[0-9]+)?$'
    OR (payload->>'generatedAt' IS NOT NULL AND payload->>'generatedAt' !~ '^[0-9]+(\.[0-9]+)?$')
    OR (payload->>'publishedAt' IS NOT NULL AND payload->>'publishedAt' !~ '^[0-9]+(\.[0-9]+)?$'))
  INTO v_rows,v_invalid
  FROM plp_migration.documents
  WHERE run_id=v_run_id AND collection_name='distributionSnapshots';
  IF v_rows<>18 OR v_invalid<>0 THEN
    RAISE EXCEPTION 'Distribution snapshot inventory or variants changed: rows %, invalid %',v_rows,v_invalid;
  END IF;

  SELECT count(*) INTO v_existing FROM plp_domain.distribution_snapshots;
  IF v_existing<>0 AND EXISTS (
    SELECT 1 FROM plp_domain.distribution_snapshots target
    LEFT JOIN plp_migration.documents source
      ON source.run_id=v_run_id AND source.collection_name='distributionSnapshots'
      AND source.convex_id=target.convex_id
    WHERE source.convex_id IS NULL OR target.source_run_id IS DISTINCT FROM v_run_id
      OR target.source_payload IS DISTINCT FROM source.payload
  ) THEN RAISE EXCEPTION 'Existing distribution snapshot projection differs; refusing overwrite'; END IF;
  IF EXISTS (
    SELECT 1 FROM plp_migration.id_map mapping
    JOIN plp_migration.documents source USING (run_id,collection_name,convex_id)
    WHERE source.run_id=v_run_id AND source.collection_name='distributionSnapshots'
      AND (mapping.target_table<>'plp_domain.distribution_snapshots'
        OR mapping.target_id<>source.convex_id)
  ) THEN RAISE EXCEPTION 'Distribution snapshot source IDs already map elsewhere'; END IF;
END
$preflight$;

DO $backfill$
DECLARE v_run_id uuid;
BEGIN
  SELECT run_id INTO v_run_id FROM plp_migration.import_runs
  WHERE source_deployment='mellow-ermine-742'
    AND source_environment='production'
    AND status IN ('imported','reconciled')
  ORDER BY completed_at DESC NULLS LAST LIMIT 1;

  INSERT INTO plp_domain.distribution_snapshots(
    convex_id,status,uploaded_at_ms,generated_at_ms,published_at_ms,total_cities,
    source_run_id,record_origin,source_payload
  )
  SELECT source.convex_id,source.payload->>'status',
    (source.payload->>'uploadedAt')::double precision,
    nullif(source.payload->>'generatedAt','')::double precision,
    nullif(source.payload->>'publishedAt','')::double precision,
    (source.payload->>'totalCities')::double precision,
    source.run_id,'snapshot',source.payload
  FROM plp_migration.documents source
  WHERE source.run_id=v_run_id AND source.collection_name='distributionSnapshots'
  ON CONFLICT(convex_id) DO NOTHING;

  INSERT INTO plp_migration.id_map(run_id,collection_name,convex_id,target_table,target_id)
  SELECT source.run_id,source.collection_name,source.convex_id,
    'plp_domain.distribution_snapshots',source.convex_id
  FROM plp_migration.documents source
  WHERE source.run_id=v_run_id AND source.collection_name='distributionSnapshots'
  ON CONFLICT(run_id,collection_name,convex_id) DO NOTHING;
END
$backfill$;

DO $verify_projection$
DECLARE v_run_id uuid; v_differences bigint;
BEGIN
  SELECT run_id INTO v_run_id FROM plp_migration.import_runs
  WHERE source_deployment='mellow-ermine-742'
    AND source_environment='production'
    AND status IN ('imported','reconciled')
  ORDER BY completed_at DESC NULLS LAST LIMIT 1;

  SELECT count(*) INTO v_differences
  FROM plp_migration.documents source
  LEFT JOIN plp_domain.distribution_snapshots target
    ON target.convex_id=source.convex_id AND target.source_run_id=source.run_id
  LEFT JOIN plp_migration.id_map mapping
    ON mapping.run_id=source.run_id AND mapping.collection_name=source.collection_name
      AND mapping.convex_id=source.convex_id
  WHERE source.run_id=v_run_id AND source.collection_name='distributionSnapshots'
    AND (target.convex_id IS NULL OR target.source_payload IS DISTINCT FROM source.payload
      OR target.status IS DISTINCT FROM source.payload->>'status'
      OR target.uploaded_at_ms IS DISTINCT FROM (source.payload->>'uploadedAt')::double precision
      OR target.generated_at_ms IS DISTINCT FROM nullif(source.payload->>'generatedAt','')::double precision
      OR target.published_at_ms IS DISTINCT FROM nullif(source.payload->>'publishedAt','')::double precision
      OR target.total_cities IS DISTINCT FROM (source.payload->>'totalCities')::double precision
      OR mapping.target_table IS DISTINCT FROM 'plp_domain.distribution_snapshots'
      OR mapping.target_id IS DISTINCT FROM source.convex_id);
  IF v_differences<>0 THEN RAISE EXCEPTION 'Distribution snapshot projection has % mismatches',v_differences; END IF;
END
$verify_projection$;

CREATE TABLE IF NOT EXISTS public.plp_public_landing_stats_stream_v1 (
  id text PRIMARY KEY CHECK (id='current'),
  signed_in_members_count integer NOT NULL CHECK (signed_in_members_count>=0),
  unique_cities_count double precision NOT NULL CHECK (unique_cities_count>=0),
  active_room_count integer NOT NULL CHECK (active_room_count>=0),
  active_room_label text,
  season_count integer NOT NULL CHECK (season_count>=0),
  updated_at_ms double precision NOT NULL CHECK (updated_at_ms>=0)
);
ALTER TABLE public.plp_public_landing_stats_stream_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plp_public_landing_stats_stream_v1 FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.plp_public_landing_stats_stream_v1 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.plp_public_landing_stats_stream_v1 TO anon,authenticated;
DROP POLICY IF EXISTS plp_public_landing_stats_stream_v1_select
  ON public.plp_public_landing_stats_stream_v1;
CREATE POLICY plp_public_landing_stats_stream_v1_select
  ON public.plp_public_landing_stats_stream_v1 FOR SELECT TO anon,authenticated USING (true);
ALTER TABLE public.plp_public_landing_stats_stream_v1 REPLICA IDENTITY FULL;

CREATE OR REPLACE FUNCTION plp_runtime.refresh_public_landing_stats_v1()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  v_signed_in_members_count integer;
  v_unique_cities_count double precision;
  v_active_room_count integer;
  v_active_room_label text;
  v_season_count integer;
  v_now double precision := pg_catalog.date_part('epoch',pg_catalog.clock_timestamp())*1000;
BEGIN
  SELECT count(*)::integer INTO v_signed_in_members_count
  FROM (
    SELECT convex_id FROM plp_domain.signed_users
    ORDER BY created_at_ms,convex_id LIMIT 2000
  ) signed_users;

  SELECT coalesce((
    SELECT total_cities FROM plp_domain.distribution_snapshots
    WHERE status='active'
    ORDER BY coalesce(published_at_ms,generated_at_ms,uploaded_at_ms) DESC,convex_id DESC
    LIMIT 1
  ),0) INTO v_unique_cities_count;

  WITH recent_rooms AS (
    SELECT convex_id,title,status,created_at_ms FROM plp_domain.rooms
    ORDER BY created_at_ms DESC,convex_id DESC LIMIT 100
  )
  SELECT count(*) FILTER (WHERE status IN ('Open','Closed'))::integer,
    (SELECT title FROM recent_rooms WHERE status IN ('Open','Closed')
      ORDER BY created_at_ms DESC,convex_id DESC LIMIT 1),
    count(*)::integer
  INTO v_active_room_count,v_active_room_label,v_season_count
  FROM recent_rooms;

  INSERT INTO public.plp_public_landing_stats_stream_v1 AS stored(
    id,signed_in_members_count,unique_cities_count,active_room_count,
    active_room_label,season_count,updated_at_ms
  ) VALUES (
    'current',v_signed_in_members_count,v_unique_cities_count,v_active_room_count,
    v_active_room_label,v_season_count,v_now
  )
  ON CONFLICT(id) DO UPDATE SET
    signed_in_members_count=EXCLUDED.signed_in_members_count,
    unique_cities_count=EXCLUDED.unique_cities_count,
    active_room_count=EXCLUDED.active_room_count,
    active_room_label=EXCLUDED.active_room_label,
    season_count=EXCLUDED.season_count,
    updated_at_ms=EXCLUDED.updated_at_ms
  WHERE stored.signed_in_members_count IS DISTINCT FROM EXCLUDED.signed_in_members_count
    OR stored.unique_cities_count IS DISTINCT FROM EXCLUDED.unique_cities_count
    OR stored.active_room_count IS DISTINCT FROM EXCLUDED.active_room_count
    OR stored.active_room_label IS DISTINCT FROM EXCLUDED.active_room_label
    OR stored.season_count IS DISTINCT FROM EXCLUDED.season_count;
END
$function$;

CREATE OR REPLACE FUNCTION plp_runtime.on_public_landing_stats_source_change_v1()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
BEGIN
  PERFORM plp_runtime.refresh_public_landing_stats_v1();
  RETURN NULL;
END
$function$;
REVOKE ALL ON FUNCTION plp_runtime.refresh_public_landing_stats_v1()
  FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION plp_runtime.on_public_landing_stats_source_change_v1()
  FROM PUBLIC,anon,authenticated,service_role;

DROP TRIGGER IF EXISTS plp_public_landing_stats_signed_users_sync ON plp_domain.signed_users;
CREATE TRIGGER plp_public_landing_stats_signed_users_sync
  AFTER INSERT OR DELETE ON plp_domain.signed_users
  FOR EACH ROW EXECUTE FUNCTION plp_runtime.on_public_landing_stats_source_change_v1();
DROP TRIGGER IF EXISTS plp_public_landing_stats_rooms_sync ON plp_domain.rooms;
CREATE TRIGGER plp_public_landing_stats_rooms_sync
  AFTER INSERT OR DELETE OR UPDATE OF status,title,created_at_ms ON plp_domain.rooms
  FOR EACH ROW EXECUTE FUNCTION plp_runtime.on_public_landing_stats_source_change_v1();
DROP TRIGGER IF EXISTS plp_public_landing_stats_snapshots_sync
  ON plp_domain.distribution_snapshots;
CREATE TRIGGER plp_public_landing_stats_snapshots_sync
  AFTER INSERT OR DELETE OR UPDATE OF status,total_cities,uploaded_at_ms,generated_at_ms,published_at_ms
  ON plp_domain.distribution_snapshots
  FOR EACH ROW EXECUTE FUNCTION plp_runtime.on_public_landing_stats_source_change_v1();

SELECT plp_runtime.refresh_public_landing_stats_v1();

DO $publication$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public'
      AND tablename='plp_public_landing_stats_stream_v1'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.plp_public_landing_stats_stream_v1';
  END IF;
END
$publication$;

CREATE OR REPLACE FUNCTION public.plp_public_landing_stats_v1()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $function$
  SELECT pg_catalog.jsonb_build_object(
    'signedInMembersCount',stats.signed_in_members_count,
    'uniqueCitiesCount',stats.unique_cities_count,
    'activeRoomCount',stats.active_room_count,
    'activeRoomLabel',stats.active_room_label,
    'seasonCount',stats.season_count,
    'updatedAt',stats.updated_at_ms
  )
  FROM public.plp_public_landing_stats_stream_v1 stats
  WHERE stats.id='current'
$function$;
COMMENT ON FUNCTION public.plp_public_landing_stats_v1() IS
  'Returns only public landing aggregates; source identities and snapshot payloads remain private.';
REVOKE ALL ON FUNCTION public.plp_public_landing_stats_v1()
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.plp_public_landing_stats_v1()
  TO anon,authenticated;

DO $verify$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.plp_public_landing_stats_stream_v1 WHERE id='current')
    OR NOT has_table_privilege('anon','public.plp_public_landing_stats_stream_v1','SELECT')
    OR has_table_privilege('anon','public.plp_public_landing_stats_stream_v1','INSERT')
    OR NOT has_function_privilege('anon','public.plp_public_landing_stats_v1()','EXECUTE')
    OR (SELECT prosecdef FROM pg_catalog.pg_proc
      WHERE oid='public.plp_public_landing_stats_v1()'::regprocedure) THEN
    RAISE EXCEPTION 'Public landing stats boundary is not safe';
  END IF;
END
$verify$;

COMMIT;
