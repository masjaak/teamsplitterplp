BEGIN;

DO $parity$
DECLARE
  v_run_id uuid;
  v_source_rows bigint;
  v_target_rows bigint;
  v_mismatches bigint;
  v_source_refs jsonb;
  v_target_refs jsonb;
  v_writer regprocedure := to_regprocedure('public.plp_upsert_signed_user_seen_v1(jsonb)');
BEGIN
  IF v_writer IS NULL THEN RAISE EXCEPTION 'Signed-user upsert RPC is missing'; END IF;
  IF has_function_privilege('anon',v_writer,'EXECUTE')
    OR has_function_privilege('service_role',v_writer,'EXECUTE')
    OR NOT has_function_privilege('authenticated',v_writer,'EXECUTE')
    OR (SELECT prosecdef FROM pg_proc WHERE oid=v_writer) THEN
    RAISE EXCEPTION 'Unsafe signed-user RPC grants';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid=to_regprocedure('plp_app.upsert_signed_user_seen_internal_v1(jsonb)')
      AND p.prosecdef AND p.proconfig @> ARRAY['search_path=""']
  ) THEN RAISE EXCEPTION 'Private signed-user RPC must be a fixed-path definer'; END IF;

  SELECT run_id INTO v_run_id FROM plp_migration.import_runs
  WHERE status IN ('imported','reconciled') ORDER BY completed_at DESC NULLS LAST LIMIT 1;
  SELECT count(*),count(DISTINCT payload->>'clerkUserId') INTO v_source_rows,v_target_rows
  FROM plp_migration.documents WHERE run_id=v_run_id AND collection_name='signedUsers';
  IF v_source_rows<>995 OR v_target_rows<>v_source_rows THEN
    RAISE EXCEPTION 'Signed-user source inventory mismatch: rows %, distinct subjects %',v_source_rows,v_target_rows;
  END IF;
  SELECT count(*) INTO v_target_rows FROM plp_domain.signed_users WHERE source_run_id=v_run_id;
  IF v_target_rows<>v_source_rows THEN RAISE EXCEPTION 'Signed-user target count mismatch: %',v_target_rows; END IF;

  SELECT jsonb_build_object(
    'absent',count(*) FILTER (WHERE nullif(payload->>'profileId','') IS NULL),
    'resolved',count(*) FILTER (WHERE nullif(payload->>'profileId','') IS NOT NULL AND profile.convex_id IS NOT NULL),
    'unresolved',count(*) FILTER (WHERE nullif(payload->>'profileId','') IS NOT NULL AND profile.convex_id IS NULL)
  ) INTO v_source_refs
  FROM plp_migration.documents source
  LEFT JOIN plp_domain.profiles profile ON profile.convex_id=source.payload->>'profileId'
  WHERE source.run_id=v_run_id AND source.collection_name='signedUsers';
  SELECT jsonb_object_agg(profile_reference_state,total) INTO v_target_refs FROM (
    SELECT profile_reference_state,count(*) AS total
    FROM plp_domain.signed_users WHERE source_run_id=v_run_id
    GROUP BY profile_reference_state
  ) refs;
  IF v_target_refs IS DISTINCT FROM v_source_refs THEN
    RAISE EXCEPTION 'Signed-user profile references were not preserved: source %, target %',v_source_refs,v_target_refs;
  END IF;

  SELECT count(*) INTO v_mismatches
  FROM plp_migration.documents source
  LEFT JOIN plp_domain.signed_users target
    ON target.convex_id=source.convex_id AND target.source_run_id=source.run_id
  LEFT JOIN plp_domain.profiles profile ON profile.convex_id=source.payload->>'profileId'
  WHERE source.run_id=v_run_id AND source.collection_name='signedUsers'
    AND (target.convex_id IS NULL OR target.source_payload IS DISTINCT FROM source.payload
      OR target.clerk_user_id IS DISTINCT FROM source.payload->>'clerkUserId'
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
        WHEN profile.convex_id IS NULL THEN 'unresolved'
        ELSE 'resolved' END);
  IF v_mismatches<>0 THEN RAISE EXCEPTION 'Signed-user semantic mismatches: %',v_mismatches; END IF;

  IF has_table_privilege('anon','plp_domain.signed_users','SELECT')
    OR has_table_privilege('authenticated','plp_domain.signed_users','SELECT')
    OR has_table_privilege('service_role','plp_domain.signed_users','SELECT')
    OR (SELECT NOT relrowsecurity OR NOT relforcerowsecurity
      FROM pg_class WHERE oid='plp_domain.signed_users'::regclass) THEN
    RAISE EXCEPTION 'Signed-user private projection has unsafe client access';
  END IF;
END $parity$;

