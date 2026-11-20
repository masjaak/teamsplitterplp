BEGIN;

DO $preflight$
DECLARE
  writer regprocedure := to_regprocedure('public.plp_create_member_profile_v1(jsonb)');
  internal_writer regprocedure := to_regprocedure('plp_app.plp_create_member_profile_internal_v1(jsonb)');
BEGIN
  IF writer IS NULL OR internal_writer IS NULL THEN
    RAISE EXCEPTION 'missing DEV member profile create writer';
  END IF;
  IF NOT has_function_privilege('authenticated', writer, 'EXECUTE')
    OR has_function_privilege('anon', writer, 'EXECUTE')
    OR has_function_privilege('service_role', writer, 'EXECUTE')
  THEN
    RAISE EXCEPTION 'unsafe member profile writer grants';
  END IF;
  IF (SELECT prosecdef FROM pg_proc WHERE oid=writer) THEN
    RAISE EXCEPTION 'public member profile RPC must run as invoker';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p WHERE p.oid = internal_writer AND p.prosecdef
      AND array_to_string(p.proconfig, ',') LIKE '%search_path=%'
  ) THEN
    RAISE EXCEPTION 'private member profile writer must use a fixed definer search path';
  END IF;
  IF NOT has_function_privilege('authenticated', internal_writer, 'EXECUTE')
    OR has_function_privilege('anon', internal_writer, 'EXECUTE')
    OR has_function_privilege('service_role', internal_writer, 'EXECUTE')
  THEN
    RAISE EXCEPTION 'unsafe private member profile writer grants';
  END IF;
  IF has_table_privilege('authenticated', 'plp_domain.profiles', 'INSERT')
    OR has_table_privilege('authenticated', 'plp_domain.profiles', 'UPDATE')
    OR has_table_privilege('anon', 'plp_domain.profiles', 'SELECT')
  THEN
    RAISE EXCEPTION 'member profile base table is exposed';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM plp_app.member_profile_runtime_controls
    WHERE control_key='member_profile_create'
      AND profile_create_enabled=false
      AND admin_map_verified=false
  ) THEN
    RAISE EXCEPTION 'profile creation must default fail-closed';
  END IF;
END $preflight$;

DO $closed_claim$
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', 'user_sql_profile_create', 'role', 'authenticated')::text,
    true
  );
END $closed_claim$;
SET LOCAL ROLE authenticated;
DO $closed_writer$
DECLARE
  v_profile jsonb := jsonb_build_object('displayName','Should Not Persist');
BEGIN
  BEGIN
    PERFORM public.plp_create_member_profile_v1(v_profile);
    RAISE EXCEPTION 'disabled profile writer unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    IF SQLERRM <> 'profile_create_not_ready' THEN RAISE; END IF;
  END;
END $closed_writer$;
RESET ROLE;

DO $enable_synthetic_contract$
DECLARE v_admin_id text;
BEGIN
  SELECT access.admin_id INTO v_admin_id
  FROM plp_app.admin_access access
  WHERE access.status='active'
    AND (access.role='superadmin' OR 'member_review'=ANY(access.permissions))
  ORDER BY access.admin_id
  LIMIT 1;
  IF v_admin_id IS NULL THEN RAISE EXCEPTION 'missing admin reviewer fixture'; END IF;
  UPDATE plp_app.member_profile_runtime_controls
  SET profile_create_enabled=true, admin_map_verified=true, updated_at=now()
  WHERE control_key='member_profile_create';
  INSERT INTO plp_app.clerk_admin_access(clerk_user_id,admin_id,role,status,permissions)
  VALUES ('user_sql_profile_admin',v_admin_id,'admin','active',ARRAY['member_review'])
  ON CONFLICT (clerk_user_id,admin_id) DO UPDATE
    SET role=excluded.role,status=excluded.status,permissions=excluded.permissions;
END $enable_synthetic_contract$;

DO $claims$
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', 'user_sql_profile_create', 'role', 'authenticated')::text,
    true
  );
END $claims$;
SET LOCAL ROLE authenticated;

DO $create$
DECLARE
  v_profile jsonb := jsonb_build_object(
    'clerkUserId', 'user_sql_spoofed_identity',
    'displayName', 'Profile SQL Test',
    'plpUsername', 'sql.profile.test',
    'discordUsername', 'profile-test',
    'whatsappName', '081234567890',
    'ingameNickname', 'SQL Profile Test',
    'mobileLegendId', '12345678',
    'mlbbId', '12345678',
    'mlbbServer', '1234',
    'mlbbServerId', '1234',
    'mainRole', 'Roam',
    'secondaryRole', 'EXP',
    'currentRank', 'Mythic',
    'currentRankStars', 3,
    'usualPlayTime', 'Malam',
    'province', 'DKI Jakarta',
    'cityOrRegency', 'Jakarta Selatan',
    'district', 'Kebayoran Baru',
    'alreadyJoinedCommunityGroup', 'yes',
    'referralName', 'Pak Test',
    'reasonToJoin', 'Saya ingin ikut mabar rutin bersama komunitas PLP.',
    'cultureConsent', true,
    'notificationConsent', true,
    'registrationMode', 'solo',
    'allowNotifications', true,
    'avatar', 'https://images.example.test/avatar.png',
    'maritalStatus', 'married',
    'eligibilityAttested', true,
    'hasChildren', true,
    'discoverySource', 'friend'
  );
  v_result jsonb;
  v_profile_count integer;
