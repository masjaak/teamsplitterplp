BEGIN;

ALTER TABLE plp_app.member_profile_runtime_controls
  ADD COLUMN IF NOT EXISTS signed_user_seen_enabled boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS plp_domain.signed_users (
  convex_id text PRIMARY KEY,
  clerk_user_id text NOT NULL,
  display_name text,
  username text,
  email text,
  image_url text,
  profile_id text,
  profile_reference_state text NOT NULL CHECK (profile_reference_state IN ('absent','resolved','unresolved')),
  profile_status text,
  review_consent boolean,
  review_status text,
  created_at_ms double precision NOT NULL CHECK (created_at_ms>=0),
  updated_at_ms double precision NOT NULL CHECK (updated_at_ms>=0),
  last_seen_at_ms double precision NOT NULL CHECK (last_seen_at_ms>=0),
  app_last_opened_at_ms double precision NOT NULL CHECK (app_last_opened_at_ms>=0),
  source_run_id uuid REFERENCES plp_migration.import_runs(run_id) ON DELETE RESTRICT,
  record_origin text NOT NULL DEFAULT 'snapshot' CHECK (record_origin IN ('snapshot','supabase_write')),
  loaded_at timestamptz NOT NULL DEFAULT now(),
  source_payload jsonb NOT NULL CHECK (jsonb_typeof(source_payload)='object'),
  CONSTRAINT signed_user_id_matches_source
    CHECK (NOT (source_payload ? '_id') OR source_payload->>'_id'=convex_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS signed_users_clerk_user_id_idx
  ON plp_domain.signed_users(clerk_user_id);
CREATE INDEX IF NOT EXISTS signed_users_created_at_idx
  ON plp_domain.signed_users(created_at_ms DESC,convex_id);
CREATE INDEX IF NOT EXISTS signed_users_last_seen_idx
  ON plp_domain.signed_users(last_seen_at_ms DESC,convex_id);
CREATE INDEX IF NOT EXISTS signed_users_profile_id_idx
  ON plp_domain.signed_users(profile_id);
ALTER TABLE plp_domain.signed_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.signed_users FORCE ROW LEVEL SECURITY;
REVOKE ALL ON plp_domain.signed_users FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION plp_app.clean_signed_user_seen_text_v1(p_value text,p_max_length integer)
RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $function$
  SELECT nullif(pg_catalog.left(
    pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(p_value,''),'[[:space:]]+',' ','g')),
    p_max_length
  ),'')
$function$;
REVOKE ALL ON FUNCTION plp_app.clean_signed_user_seen_text_v1(text,integer)
  FROM PUBLIC,anon,authenticated,service_role;

DO $preflight$
DECLARE
  v_run_id uuid;
  v_rows bigint;
  v_subjects bigint;
  v_invalid bigint;
  v_missing_profiles bigint;
  v_existing_mappings bigint;
BEGIN
  SELECT run_id INTO v_run_id FROM plp_migration.import_runs
  WHERE status IN ('imported','reconciled') ORDER BY completed_at DESC NULLS LAST LIMIT 1;
  IF v_run_id IS NULL THEN RAISE EXCEPTION 'No signed-user snapshot run'; END IF;
  SELECT count(*),count(DISTINCT payload->>'clerkUserId'),
    count(*) FILTER (WHERE nullif(payload->>'clerkUserId','') IS NULL
      OR payload->>'createdAt' IS NULL OR payload->>'createdAt' !~ '^[0-9]+(\.[0-9]+)?$'
      OR payload->>'updatedAt' IS NULL OR payload->>'updatedAt' !~ '^[0-9]+(\.[0-9]+)?$'
      OR payload->>'lastSeenAt' IS NULL OR payload->>'lastSeenAt' !~ '^[0-9]+(\.[0-9]+)?$'
      OR payload->>'appLastOpenedAt' IS NULL OR payload->>'appLastOpenedAt' !~ '^[0-9]+(\.[0-9]+)?$'
      OR (payload ? 'reviewConsent' AND jsonb_typeof(payload->'reviewConsent') NOT IN ('boolean','null')))
  INTO v_rows,v_subjects,v_invalid
  FROM plp_migration.documents
  WHERE run_id=v_run_id AND collection_name='signedUsers';
  IF v_rows<>995 OR v_subjects<>v_rows THEN
    RAISE EXCEPTION 'Unexpected signed-user source inventory: rows %, subjects %',v_rows,v_subjects;
  END IF;
  IF v_invalid<>0 THEN RAISE EXCEPTION 'Signed-user source has % invalid field variants',v_invalid; END IF;
  SELECT count(*) INTO v_missing_profiles
  FROM plp_migration.documents source
  LEFT JOIN plp_domain.profiles profile ON profile.convex_id=source.payload->>'profileId'
  WHERE source.run_id=v_run_id AND source.collection_name='signedUsers'
    AND nullif(source.payload->>'profileId','') IS NOT NULL AND profile.convex_id IS NULL;
  IF v_missing_profiles<>1 THEN
    RAISE EXCEPTION 'Signed-user unresolved profile reference inventory changed: %',v_missing_profiles;
  END IF;
  SELECT count(*) INTO v_existing_mappings
  FROM plp_migration.id_map mapping
  JOIN plp_migration.documents source USING (run_id,collection_name,convex_id)
  WHERE source.run_id=v_run_id AND source.collection_name='signedUsers'
    AND (mapping.target_table<>'plp_domain.signed_users' OR mapping.target_id<>source.convex_id);
  IF v_existing_mappings<>0 THEN RAISE EXCEPTION 'Signed-user source IDs already map to another target'; END IF;
