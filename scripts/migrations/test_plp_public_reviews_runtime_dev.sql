-- Run after 20261122113000_plp_public_reviews_runtime_dev.sql on Supabase DEV.
-- All fixtures and moderation writes roll back at the end.
BEGIN;
-- Review transitions asserted here: pending -> approved/visible -> blocked/hidden ->
-- pending/hidden after unblocking; each public projection follows the database readback.
DO $test$
DECLARE
  v_now double precision:=date_part('epoch',clock_timestamp())*1000;
  v_token text:=repeat('a',64);
  v_result jsonb;
  v_review_id text;
  v_rejected boolean:=false;
BEGIN
  IF NOT has_function_privilege('anon','public.plp_submit_public_review_v1(jsonb)','EXECUTE')
    AND NOT has_function_privilege('authenticated','public.plp_submit_public_review_v1(jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'Public review submit RPC is unavailable';
  END IF;

  INSERT INTO plp_domain.profiles(
    convex_id,clerk_user_id,ingame_nickname,mobile_legend_id,main_role,current_rank,
    participation_status,allow_notifications,calendar_connected,registration_mode,
    created_at_ms,updated_at_ms,moderation_status,security_flag_count
  ) VALUES(
    'plp-review-runtime-fixture-profile','user_plp_review_runtime_fixture','Review Fixture',
    'review-fixture-id','Roamer','Warrior','active',false,false,'standard',
    v_now,v_now,'normal',0
  );

  PERFORM set_config('request.jwt.claims',
    '{"sub":"user_plp_review_runtime_fixture","role":"authenticated"}',true);
  v_result:=public.plp_submit_public_review_v1(jsonb_build_object(
    'displayName','Review Fixture','publicTag','@fixture.user','roleLabel','MEMBER PLP',
    'reviewText','Komunitas mabar yang seru dan tertib.','consentPublic',true
  ));
  v_review_id:=v_result->>'reviewId';
  IF v_result->>'adminStatus'<>'pending' OR v_review_id IS NULL
    OR v_review_id NOT LIKE 'publicReviews:supabase:%'
    OR v_result?'clerkUserId' THEN
    RAISE EXCEPTION 'Review submit did not return the expected ownerless pending result';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM plp_domain.public_reviews WHERE convex_id=v_review_id
    AND clerk_user_id='user_plp_review_runtime_fixture' AND source_payload->>'_id'=convex_id
    AND record_origin='supabase_write') THEN
    RAISE EXCEPTION 'Clerk JWT owner was not persisted to the review row';
  END IF;

  BEGIN
    PERFORM public.plp_submit_public_review_v1(jsonb_build_object(
      'clerkUserId','user_other','displayName','Review Fixture','roleLabel','MEMBER PLP',
      'reviewText','Komunitas mabar yang seru dan tertib.','consentPublic',true
    ));
  EXCEPTION WHEN SQLSTATE 'P0001' THEN v_rejected:=true;
  END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'Client-supplied Clerk ID was persisted'; END IF;

  INSERT INTO plp_app.admins(id,username,password_hash,salt,iterations,label)
  VALUES('plp-review-runtime-admin','plp-review-runtime-admin',repeat('b',64),repeat('c',32),1,'Review QA');
  INSERT INTO plp_app.admin_access(admin_id,role,status,permissions)
  VALUES('plp-review-runtime-admin','admin','active',ARRAY['review_approval']);
  INSERT INTO plp_app.admin_sessions(token_hash,admin_id,expires_at_ms)
  VALUES(encode(sha256(convert_to(v_token,'UTF8')),'hex'),'plp-review-runtime-admin',v_now+3600000);

  v_result:=public.plp_public_reviews_admin_v1(v_token,'setPublicReviewStatus',jsonb_build_object(
    'adminToken',v_token,'reviewId',v_review_id,'status','approved'
  ));
  IF v_result->>'adminStatus'<>'approved' OR NOT EXISTS(
    SELECT 1 FROM public.plp_public_reviews_v1 WHERE review_id=v_review_id
  ) THEN RAISE EXCEPTION 'Approved review did not become public'; END IF;

  v_result:=public.plp_public_reviews_admin_v1(v_token,'setPublicReviewerModerationStatus',jsonb_build_object(
    'adminToken',v_token,'reviewId',v_review_id,'moderationStatus','blocked'
  ));
  IF v_result->>'adminStatus'<>'blocked' OR EXISTS(
    SELECT 1 FROM public.plp_public_reviews_v1 WHERE review_id=v_review_id
  ) THEN RAISE EXCEPTION 'blocked reviewer review remained public'; END IF;

  v_result:=public.plp_public_reviews_admin_v1(v_token,'setPublicReviewerModerationStatus',jsonb_build_object(
    'adminToken',v_token,'reviewId',v_review_id,'moderationStatus','normal'
  ));
  IF NOT EXISTS (SELECT 1 FROM plp_domain.public_reviews WHERE convex_id=v_review_id AND status='pending') THEN
    RAISE EXCEPTION 'Unblocked review did not return to moderation';
  END IF;
  IF (SELECT count(*) FROM plp_domain.public_reviews WHERE convex_id=v_review_id)<>1 THEN
    RAISE EXCEPTION 'Review submission created duplicate owner rows';
  END IF;
  IF has_table_privilege('anon','plp_domain.public_reviews','SELECT')
    OR has_table_privilege('authenticated','plp_domain.public_reviews','UPDATE')
    OR has_table_privilege('anon','public.plp_public_reviews_signal_v1','UPDATE') THEN
    RAISE EXCEPTION 'Private review data or invalidation signal is writable';
  END IF;
END
$test$;
ROLLBACK;