BEGIN
  v_result := public.plp_create_member_profile_v1(v_profile);
  IF v_result->>'ok' IS DISTINCT FROM 'true'
    OR v_result->>'memberStatus' IS DISTINCT FROM 'pending_review'
    OR nullif(v_result->>'profileId', '') IS NULL
  THEN
    RAISE EXCEPTION 'unexpected member profile create response';
  END IF;

  SELECT count(*) INTO v_profile_count FROM public.plp_member_self_v1;
  IF v_profile_count <> 1
    OR NOT EXISTS (
      SELECT 1 FROM public.plp_member_self_v1
      WHERE clerk_user_id = auth.jwt()->>'sub'
        AND convex_id = v_result->>'profileId'
        AND member_status = 'pending_review'
        AND whatsapp_name = '081234567890'
        AND ingame_nickname = 'sql profile test'
        AND source_run_id IS NULL
    )
  THEN
    RAISE EXCEPTION 'owner profile readback or JWT-derived identity failed';
  END IF;

  BEGIN
    PERFORM public.plp_create_member_profile_v1(v_profile);
    RAISE EXCEPTION 'duplicate owner profile unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    IF SQLERRM <> 'profile_exists' THEN RAISE; END IF;
  END;

  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', 'user_sql_profile_duplicate_nickname', 'role', 'authenticated')::text,
    true
  );
  BEGIN
    PERFORM public.plp_create_member_profile_v1(v_profile);
    RAISE EXCEPTION 'duplicate nickname unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    IF SQLERRM <> 'nickname_taken' THEN RAISE; END IF;
  END;

  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', 'user_sql_profile_invalid_consent', 'role', 'authenticated')::text,
    true
  );
  BEGIN
    PERFORM public.plp_create_member_profile_v1(v_profile || jsonb_build_object('notificationConsent', false));
    RAISE EXCEPTION 'missing notification consent unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    IF SQLERRM <> 'notification_consent_required' THEN RAISE; END IF;
  END;

  IF EXISTS (
    SELECT 1 FROM public.plp_member_self_v1
    WHERE clerk_user_id = auth.jwt()->>'sub'
  ) THEN
    RAISE EXCEPTION 'invalid onboarding request created a member profile';
  END IF;
END $create$;

RESET ROLE;
DO $admin_claim$
DECLARE v_admin_clerk_id text;
BEGIN
  SELECT clerk_user_id INTO v_admin_clerk_id
  FROM plp_app.clerk_admin_access
  WHERE status = 'active' AND role IN ('admin', 'superadmin')
  ORDER BY clerk_user_id LIMIT 1;
  IF v_admin_clerk_id IS NULL THEN
    RAISE EXCEPTION 'missing admin-access fixture for profile-create test';
  END IF;
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', v_admin_clerk_id, 'role', 'authenticated')::text,
    true
  );
END $admin_claim$;
SET LOCAL ROLE authenticated;
DO $admin_guard$
DECLARE
  v_profile jsonb := jsonb_build_object(
    'displayName', 'Profile Admin Test', 'whatsappName', '081234567890',
    'ingameNickname', 'Admin Profile Test', 'mobileLegendId', '12345678',
    'mlbbId', '12345678', 'mlbbServerId', '1234', 'mainRole', 'Roam',
    'currentRank', 'Mythic', 'province', 'DKI Jakarta', 'cityOrRegency', 'Jakarta Selatan',
    'alreadyJoinedCommunityGroup', 'yes',
    'reasonToJoin', 'Saya ingin ikut mabar rutin bersama komunitas PLP.',
    'cultureConsent', true, 'notificationConsent', true, 'registrationMode', 'solo',
    'maritalStatus', 'married', 'eligibilityAttested', true
  );
BEGIN
  BEGIN
    PERFORM public.plp_create_member_profile_v1(v_profile);
    RAISE EXCEPTION 'admin profile creation unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    IF SQLERRM <> 'admin_profile_not_allowed' THEN RAISE; END IF;
  END;
END $admin_guard$;
RESET ROLE;

DO $side_effects$
DECLARE
  v_profile_id text;
  v_audit_count integer;
  v_notification_count integer;
  v_outbox_count integer;
BEGIN
  SELECT convex_id INTO v_profile_id
  FROM plp_domain.profiles WHERE clerk_user_id = 'user_sql_profile_create';
  IF v_profile_id IS NULL THEN RAISE EXCEPTION 'profile row missing after create'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM plp_domain.profiles
    WHERE convex_id = v_profile_id
      AND member_status = 'pending_review'
      AND whatsapp_reconciliation_state = 'WAITING_WHATSAPP_RECONCILIATION'
      AND submitted_at_ms IS NOT NULL
      AND notification_consent_at_ms IS NOT NULL
      AND eligibility_attested_at_ms IS NOT NULL
  ) THEN RAISE EXCEPTION 'pending review or reconciliation fields missing'; END IF;

  SELECT count(*) INTO v_audit_count
  FROM plp_domain.profile_verification_audit_logs
  WHERE profile_id = v_profile_id AND action = 'member_status_changed'
    AND after_status = 'pending_review';
  SELECT count(*) INTO v_notification_count
  FROM plp_app.member_review_notifications
  WHERE source_reference = v_profile_id AND dedupe_key LIKE 'member-pending-review:%';
  SELECT count(*) INTO v_outbox_count
  FROM plp_ops.hermes_worker_queue
  WHERE event_type = 'member_pending_review'
    AND dedupe_key LIKE 'member-pending-review:%'
    AND status = 'suppressed';
  IF v_audit_count <> 1 OR v_notification_count < 1 OR v_outbox_count <> 1 THEN
    RAISE EXCEPTION 'profile create audit/notification/outbox effects missing';
  END IF;
END $side_effects$;

ROLLBACK;
SELECT 'PLP DEV member profile create contract passed' AS result;
