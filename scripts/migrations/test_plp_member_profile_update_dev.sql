BEGIN;

DO $preflight$
DECLARE v_writer regprocedure := to_regprocedure('public.plp_update_member_profile_v1(jsonb,text)');
BEGIN
  IF v_writer IS NULL THEN RAISE EXCEPTION 'Member profile update RPC is missing'; END IF;
  IF has_function_privilege('anon',v_writer,'EXECUTE')
    OR has_function_privilege('service_role',v_writer,'EXECUTE')
    OR NOT has_function_privilege('authenticated',v_writer,'EXECUTE')
    OR (SELECT prosecdef FROM pg_proc WHERE oid=v_writer) THEN
    RAISE EXCEPTION 'Unsafe member profile update RPC grants';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid=to_regprocedure('plp_app.member_profile_update_internal_v1(jsonb,text)')
      AND p.prosecdef AND p.proconfig @> ARRAY['search_path=""']
  ) THEN RAISE EXCEPTION 'Private member profile update RPC must be a fixed-path definer'; END IF;
END $preflight$;

DO $setup$
DECLARE
  v_profile plp_domain.profiles%ROWTYPE;
  v_self public.plp_member_self_v1%ROWTYPE;
  v_admin_id text;
  v_now double precision := extract(epoch FROM clock_timestamp())*1000;
BEGIN
  UPDATE plp_app.member_profile_runtime_controls
  SET profile_update_enabled=true,admin_map_verified=true,updated_at=now()
  WHERE control_key='member_profile_create';
  SELECT * INTO STRICT v_profile FROM plp_domain.profiles ORDER BY convex_id LIMIT 1;
  SELECT * INTO STRICT v_self FROM public.plp_member_self_v1 WHERE convex_id=v_profile.convex_id;
  SELECT id INTO v_admin_id FROM plp_app.admins ORDER BY id LIMIT 1;
  IF v_admin_id IS NULL THEN RAISE EXCEPTION 'Missing admin fixture for review notifications'; END IF;
  INSERT INTO plp_app.clerk_admin_access(clerk_user_id,admin_id,role,status,permissions)
  VALUES ('user_profile_update_contract_admin',v_admin_id,'admin','active',ARRAY['member_review'])
  ON CONFLICT (clerk_user_id,admin_id) DO UPDATE
    SET role='admin',status='active',permissions=ARRAY['member_review'];

  INSERT INTO plp_domain.profiles
  SELECT (jsonb_populate_record(NULL::plp_domain.profiles,
    to_jsonb(v_profile)||jsonb_build_object(
      'convex_id','profiles:profile-update-contract-direct',
      'clerk_user_id','user_profile_update_contract_direct',
      'ingame_nickname','profile update contract direct',
      'ingame_nickname_display','Profile Update Contract Direct',
      'member_status','needs_review','moderation_status',NULL,
      'created_at_ms',v_now,'updated_at_ms',v_now
    ))).*;
  INSERT INTO plp_domain.profiles
  SELECT (jsonb_populate_record(NULL::plp_domain.profiles,
    to_jsonb(v_profile)||jsonb_build_object(
      'convex_id','profiles:profile-update-contract-verified',
      'clerk_user_id','user_profile_update_contract_verified',
      'ingame_nickname','profile update contract verified',
      'ingame_nickname_display','Profile Update Contract Verified',
      'member_status','verified_member','moderation_status',NULL,
      'created_at_ms',v_now,'updated_at_ms',v_now
    ))).*;
  INSERT INTO public.plp_member_self_v1
  SELECT (jsonb_populate_record(NULL::public.plp_member_self_v1,
    to_jsonb(v_self)||jsonb_build_object(
      'convex_id','profiles:profile-update-contract-direct',
      'clerk_user_id','user_profile_update_contract_direct',
      'ingame_nickname','profile update contract direct',
      'ingame_nickname_display','Profile Update Contract Direct',
      'member_status','needs_review','source_run_id',NULL,
      'record_origin','supabase_write','loaded_at',now(),
      'created_at_ms',v_now,'updated_at_ms',v_now
    ))).*;
  INSERT INTO public.plp_member_self_v1
  SELECT (jsonb_populate_record(NULL::public.plp_member_self_v1,
    to_jsonb(v_self)||jsonb_build_object(
      'convex_id','profiles:profile-update-contract-verified',
      'clerk_user_id','user_profile_update_contract_verified',
      'ingame_nickname','profile update contract verified',
      'ingame_nickname_display','Profile Update Contract Verified',
      'member_status','verified_member','source_run_id',NULL,
      'record_origin','supabase_write','loaded_at',now(),
      'created_at_ms',v_now,'updated_at_ms',v_now
    ))).*;
