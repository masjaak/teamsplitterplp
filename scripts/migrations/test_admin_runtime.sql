-- Run against isolated DEV only. Fixtures and every state change roll back.
BEGIN;
DO $test$
DECLARE attempt jsonb; result jsonb; a jsonb; i integer; invite jsonb;
  fixture_id text := 'migration-test-admin';
  fixture_token text := repeat('e', 64);
BEGIN
  IF EXISTS (SELECT 1 FROM plp_app.admins WHERE id = fixture_id) THEN
    RAISE EXCEPTION 'Fixture collision';
  END IF;
  INSERT INTO plp_app.admins(id,username,password_hash,salt,iterations,label)
    VALUES(fixture_id,'migration-test-admin',repeat('a',64),repeat('b',32),600000,'Migration fixture');
  INSERT INTO plp_app.admin_access(id,admin_id,role,status,permissions)
    VALUES('migration-test-access',fixture_id,'admin','active',ARRAY['member_review']);

  -- absent -> reserved -> rejected: a failed hash must retain its attempt.
  attempt := public.plp_admin_login_begin_v1(' MIGRATION-TEST-ADMIN ');
  ASSERT attempt->>'kind' = 'challenge', 'Normalized username must resolve';
  result := public.plp_admin_login_finish_v1((attempt->>'attemptId')::uuid, repeat('c',64), fixture_token);
  ASSERT result->>'kind' = 'invalid', 'Wrong password must fail';
  ASSERT NOT EXISTS(SELECT 1 FROM plp_app.admin_login_attempts WHERE finalized AND credential_hash IS NOT NULL), 'Finalized attempts must not retain credential copies';
  ASSERT (SELECT count(*) = 1 FROM plp_app.admin_login_attempts WHERE username='migration-test-admin' AND NOT success);

  -- reserved -> authenticated -> revoked; finish is single use.
  attempt := public.plp_admin_login_begin_v1('migration-test-admin');
  result := public.plp_admin_login_finish_v1((attempt->>'attemptId')::uuid, repeat('a',64), fixture_token);
  ASSERT result->>'kind' = 'authenticated';
  ASSERT NOT EXISTS(SELECT 1 FROM plp_app.admin_sessions WHERE token_hash=fixture_token), 'Never store bearer token';
  a := public.plp_admin_session_v1(fixture_token);
  ASSERT a->'admin'->>'_id' = fixture_id;
  ASSERT a->'access'->'permissions' = '["member_review"]'::jsonb;
  ASSERT NOT (a->'admin' ? 'passwordHash'), 'Credentials cannot escape safe projection';
  ASSERT public.plp_admin_session_v1('some-other-invalid-token') IS NULL;
  result := public.plp_admin_login_finish_v1((attempt->>'attemptId')::uuid, repeat('a',64), fixture_token);
  ASSERT result->>'kind' = 'invalid', 'Cannot replay login challenge';

  -- Account mutations enforce capabilities, ownership, and audited transitions.
  BEGIN
    PERFORM public.plp_admin_command_v1('listAdmins',jsonb_build_object('adminToken',fixture_token));
    RAISE EXCEPTION 'Ordinary admin admitted to management';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  UPDATE plp_app.admin_access SET role='superadmin' WHERE admin_id=fixture_id;
  ASSERT jsonb_array_length(public.plp_admin_command_v1('listAdmins',jsonb_build_object('adminToken',fixture_token))) >= 1;
  result := public.plp_admin_command_v1('updateMyAdminProfile',jsonb_build_object('adminToken',fixture_token,'username','migration-test-renamed','displayName','Changed fixture'));
  ASSERT result->>'username' = 'migration-test-renamed';
  ASSERT (public.plp_admin_session_v1(fixture_token)->'admin'->>'label') = 'Changed fixture';
  invite := public.plp_admin_command_v1('_createInvite',jsonb_build_object('adminToken',fixture_token,'codeHash',repeat('f',64),'permissions',jsonb_build_array('member_review'),'expiresAt',(extract(epoch FROM clock_timestamp())*1000)::bigint+86400000));
  result := public.plp_admin_command_v1('_registerInvite',jsonb_build_object('codeHash',repeat('f',64),'username','migration-test-invited','label','Invited fixture','passwordHash',repeat('a',64),'salt',repeat('b',32),'iterations',600000));
  ASSERT result->>'kind' = 'created';
  result := public.plp_admin_command_v1('_registerInvite',jsonb_build_object('codeHash',repeat('f',64),'username','migration-test-replay','label','Replay','passwordHash',repeat('a',64),'salt',repeat('b',32),'iterations',600000));
  ASSERT result->>'kind' = 'invalid_invite';
  ASSERT EXISTS(SELECT 1 FROM plp_app.admin_audit_logs WHERE action='admin_registered_via_invite');
  INSERT INTO plp_app.admin_login_attempts(username,admin_id) SELECT username,id FROM plp_app.admins WHERE username='migration-test-invited';
  PERFORM public.plp_admin_command_v1('deleteAdmin',jsonb_build_object('adminToken',fixture_token,'id',(SELECT id FROM plp_app.admins WHERE username='migration-test-invited')));
  ASSERT EXISTS(SELECT 1 FROM plp_app.admin_login_attempts WHERE username='migration-test-invited' AND admin_id IS NULL), 'Deletion must preserve rate-limit evidence';
  BEGIN
    PERFORM public.plp_admin_command_v1('deleteAdmin',jsonb_build_object('adminToken',fixture_token,'id',fixture_id));
    RAISE EXCEPTION 'Self deletion allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  UPDATE plp_app.admins SET username='migration-test-admin' WHERE id=fixture_id;
  UPDATE plp_app.admin_access SET role='admin' WHERE admin_id=fixture_id;

  UPDATE plp_app.admin_access SET status='disabled' WHERE admin_id=fixture_id;
  ASSERT public.plp_admin_session_v1(fixture_token) IS NULL, 'Revocation must be immediate';
  UPDATE plp_app.admin_access SET status='active' WHERE admin_id=fixture_id;
  UPDATE plp_app.admin_sessions SET expires_at_ms=0 WHERE admin_id=fixture_id;
  ASSERT public.plp_admin_session_v1(fixture_token) IS NULL, 'Expired session must fail';

  -- A password change while PBKDF2 runs invalidates the reserved challenge.
  attempt := public.plp_admin_login_begin_v1('migration-test-admin');
  UPDATE plp_app.admins SET password_hash=repeat('d',64) WHERE id=fixture_id;
  result := public.plp_admin_login_finish_v1((attempt->>'attemptId')::uuid, repeat('a',64), fixture_token);
  ASSERT result->>'kind' = 'invalid', 'Stale credential must fail';
  FOR i IN 1..10 LOOP
    attempt := public.plp_admin_login_begin_v1('migration-test-unknown');
    ASSERT attempt->>'kind' = 'challenge';
  END LOOP;
  attempt := public.plp_admin_login_begin_v1('migration-test-unknown');
  ASSERT attempt->>'kind' = 'rate_limited', 'Reservations must count before hash completion';
  ASSERT (attempt->>'retryAfterMs')::bigint > 0;

  ASSERT NOT has_schema_privilege('anon','plp_app','USAGE');
  ASSERT NOT has_schema_privilege('authenticated','plp_app','USAGE');
  ASSERT NOT has_table_privilege('anon','plp_app.admins','SELECT');
  ASSERT NOT has_table_privilege('authenticated','plp_app.admin_sessions','SELECT');
  ASSERT NOT has_function_privilege('anon','public.plp_admin_login_begin_v1(text)','EXECUTE');
  ASSERT NOT has_function_privilege('authenticated','public.plp_admin_login_finish_v1(uuid,text,text)','EXECUTE');
  ASSERT has_function_privilege('service_role','public.plp_admin_session_v1(text)','EXECUTE');
END $test$;
ROLLBACK;