END $preflight$;

DO $backfill$
DECLARE v_run_id uuid;
BEGIN
  SELECT run_id INTO v_run_id FROM plp_migration.import_runs
  WHERE status IN ('imported','reconciled') ORDER BY completed_at DESC NULLS LAST LIMIT 1;
  INSERT INTO plp_domain.signed_users(
    convex_id,clerk_user_id,display_name,username,email,image_url,profile_id,
    profile_reference_state,profile_status,review_consent,review_status,
    created_at_ms,updated_at_ms,last_seen_at_ms,app_last_opened_at_ms,
    source_run_id,record_origin,source_payload
  )
  SELECT source.convex_id,source.payload->>'clerkUserId',source.payload->>'displayName',
    source.payload->>'username',source.payload->>'email',source.payload->>'imageUrl',
    nullif(source.payload->>'profileId',''),
    CASE WHEN nullif(source.payload->>'profileId','') IS NULL THEN 'absent'
      WHEN profile.convex_id IS NULL THEN 'unresolved' ELSE 'resolved' END,
    source.payload->>'profileStatus',
    nullif(source.payload->>'reviewConsent','')::boolean,source.payload->>'reviewStatus',
    (source.payload->>'createdAt')::double precision,(source.payload->>'updatedAt')::double precision,
    (source.payload->>'lastSeenAt')::double precision,(source.payload->>'appLastOpenedAt')::double precision,
    source.run_id,'snapshot',source.payload
  FROM plp_migration.documents source
  LEFT JOIN plp_domain.profiles profile ON profile.convex_id=source.payload->>'profileId'
  WHERE source.run_id=v_run_id AND source.collection_name='signedUsers'
  ON CONFLICT(convex_id) DO NOTHING;

  INSERT INTO plp_migration.id_map(run_id,collection_name,convex_id,target_table,target_id)
  SELECT source.run_id,source.collection_name,source.convex_id,
    'plp_domain.signed_users',source.convex_id
  FROM plp_migration.documents source
  WHERE source.run_id=v_run_id AND source.collection_name='signedUsers'
  ON CONFLICT(run_id,collection_name,convex_id) DO NOTHING;
END $backfill$;