END $setup$;

DO $direct_claim$
BEGIN
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub','user_profile_update_contract_direct','role','authenticated')::text,true);
END $direct_claim$;
SET LOCAL ROLE authenticated;
DO $direct_write$
DECLARE
  v_result jsonb;
  v_payload jsonb := jsonb_build_object(
    'displayName','Profile Update Contract Direct',
    'plpUsername','profile-update-contract',
    'discordUsername','profile-update-contract',
    'whatsappName','081234567891',
    'ingameNickname','Contract Updated Nickname',
    'mobileLegendId','12345679','mlbbId','12345679',
    'mlbbServer','1234','mlbbServerId','1234',
    'mainRole','Mid','secondaryRole','Roam',
    'currentRank','Legend','usualPlayTime','Malam',
    'province','Banten','cityOrRegency','Tangerang','district','Serpong',
    'alreadyJoinedCommunityGroup','yes','referralName','Pak Test',
    'reasonToJoin','Saya ingin ikut mabar rutin bersama komunitas PLP.',
    'cultureConsent',true,'notificationConsent',true,
    'registrationMode','solo','allowNotifications',false
  );
BEGIN
  v_result := public.plp_update_member_profile_v1(v_payload,'onboarding');
  IF v_result->>'memberStatus' IS DISTINCT FROM 'pending_review'
    OR v_result->>'profileId' IS DISTINCT FROM 'profiles:profile-update-contract-direct' THEN
    RAISE EXCEPTION 'Non-verified member onboarding update returned an unexpected result';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.plp_member_self_v1
    WHERE clerk_user_id='user_profile_update_contract_direct'
      AND ingame_nickname='contract updated nickname' AND member_status='pending_review') THEN
    RAISE EXCEPTION 'Non-verified member self projection was not updated';
  END IF;
  v_result := public.plp_update_member_profile_v1(
    jsonb_build_object('displayName','Profile Update Contract Edit Mode'),'edit');
  IF v_result->>'profileId' IS DISTINCT FROM 'profiles:profile-update-contract-direct'
    OR v_result->>'memberStatus' IS DISTINCT FROM 'pending_review' THEN
    RAISE EXCEPTION 'Non-verified profile edit mode did not preserve its update contract';
  END IF;
END $direct_write$;
RESET ROLE;

DO $verified_claim$
BEGIN
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub','user_profile_update_contract_verified','role','authenticated')::text,true);
END $verified_claim$;
SET LOCAL ROLE authenticated;
DO $verified_write$
DECLARE
  v_result jsonb;
  v_request_id text;
  v_other_owner_rows bigint;
  v_missing_owner_rejected boolean := false;
