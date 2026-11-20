BEGIN;

DO $setup$
DECLARE
  v_template plp_domain.profiles%ROWTYPE;
  v_self public.plp_member_self_v1%ROWTYPE;
  v_now double precision := extract(epoch FROM clock_timestamp())*1000;
  v_suffix text := replace(gen_random_uuid()::text,'-','');
  v_approve_profile text := 'profiles:profile-update-admin-approve-'||v_suffix;
  v_reject_profile text := 'profiles:profile-update-admin-reject-'||v_suffix;
  v_approve_request text := 'profileUpdateRequests:admin-approve-'||v_suffix;
  v_reject_request text := 'profileUpdateRequests:admin-reject-'||v_suffix;
  v_admin_id text := 'admin-profile-update-'||v_suffix;
  v_admin_access_id text := 'admin-access-profile-update-'||v_suffix;
  v_no_permission_id text := 'admin-profile-update-deny-'||v_suffix;
  v_no_permission_access_id text := 'admin-access-profile-update-deny-'||v_suffix;
  v_admin_token text := replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
  v_denied_token text := replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
BEGIN
  IF to_regprocedure('public.plp_member_profile_updates_admin_v1(text,text,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'Member profile update admin RPC is missing';
  END IF;
  SELECT * INTO STRICT v_template FROM plp_domain.profiles ORDER BY convex_id LIMIT 1;
  SELECT * INTO STRICT v_self FROM public.plp_member_self_v1 WHERE convex_id=v_template.convex_id;
  INSERT INTO plp_domain.profiles
  SELECT (jsonb_populate_record(NULL::plp_domain.profiles,to_jsonb(v_template)||jsonb_build_object(
    'convex_id',v_approve_profile,'clerk_user_id','user_'||v_suffix||'_approve',
    'display_name','Profile Update Admin Approve',
    'ingame_nickname','profile update admin approve '||v_suffix,
    'ingame_nickname_display','Profile Update Admin Approve',
    'member_status','verified_member','moderation_status',NULL,
    'created_at_ms',v_now,'updated_at_ms',v_now))).*;
  INSERT INTO plp_domain.profiles
  SELECT (jsonb_populate_record(NULL::plp_domain.profiles,to_jsonb(v_template)||jsonb_build_object(
    'convex_id',v_reject_profile,'clerk_user_id','user_'||v_suffix||'_reject',
    'display_name','Profile Update Admin Reject',
    'ingame_nickname','profile update admin reject '||v_suffix,
    'ingame_nickname_display','Profile Update Admin Reject',
    'member_status','verified_member','moderation_status',NULL,
    'created_at_ms',v_now,'updated_at_ms',v_now))).*;
  INSERT INTO public.plp_member_self_v1
  SELECT (jsonb_populate_record(NULL::public.plp_member_self_v1,to_jsonb(v_self)||jsonb_build_object(
    'convex_id',v_approve_profile,'clerk_user_id','user_'||v_suffix||'_approve',
    'ingame_nickname','profile update admin approve '||v_suffix,
    'ingame_nickname_display','Profile Update Admin Approve',
    'member_status','verified_member','source_run_id',NULL,
    'record_origin','supabase_write','loaded_at',now(),'created_at_ms',v_now,'updated_at_ms',v_now))).*;
  INSERT INTO public.plp_member_self_v1
  SELECT (jsonb_populate_record(NULL::public.plp_member_self_v1,to_jsonb(v_self)||jsonb_build_object(
    'convex_id',v_reject_profile,'clerk_user_id','user_'||v_suffix||'_reject',
    'ingame_nickname','profile update admin reject '||v_suffix,
    'ingame_nickname_display','Profile Update Admin Reject',
    'member_status','verified_member','source_run_id',NULL,
    'record_origin','supabase_write','loaded_at',now(),'created_at_ms',v_now,'updated_at_ms',v_now))).*;

  INSERT INTO plp_domain.profile_update_requests(
    convex_id,profile_id,requested_by_profile_id,current_snapshot,proposed_changes,
    changed_fields,status,submitted_at_ms,created_at_ms,updated_at_ms,source_payload
  ) VALUES
    (v_approve_request,v_approve_profile,v_approve_profile,
      plp_app.profile_update_snapshot_v1((SELECT p FROM plp_domain.profiles p WHERE p.convex_id=v_approve_profile)),
      jsonb_build_object('displayName','Approved Update Name','reasonToJoin','Approved reason.'),
      ARRAY['displayName','reasonToJoin'],'pending',v_now,v_now,v_now,
      jsonb_build_object('_id',v_approve_request,'profileId',v_approve_profile,'status','pending')),
    (v_reject_request,v_reject_profile,v_reject_profile,
      plp_app.profile_update_snapshot_v1((SELECT p FROM plp_domain.profiles p WHERE p.convex_id=v_reject_profile)),
      jsonb_build_object('displayName','Rejected Update Name'),
      ARRAY['displayName'],'pending',v_now,v_now,v_now,
      jsonb_build_object('_id',v_reject_request,'profileId',v_reject_profile,'status','pending'));

  INSERT INTO plp_app.admins(id,username,password_hash,salt,iterations,label)
  VALUES(v_admin_id,'profile_update_'||v_suffix,repeat('a',64),repeat('0',32),600000,'Profile Update Reviewer');

  INSERT INTO plp_app.member_review_notifications(
    id,recipient_admin_id,recipient_clerk_user_id,type,title,body,priority,action_type,
    source_type,source_reference,dedupe_key,created_at_ms,expires_at_ms
  ) VALUES
    ('profile-update-notification:'||v_suffix||':approve',v_admin_id,'admin:'||v_admin_id,
      'verification','Update profil','Review profile update','normal','none',
      'profile_update',v_approve_request,'profile-update-test:'||v_suffix||':approve',v_now,v_now+60000),
    ('profile-update-notification:'||v_suffix||':reject',v_admin_id,'admin:'||v_admin_id,
      'verification','Update profil','Review profile update','normal','none',
      'profile_update',v_reject_request,'profile-update-test:'||v_suffix||':reject',v_now,v_now+60000);

  INSERT INTO plp_app.admin_access(id,admin_id,role,status,permissions)
  VALUES(v_admin_access_id,v_admin_id,'admin','active',ARRAY['member_review']);
  INSERT INTO plp_app.admin_sessions(token_hash,admin_id,expires_at_ms)
  VALUES(encode(sha256(convert_to(v_admin_token,'UTF8')),'hex'),v_admin_id,v_now+60000);

  INSERT INTO plp_app.admins(id,username,password_hash,salt,iterations,label)
  VALUES(v_no_permission_id,'profile_update_denied_'||v_suffix,repeat('b',64),repeat('1',32),600000,'No Review Permission');
  INSERT INTO plp_app.admin_access(id,admin_id,role,status,permissions)
  VALUES(v_no_permission_access_id,v_no_permission_id,'admin','active',ARRAY['community_settings']);
  INSERT INTO plp_app.admin_sessions(token_hash,admin_id,expires_at_ms)
  VALUES(encode(sha256(convert_to(v_denied_token,'UTF8')),'hex'),v_no_permission_id,v_now+60000);

  PERFORM set_config('plp.test.profile_update_admin_token',v_admin_token,true);
  PERFORM set_config('plp.test.profile_update_denied_token',v_denied_token,true);
  PERFORM set_config('plp.test.profile_update_approve_id',v_approve_request,true);
  PERFORM set_config('plp.test.profile_update_reject_id',v_reject_request,true);
  PERFORM set_config('plp.test.profile_update_approve_profile',v_approve_profile,true);
  PERFORM set_config('plp.test.profile_update_reject_profile',v_reject_profile,true);
END $setup$;

DO $service_claim$
BEGIN
  PERFORM set_config('request.jwt.claims',jsonb_build_object('role','service_role')::text,true);
END $service_claim$;
SET LOCAL ROLE service_role;
DO $admin_actions$
DECLARE
  v_token text := current_setting('plp.test.profile_update_admin_token');
  v_request text := current_setting('plp.test.profile_update_approve_id');
  v_reject text := current_setting('plp.test.profile_update_reject_id');
  v_denied text := current_setting('plp.test.profile_update_denied_token');
  v_result jsonb;
  v_rows jsonb;
BEGIN
  v_result := public.plp_member_profile_updates_admin_v1(v_token,'listPendingProfileUpdateRequests',jsonb_build_object('limit',25));
  v_rows := v_result->'rows';
  IF jsonb_array_length(v_rows)<>2
    OR NOT v_rows @> jsonb_build_array(jsonb_build_object('requestId',v_request))
    OR v_result->>'totalMatched'<>'2' THEN
    RAISE EXCEPTION 'Pending profile updates were not listed';
  END IF;
  IF v_rows::text LIKE '%source_payload%' OR v_rows::text LIKE '%clerk_user_id%' THEN
    RAISE EXCEPTION 'Profile update admin list exposed persistence internals';
  END IF;

  BEGIN
    PERFORM public.plp_member_profile_updates_admin_v1(v_denied,'listPendingProfileUpdateRequests','{}');
    RAISE EXCEPTION 'Member without review capability unexpectedly listed updates';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    IF SQLERRM<>'ADMIN_RBAC_FORBIDDEN' THEN RAISE; END IF;
  END;

  v_result := public.plp_member_profile_updates_admin_v1(v_token,'reviewProfileUpdateRequest',
    jsonb_build_object('requestId',v_request,'decision','approved'));
  IF v_result->>'status'<>'approved' THEN RAISE EXCEPTION 'Profile update approval failed'; END IF;
  v_result := public.plp_member_profile_updates_admin_v1(v_token,'reviewProfileUpdateRequest',
    jsonb_build_object('requestId',v_reject,'decision','rejected','reason','Not enough proof'));
  IF v_result->>'status'<>'rejected' THEN RAISE EXCEPTION 'Profile update rejection failed'; END IF;

  BEGIN
    PERFORM public.plp_member_profile_updates_admin_v1(v_token,'reviewProfileUpdateRequest',
      jsonb_build_object('requestId',v_request,'decision','approved'));
    RAISE EXCEPTION 'Already-reviewed profile request unexpectedly processed twice';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    IF SQLERRM<>'Profile update request already processed' THEN RAISE; END IF;
  END;
END $admin_actions$;
RESET ROLE;

DO $persistence$
DECLARE
  v_request text := current_setting('plp.test.profile_update_approve_id');
  v_reject text := current_setting('plp.test.profile_update_reject_id');
  v_approve_profile text := current_setting('plp.test.profile_update_approve_profile');
  v_reject_profile text := current_setting('plp.test.profile_update_reject_profile');
BEGIN
  IF (SELECT display_name FROM plp_domain.profiles WHERE convex_id=v_approve_profile)
      IS DISTINCT FROM 'Approved Update Name'
    OR (SELECT reason_to_join FROM plp_domain.profiles WHERE convex_id=v_approve_profile)
      IS DISTINCT FROM 'Approved reason.'
    OR (SELECT display_name FROM public.plp_member_self_v1 WHERE convex_id=v_approve_profile)
      IS DISTINCT FROM 'Approved Update Name' THEN
    RAISE EXCEPTION 'Approved profile fields were not committed to both projections';
  END IF;
  IF (SELECT display_name FROM plp_domain.profiles WHERE convex_id=v_reject_profile)
      IS DISTINCT FROM 'Profile Update Admin Reject' THEN
    RAISE EXCEPTION 'Rejected proposal changed the member profile';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM plp_domain.profile_update_requests
    WHERE convex_id=v_request AND status='approved' AND reviewed_by='Profile Update Reviewer')
    OR NOT EXISTS (SELECT 1 FROM plp_domain.profile_update_requests
      WHERE convex_id=v_reject AND status='rejected' AND rejection_reason='Not enough proof') THEN
    RAISE EXCEPTION 'Profile update decisions were not persisted';
  END IF;
  IF EXISTS (SELECT 1 FROM public.plp_profile_update_self_v1
    WHERE profile_id IN (v_approve_profile,v_reject_profile)) THEN
    RAISE EXCEPTION 'Processed profile updates remain in the member pending signal';
  END IF;
  IF (SELECT count(*) FROM plp_domain.profile_verification_audit_logs
    WHERE profile_id IN (v_approve_profile,v_reject_profile)
      AND action IN ('profile_update_approved','profile_update_rejected'))<>2 THEN
    RAISE EXCEPTION 'Profile update decisions were not audited';
  END IF;
  IF EXISTS (SELECT 1 FROM plp_app.member_review_notifications
    WHERE source_type='profile_update' AND source_reference IN (v_request,v_reject)
      AND resolved_at_ms IS NULL) THEN
    RAISE EXCEPTION 'Profile update notifications were not resolved';
  END IF;
END $persistence$;

ROLLBACK;