CREATE OR REPLACE FUNCTION plp_app.upsert_signed_user_seen_internal_v1(p_user jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  v_user_id text := nullif(auth.jwt()->>'sub','');
  v_profile_id text;
  v_profile_status text := 'missing_profile';
  v_profile_ref_state text := 'absent';
  v_review_consent boolean;
  v_review_status text;
  v_display_name text;
  v_username text;
  v_email text;
  v_image_url text;
  v_now double precision := pg_catalog.date_part('epoch',pg_catalog.clock_timestamp())*1000;
  v_existing_id text;
  v_row_id text;
BEGIN
  IF v_user_id IS NULL OR (auth.jwt()->>'role') IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='authenticated Clerk session required';
  END IF;
  IF p_user IS NULL OR jsonb_typeof(p_user) IS DISTINCT FROM 'object'
    OR pg_catalog.octet_length(p_user::text)>16384 THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='signed_user_payload_invalid';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_user) AS supplied(key)
    WHERE supplied.key NOT IN ('displayName','username','email','imageUrl','path')) THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='signed_user_field_not_allowed';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_each(p_user) AS item(key,value)
    WHERE jsonb_typeof(item.value) NOT IN ('string','null')) THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='signed_user_field_invalid';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM plp_app.member_profile_runtime_controls
    WHERE control_key='member_profile_create' AND signed_user_seen_enabled) THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='signed_user_seen_not_ready';
  END IF;

  v_display_name := plp_app.clean_signed_user_seen_text_v1(p_user->>'displayName',120);
  v_username := plp_app.clean_signed_user_seen_text_v1(p_user->>'username',80);
  v_email := plp_app.clean_signed_user_seen_text_v1(p_user->>'email',160);
  v_image_url := plp_app.clean_signed_user_seen_text_v1(p_user->>'imageUrl',300);

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('signed-user:'||v_user_id,0));
  SELECT convex_id INTO v_existing_id FROM plp_domain.signed_users
  WHERE clerk_user_id=v_user_id FOR UPDATE;
  SELECT convex_id,participation_status INTO v_profile_id,v_profile_status
  FROM plp_domain.profiles WHERE clerk_user_id=v_user_id;
  IF FOUND THEN v_profile_ref_state:='resolved';
  ELSE v_profile_id:=NULL; v_profile_status:='missing_profile'; END IF;
  SELECT review.consent_public,review.status INTO v_review_consent,v_review_status
  FROM plp_domain.public_reviews review
  WHERE review.clerk_user_id=v_user_id
  ORDER BY review.created_at_ms DESC,review.convex_id DESC LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    UPDATE plp_domain.signed_users SET
      display_name=v_display_name,username=v_username,email=v_email,image_url=v_image_url,
      profile_id=v_profile_id,profile_reference_state=v_profile_ref_state,
      profile_status=v_profile_status,review_consent=v_review_consent,review_status=v_review_status,
      updated_at_ms=v_now,last_seen_at_ms=v_now,app_last_opened_at_ms=v_now,
      record_origin='supabase_write'
    WHERE convex_id=v_existing_id;
    RETURN jsonb_build_object('id',v_existing_id,'created',false);
  END IF;

  v_row_id := 'signedUsers:'||pg_catalog.gen_random_uuid()::text;
  INSERT INTO plp_domain.signed_users(
    convex_id,clerk_user_id,display_name,username,email,image_url,profile_id,
    profile_reference_state,profile_status,review_consent,review_status,
    created_at_ms,updated_at_ms,last_seen_at_ms,app_last_opened_at_ms,
    record_origin,source_payload
  ) VALUES (
    v_row_id,v_user_id,v_display_name,v_username,v_email,v_image_url,v_profile_id,
    v_profile_ref_state,v_profile_status,v_review_consent,v_review_status,
    v_now,v_now,v_now,v_now,'supabase_write',jsonb_build_object(
      '_id',v_row_id,'clerkUserId',v_user_id,'displayName',v_display_name,
      'username',v_username,'email',v_email,'imageUrl',v_image_url,
      'profileId',v_profile_id,'profileStatus',v_profile_status,
      'reviewConsent',v_review_consent,'reviewStatus',v_review_status,
      'createdAt',v_now,'updatedAt',v_now,'lastSeenAt',v_now,'appLastOpenedAt',v_now
    )
  );
  RETURN jsonb_build_object('id',v_row_id,'created',true);
END
$function$;

CREATE OR REPLACE FUNCTION public.plp_upsert_signed_user_seen_v1(p_user jsonb)
RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $function$
  SELECT plp_app.upsert_signed_user_seen_internal_v1(p_user)
$function$;
GRANT USAGE ON SCHEMA plp_app TO authenticated;
REVOKE ALL ON FUNCTION plp_app.upsert_signed_user_seen_internal_v1(jsonb)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION plp_app.upsert_signed_user_seen_internal_v1(jsonb)
  TO authenticated;
REVOKE ALL ON FUNCTION public.plp_upsert_signed_user_seen_v1(jsonb)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.plp_upsert_signed_user_seen_v1(jsonb)
  TO authenticated;

DO $verify$
DECLARE
  v_run_id uuid;
  v_source_rows bigint;
  v_target_rows bigint;
  v_mismatches bigint;
  v_id_map_count bigint;