BEGIN
  v_result := public.plp_update_member_profile_v1(jsonb_build_object(
    'displayName','Verified Contract Proposed','reasonToJoin','Updated reason for mabar.'
  ),'edit');
  v_request_id := v_result->>'profileUpdateRequestId';
  IF v_result->>'profileUpdateStatus' IS DISTINCT FROM 'pending' OR v_request_id IS NULL THEN
    RAISE EXCEPTION 'Verified member update did not create a review request';
  END IF;
  PERFORM set_config('plp.test.profile_update_request_id',v_request_id,true);
  IF NOT EXISTS (SELECT 1 FROM public.plp_profile_update_self_v1
    WHERE profile_id='profiles:profile-update-contract-verified'
      AND clerk_user_id='user_profile_update_contract_verified' AND request_id=v_request_id) THEN
    RAISE EXCEPTION 'Owner pending-update signal was not synchronized';
  END IF;
  v_result := public.plp_member_pending_profile_update_v1();
  IF v_result->>'status' IS DISTINCT FROM 'pending'
    OR v_result->'changedFields' IS NULL
    OR v_result->>'submittedAt' IS NULL THEN
    RAISE EXCEPTION 'Member pending update owner RPC returned an invalid response';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.plp_profile_update_admin_signal_v1 WHERE version>0) THEN
    RAISE EXCEPTION 'Admin invalidation signal was not incremented';
  END IF;

  v_result := public.plp_update_member_profile_v1(jsonb_build_object(
    'displayName','Verified Contract Revised','reasonToJoin','Revised reason for mabar.'
  ),'edit');
  IF v_result->>'profileUpdateRequestId' IS DISTINCT FROM v_request_id THEN
    RAISE EXCEPTION 'Repeated verified update did not replace the pending request';
  END IF;
  SELECT count(*) INTO v_other_owner_rows FROM public.plp_profile_update_self_v1
  WHERE clerk_user_id<>'user_profile_update_contract_verified';
  IF v_other_owner_rows<>0 THEN RAISE EXCEPTION 'Owner signal RLS exposed another member'; END IF;

  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub','user_profile_update_contract_missing','role','authenticated')::text,true);
  BEGIN
    PERFORM public.plp_update_member_profile_v1(jsonb_build_object('displayName','Spoofed'),'edit');
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    IF SQLERRM='profile_not_found' THEN v_missing_owner_rejected:=true; ELSE RAISE; END IF;
  END;
  IF NOT v_missing_owner_rejected THEN RAISE EXCEPTION 'A member without an owned profile was not rejected'; END IF;
END $verified_write$;
RESET ROLE;

DO $assert_persistence$
DECLARE v_request_id text := current_setting('plp.test.profile_update_request_id');
BEGIN
  IF NOT EXISTS (SELECT 1 FROM plp_domain.profiles
    WHERE convex_id='profiles:profile-update-contract-direct'
      AND display_name='Profile Update Contract Edit Mode'
      AND ingame_nickname='contract updated nickname' AND mobile_legend_id='12345679'
      AND member_status='pending_review'
      AND whatsapp_reconciliation_state='WAITING_WHATSAPP_RECONCILIATION') THEN
    RAISE EXCEPTION 'Non-verified profile update was not persisted';
  END IF;
  IF (SELECT count(*) FROM plp_domain.profile_update_requests
      WHERE profile_id='profiles:profile-update-contract-verified' AND status='pending')<>1
    OR NOT EXISTS (SELECT 1 FROM plp_domain.profile_update_requests
      WHERE convex_id=v_request_id AND status='pending'
        AND changed_fields @> ARRAY['displayName','reasonToJoin']
        AND proposed_changes->>'displayName'='Verified Contract Revised') THEN
    RAISE EXCEPTION 'Verified member request is not persisted as a single latest pending request';
  END IF;
  IF (SELECT display_name FROM plp_domain.profiles
      WHERE convex_id='profiles:profile-update-contract-verified')='Verified Contract Revised' THEN
    RAISE EXCEPTION 'Verified profile changed before admin approval';
  END IF;
  IF (SELECT count(*) FROM plp_app.member_review_notifications
      WHERE source_type='profile_update' AND source_reference=v_request_id)<>1 THEN
    RAISE EXCEPTION 'Repeated pending update duplicated or omitted the admin notification';
  END IF;
  IF (SELECT count(*) FROM plp_ops.hermes_worker_queue
      WHERE dedupe_key='profile-update:profiles:profile-update-contract-verified:'||v_request_id
        AND status='suppressed')<>1 THEN
    RAISE EXCEPTION 'Profile-update outbound event was not idempotently suppressed';
  END IF;
END $assert_persistence$;

ROLLBACK;