DO $setup$
DECLARE
  v_user text := 'user_signed_user_seen_contract';
  v_profile_id text := 'profiles:signed-user-seen-contract';
  v_review_id text := 'publicReviews:signed-user-seen-contract';
  v_profile plp_domain.profiles%ROWTYPE;
  v_now double precision := extract(epoch FROM clock_timestamp())*1000;
BEGIN
  SELECT * INTO STRICT v_profile FROM plp_domain.profiles ORDER BY convex_id LIMIT 1;
  INSERT INTO plp_domain.profiles
  SELECT (jsonb_populate_record(NULL::plp_domain.profiles,to_jsonb(v_profile)||jsonb_build_object(
    'convex_id',v_profile_id,'clerk_user_id',v_user,
    'ingame_nickname','signed user seen contract','ingame_nickname_display','Signed User Seen Contract',
    'participation_status','paused','created_at_ms',v_now,'updated_at_ms',v_now
  ))).*;
  INSERT INTO plp_domain.public_reviews(
    convex_id,clerk_user_id,display_name,role_label,review_text,consent_public,status,created_at_ms,updated_at_ms
  ) VALUES(v_review_id,v_user,'Contract Member','MEMBER PLP','Synthetic review',true,'approved',v_now,v_now);
END $setup$;

DO $disabled$
BEGIN
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub','user_signed_user_seen_contract','role','authenticated')::text,true);
END $disabled$;
SET LOCAL ROLE authenticated;
DO $closed_writer$
BEGIN
  BEGIN
    PERFORM public.plp_upsert_signed_user_seen_v1(jsonb_build_object('displayName','Not written'));
    RAISE EXCEPTION 'Signed-user writer unexpectedly worked while disabled';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    IF SQLERRM<>'signed_user_seen_not_ready' THEN RAISE; END IF;
  END;
END $closed_writer$;
RESET ROLE;

DO $enable$
BEGIN
  UPDATE plp_app.member_profile_runtime_controls SET signed_user_seen_enabled=true
  WHERE control_key='member_profile_create';
END $enable$;

DO $write_claim$
BEGIN
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub','user_signed_user_seen_contract','role','authenticated')::text,true);
END $write_claim$;
SET LOCAL ROLE authenticated;

DO $upsert$
DECLARE
  v_result jsonb;
  v_id text;
BEGIN
  v_result := public.plp_upsert_signed_user_seen_v1(jsonb_build_object(
    'displayName','Seen Member','username','seen-member','email','seen@example.test',
    'imageUrl','https://images.example.test/seen.png','path','/profile'
  ));
  v_id := v_result->>'id';
  IF v_result->>'created' IS DISTINCT FROM 'true' OR v_id IS NULL THEN
    RAISE EXCEPTION 'First signed-user seen did not create its row';
  END IF;
  PERFORM set_config('plp.test.signed_user_seen_id',v_id,true);
  v_result := public.plp_upsert_signed_user_seen_v1(jsonb_build_object(
    'displayName','Seen Member Updated','username','seen-member','email','seen@example.test',
    'imageUrl','https://images.example.test/seen.png','path','/home'
  ));
  IF v_result->>'created' IS DISTINCT FROM 'false' OR v_result->>'id' IS DISTINCT FROM v_id THEN
    RAISE EXCEPTION 'Second signed-user seen was not an idempotent update';
  END IF;
  BEGIN
    PERFORM public.plp_upsert_signed_user_seen_v1(jsonb_build_object(
      'clerkUserId','user_other','displayName','Spoofed'
    ));
    RAISE EXCEPTION 'Caller-supplied identity was unexpectedly accepted';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    IF SQLERRM<>'signed_user_field_not_allowed' THEN RAISE; END IF;
  END;
END $upsert$;
RESET ROLE;

DO $readback$
DECLARE v_id text := current_setting('plp.test.signed_user_seen_id');
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM plp_domain.signed_users
    WHERE convex_id=v_id AND clerk_user_id='user_signed_user_seen_contract'
      AND display_name='Seen Member Updated' AND username='seen-member'
      AND profile_id='profiles:signed-user-seen-contract'
      AND profile_reference_state='resolved' AND profile_status='paused'
      AND review_consent=true AND review_status='approved'
      AND email='seen@example.test' AND image_url='https://images.example.test/seen.png'
      AND record_origin='supabase_write'
  ) THEN RAISE EXCEPTION 'Signed-user upsert did not persist current identity/profile/review state'; END IF;
  IF (SELECT count(*) FROM plp_domain.signed_users
      WHERE clerk_user_id='user_signed_user_seen_contract')<>1 THEN
    RAISE EXCEPTION 'Signed-user upsert created duplicate rows';
  END IF;
END $readback$;

ROLLBACK;