BEGIN
  SELECT run_id INTO v_run_id FROM plp_migration.import_runs
  WHERE status IN ('imported','reconciled') ORDER BY completed_at DESC NULLS LAST LIMIT 1;
  SELECT count(*) INTO v_source_rows FROM plp_migration.documents
  WHERE run_id=v_run_id AND collection_name='signedUsers';
  SELECT count(*) INTO v_target_rows FROM plp_domain.signed_users WHERE source_run_id=v_run_id;
  SELECT count(*) INTO v_id_map_count FROM plp_migration.id_map
  WHERE run_id=v_run_id AND collection_name='signedUsers'
    AND target_table='plp_domain.signed_users';
  IF v_source_rows<>995 OR v_target_rows<>v_source_rows OR v_id_map_count<>v_source_rows THEN
    RAISE EXCEPTION 'Signed-user backfill counts differ: source %, target %, mapped %',v_source_rows,v_target_rows,v_id_map_count;
  END IF;
  SELECT count(*) INTO v_mismatches
  FROM plp_migration.documents source
  JOIN plp_domain.signed_users target ON target.convex_id=source.convex_id
    AND target.source_run_id=source.run_id
  LEFT JOIN plp_domain.profiles profile ON profile.convex_id=source.payload->>'profileId'
  WHERE source.run_id=v_run_id AND source.collection_name='signedUsers'
    AND (target.source_payload IS DISTINCT FROM source.payload
      OR target.record_origin NOT IN ('snapshot','supabase_write')
      OR (target.record_origin='snapshot' AND (
        target.clerk_user_id IS DISTINCT FROM source.payload->>'clerkUserId'
        OR target.display_name IS DISTINCT FROM source.payload->>'displayName'
        OR target.username IS DISTINCT FROM source.payload->>'username'
        OR target.email IS DISTINCT FROM source.payload->>'email'
        OR target.image_url IS DISTINCT FROM source.payload->>'imageUrl'
        OR target.profile_id IS DISTINCT FROM nullif(source.payload->>'profileId','')
        OR target.profile_status IS DISTINCT FROM source.payload->>'profileStatus'
        OR target.review_consent IS DISTINCT FROM nullif(source.payload->>'reviewConsent','')::boolean
        OR target.review_status IS DISTINCT FROM source.payload->>'reviewStatus'
        OR target.created_at_ms IS DISTINCT FROM (source.payload->>'createdAt')::double precision
        OR target.updated_at_ms IS DISTINCT FROM (source.payload->>'updatedAt')::double precision
        OR target.last_seen_at_ms IS DISTINCT FROM (source.payload->>'lastSeenAt')::double precision
        OR target.app_last_opened_at_ms IS DISTINCT FROM (source.payload->>'appLastOpenedAt')::double precision
        OR target.profile_reference_state IS DISTINCT FROM CASE
          WHEN nullif(source.payload->>'profileId','') IS NULL THEN 'absent'
          WHEN profile.convex_id IS NULL THEN 'unresolved' ELSE 'resolved' END
      )));
  IF v_mismatches<>0 THEN RAISE EXCEPTION 'Signed-user source semantic mismatches: %',v_mismatches; END IF;
  IF has_table_privilege('anon','plp_domain.signed_users','SELECT')
    OR has_table_privilege('authenticated','plp_domain.signed_users','SELECT')
    OR has_table_privilege('service_role','plp_domain.signed_users','SELECT')
    OR has_function_privilege('anon','public.plp_upsert_signed_user_seen_v1(jsonb)','EXECUTE')
    OR has_function_privilege('service_role','public.plp_upsert_signed_user_seen_v1(jsonb)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.plp_upsert_signed_user_seen_v1(jsonb)','EXECUTE')
    OR (SELECT prosecdef FROM pg_proc WHERE oid='public.plp_upsert_signed_user_seen_v1(jsonb)'::regprocedure)
    OR NOT (SELECT prosecdef FROM pg_proc WHERE oid='plp_app.upsert_signed_user_seen_internal_v1(jsonb)'::regprocedure)
    OR NOT (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='plp_app.upsert_signed_user_seen_internal_v1(jsonb)'::regprocedure) THEN
    RAISE EXCEPTION 'Unsafe signed-user writer security boundary';
  END IF;
END $verify$;

NOTIFY pgrst,'reload schema';
COMMIT;
