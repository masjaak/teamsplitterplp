BEGIN;

DO $contract$
DECLARE
  v_run_id uuid;
  v_source_count bigint;
  v_target_count bigint;
  v_mismatch_count bigint;
  v_map_count bigint;
  v_stats jsonb;
  v_expected_signed bigint;
  v_expected_cities double precision;
  v_expected_active_rooms bigint;
  v_expected_room_label text;
  v_expected_seasons bigint;
  v_active_snapshot_id text;
  v_city_count double precision;
  v_before_room_label text;
  v_room_id text;
  v_room_code text;
  v_user_id text;
  v_signed_id text;
  v_now double precision := pg_catalog.date_part('epoch',pg_catalog.clock_timestamp())*1000;
  v_before_signed bigint;
  v_before_cities double precision;
  v_before_active_rooms bigint;
  v_before_seasons bigint;
BEGIN
  SELECT run_id INTO v_run_id
  FROM plp_migration.import_runs
  WHERE source_deployment='mellow-ermine-742'
    AND source_environment='production'
    AND status IN ('imported','reconciled')
  ORDER BY completed_at DESC NULLS LAST
  LIMIT 1;
  IF v_run_id IS NULL THEN RAISE EXCEPTION 'No verified distribution snapshot import'; END IF;

  IF pg_catalog.to_regclass('plp_domain.distribution_snapshots') IS NULL
     OR pg_catalog.to_regclass('public.plp_public_landing_stats_stream_v1') IS NULL
     OR pg_catalog.to_regprocedure('public.plp_public_landing_stats_v1()') IS NULL THEN
    RAISE EXCEPTION 'Landing stats projection or RPC is missing';
  END IF;

  SELECT count(*) INTO v_source_count
  FROM plp_migration.documents
  WHERE run_id=v_run_id AND collection_name='distributionSnapshots';
  SELECT count(*) INTO v_target_count
  FROM plp_domain.distribution_snapshots
  WHERE source_run_id=v_run_id;
  IF v_source_count<>18 OR v_target_count<>v_source_count THEN
    RAISE EXCEPTION 'Distribution snapshot row count mismatch: source %, target %',v_source_count,v_target_count;
  END IF;

  WITH source_rows AS (
    SELECT convex_id,payload FROM plp_migration.documents
    WHERE run_id=v_run_id AND collection_name='distributionSnapshots'
  ), target_rows AS (
    SELECT convex_id,status,uploaded_at_ms,generated_at_ms,published_at_ms,
      total_cities,source_run_id,source_payload
    FROM plp_domain.distribution_snapshots WHERE source_run_id=v_run_id
  )
  SELECT count(*) INTO v_mismatch_count
  FROM source_rows source
  FULL JOIN target_rows target USING (convex_id)
  WHERE source.convex_id IS NULL OR target.convex_id IS NULL
    OR target.source_run_id IS DISTINCT FROM v_run_id
    OR target.source_payload IS DISTINCT FROM source.payload
    OR target.status IS DISTINCT FROM source.payload->>'status'
    OR target.uploaded_at_ms IS DISTINCT FROM (source.payload->>'uploadedAt')::double precision
    OR target.generated_at_ms IS DISTINCT FROM nullif(source.payload->>'generatedAt','')::double precision
    OR target.published_at_ms IS DISTINCT FROM nullif(source.payload->>'publishedAt','')::double precision
    OR target.total_cities IS DISTINCT FROM (source.payload->>'totalCities')::double precision;
  IF v_mismatch_count<>0 THEN RAISE EXCEPTION 'Distribution snapshot semantic differences: %',v_mismatch_count; END IF;

  SELECT count(*) INTO v_map_count
  FROM plp_migration.documents source
  JOIN plp_migration.id_map mapping USING (run_id,collection_name,convex_id)
  WHERE source.run_id=v_run_id AND source.collection_name='distributionSnapshots'
    AND mapping.target_table='plp_domain.distribution_snapshots'
    AND mapping.target_id=source.convex_id;
  IF v_map_count<>v_source_count THEN RAISE EXCEPTION 'Distribution snapshot source ID mappings are incomplete'; END IF;

  IF NOT (SELECT relrowsecurity AND relforcerowsecurity
    FROM pg_catalog.pg_class WHERE oid='plp_domain.distribution_snapshots'::regclass)
    OR has_table_privilege('anon','plp_domain.distribution_snapshots','SELECT')
    OR has_table_privilege('authenticated','plp_domain.distribution_snapshots','SELECT')
    OR has_table_privilege('service_role','plp_domain.distribution_snapshots','SELECT') THEN
    RAISE EXCEPTION 'Distribution snapshot projection is not private';
  END IF;
  IF pg_catalog.to_regclass('plp_domain.distribution_snapshots_source_run_id_idx') IS NULL THEN
    RAISE EXCEPTION 'Distribution snapshot source-run foreign key is not indexed';
  END IF;
  IF NOT (SELECT relrowsecurity AND relforcerowsecurity
    FROM pg_catalog.pg_class WHERE oid='public.plp_public_landing_stats_stream_v1'::regclass)
    OR NOT has_table_privilege('anon','public.plp_public_landing_stats_stream_v1','SELECT')
    OR NOT has_table_privilege('authenticated','public.plp_public_landing_stats_stream_v1','SELECT')
    OR has_table_privilege('anon','public.plp_public_landing_stats_stream_v1','INSERT')
    OR has_table_privilege('authenticated','public.plp_public_landing_stats_stream_v1','UPDATE') THEN
    RAISE EXCEPTION 'Public landing summary access boundary changed';
  END IF;
  IF NOT has_function_privilege('anon','public.plp_public_landing_stats_v1()','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.plp_public_landing_stats_v1()','EXECUTE')
    OR (SELECT prosecdef FROM pg_catalog.pg_proc
      WHERE oid='public.plp_public_landing_stats_v1()'::regprocedure) THEN
    RAISE EXCEPTION 'Landing stats RPC must be public-safe and SECURITY INVOKER';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public'
      AND tablename='plp_public_landing_stats_stream_v1') THEN
    RAISE EXCEPTION 'Landing stats stream is missing from Realtime';
  END IF;

  SELECT least(count(*),2000) INTO v_expected_signed
  FROM (SELECT convex_id FROM plp_domain.signed_users
    ORDER BY created_at_ms,convex_id LIMIT 2000) limited;
  SELECT coalesce((SELECT total_cities FROM plp_domain.distribution_snapshots
    WHERE status='active'
    ORDER BY coalesce(published_at_ms,generated_at_ms,uploaded_at_ms) DESC,convex_id DESC
    LIMIT 1),0) INTO v_expected_cities;
  WITH recent_rooms AS (
    SELECT status,title,created_at_ms,convex_id FROM plp_domain.rooms
    ORDER BY created_at_ms DESC,convex_id DESC LIMIT 100
  )
  SELECT count(*) FILTER (WHERE status IN ('Open','Closed')),
    (SELECT title FROM recent_rooms WHERE status IN ('Open','Closed')
      ORDER BY created_at_ms DESC,convex_id DESC LIMIT 1),
    count(*)
  INTO v_expected_active_rooms,v_expected_room_label,v_expected_seasons
  FROM recent_rooms;

  v_stats := public.plp_public_landing_stats_v1();
  IF v_stats IS NULL OR (SELECT count(*) FROM jsonb_object_keys(v_stats))<>6
    OR EXISTS (SELECT 1 FROM jsonb_object_keys(v_stats) key
      WHERE key NOT IN ('signedInMembersCount','uniqueCitiesCount','activeRoomCount',
        'activeRoomLabel','seasonCount','updatedAt'))
    OR jsonb_typeof(v_stats->'signedInMembersCount')<>'number'
    OR jsonb_typeof(v_stats->'uniqueCitiesCount')<>'number'
    OR jsonb_typeof(v_stats->'activeRoomCount')<>'number'
    OR jsonb_typeof(v_stats->'seasonCount')<>'number'
    OR jsonb_typeof(v_stats->'updatedAt')<>'number'
    OR (v_stats->>'signedInMembersCount')::bigint<>v_expected_signed
    OR (v_stats->>'uniqueCitiesCount')::double precision<>v_expected_cities
    OR (v_stats->>'activeRoomCount')::bigint<>v_expected_active_rooms
    OR v_stats->>'activeRoomLabel' IS DISTINCT FROM v_expected_room_label
    OR (v_stats->>'seasonCount')::bigint<>v_expected_seasons THEN
    RAISE EXCEPTION 'Landing stats result does not match its private source projections';
  END IF;

  SELECT convex_id,total_cities INTO v_active_snapshot_id,v_city_count
  FROM plp_domain.distribution_snapshots WHERE status='active'
  ORDER BY coalesce(published_at_ms,generated_at_ms,uploaded_at_ms) DESC,convex_id DESC LIMIT 1;
  IF v_active_snapshot_id IS NOT NULL THEN
    UPDATE plp_domain.distribution_snapshots
    SET total_cities=v_city_count+1 WHERE convex_id=v_active_snapshot_id;
    IF (public.plp_public_landing_stats_v1()->>'uniqueCitiesCount')::double precision<>v_city_count+1 THEN
      RAISE EXCEPTION 'Active snapshot changes do not refresh the public aggregate';
    END IF;
    UPDATE plp_domain.distribution_snapshots
    SET total_cities=v_city_count WHERE convex_id=v_active_snapshot_id;
  END IF;

  v_before_signed := (public.plp_public_landing_stats_v1()->>'signedInMembersCount')::bigint;
  v_before_cities := (public.plp_public_landing_stats_v1()->>'uniqueCitiesCount')::double precision;
  v_before_active_rooms := (public.plp_public_landing_stats_v1()->>'activeRoomCount')::bigint;
  v_before_seasons := (public.plp_public_landing_stats_v1()->>'seasonCount')::bigint;
  v_before_room_label := public.plp_public_landing_stats_v1()->>'activeRoomLabel';

  v_room_id := 'rooms:landing-stats-contract:'||pg_catalog.gen_random_uuid()::text;
  v_room_code := 'LS-'||pg_catalog.upper(pg_catalog.left(pg_catalog.replace(pg_catalog.gen_random_uuid()::text,'-',''),10));
  INSERT INTO plp_domain.rooms(
    convex_id,room_code,title,status,match_time,registration_deadline,max_players,
    closed_message,created_at_ms,updated_at_ms
  ) VALUES (
    v_room_id,v_room_code,'Landing stats contract room','Open','', '',5,'',v_now+1,v_now+1
  );
  v_stats := public.plp_public_landing_stats_v1();
  WITH recent_rooms AS (
    SELECT status,title,created_at_ms,convex_id FROM plp_domain.rooms
    ORDER BY created_at_ms DESC,convex_id DESC LIMIT 100
  )
  SELECT count(*) FILTER (WHERE status IN ('Open','Closed')),
    (SELECT title FROM recent_rooms WHERE status IN ('Open','Closed')
      ORDER BY created_at_ms DESC,convex_id DESC LIMIT 1)
  INTO v_expected_active_rooms,v_expected_room_label FROM recent_rooms;
  IF (v_stats->>'activeRoomCount')::bigint<>v_expected_active_rooms
    OR (v_stats->>'seasonCount')::bigint<>least(v_before_seasons+1,100)
    OR v_stats->>'activeRoomLabel' IS DISTINCT FROM v_expected_room_label
    OR v_stats->>'activeRoomLabel' IS DISTINCT FROM 'Landing stats contract room' THEN
    RAISE EXCEPTION 'Room insert does not refresh the public aggregate';
  END IF;
  UPDATE plp_domain.rooms SET status='Archived' WHERE convex_id=v_room_id;
  v_stats := public.plp_public_landing_stats_v1();
  WITH recent_rooms AS (
    SELECT status,title,created_at_ms,convex_id FROM plp_domain.rooms
    ORDER BY created_at_ms DESC,convex_id DESC LIMIT 100
  )
  SELECT count(*) FILTER (WHERE status IN ('Open','Closed')),
    (SELECT title FROM recent_rooms WHERE status IN ('Open','Closed')
      ORDER BY created_at_ms DESC,convex_id DESC LIMIT 1)
  INTO v_expected_active_rooms,v_expected_room_label FROM recent_rooms;
  IF (v_stats->>'activeRoomCount')::bigint<>v_expected_active_rooms
    OR v_stats->>'activeRoomLabel' IS DISTINCT FROM v_expected_room_label THEN
    RAISE EXCEPTION 'Room status changes do not refresh the public aggregate';
  END IF;
  DELETE FROM plp_domain.rooms WHERE convex_id=v_room_id;

  v_signed_id := 'signedUsers:landing-stats-contract:'||pg_catalog.gen_random_uuid()::text;
  v_user_id := 'user_landing_stats_contract_'||pg_catalog.replace(pg_catalog.gen_random_uuid()::text,'-','');
  INSERT INTO plp_domain.signed_users(
    convex_id,clerk_user_id,profile_reference_state,created_at_ms,updated_at_ms,
    last_seen_at_ms,app_last_opened_at_ms,record_origin,source_payload
  ) VALUES (
    v_signed_id,v_user_id,'absent',v_now,v_now,v_now,v_now,'supabase_write',
    pg_catalog.jsonb_build_object('_id',v_signed_id,'clerkUserId',v_user_id)
  );
  IF (public.plp_public_landing_stats_v1()->>'signedInMembersCount')::bigint<>least(v_before_signed+1,2000) THEN
    RAISE EXCEPTION 'Signed-user insert does not refresh the public aggregate';
  END IF;
  DELETE FROM plp_domain.signed_users WHERE convex_id=v_signed_id;

  v_stats := public.plp_public_landing_stats_v1();
  IF (v_stats->>'signedInMembersCount')::bigint<>v_before_signed
    OR (v_stats->>'uniqueCitiesCount')::double precision<>v_before_cities
    OR (v_stats->>'activeRoomCount')::bigint<>v_before_active_rooms
    OR (v_stats->>'seasonCount')::bigint<>v_before_seasons
    OR v_stats->>'activeRoomLabel' IS DISTINCT FROM v_before_room_label THEN
    RAISE EXCEPTION 'Rollback contract left landing aggregates out of sync';
  END IF;
END
$contract$;

ROLLBACK;
