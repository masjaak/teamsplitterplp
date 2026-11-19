-- Credential snapshots use irreversible revision markers; finalized records retain only rate-limit history.
BEGIN;
UPDATE plp_app.admin_login_attempts SET credential_hash=NULL,finalized=true;
CREATE OR REPLACE FUNCTION public.plp_admin_login_begin_v1(p_username text) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE normalized text := lower(btrim(p_username)); a plp_app.admins;
  attempt_id uuid; failure_count integer; oldest bigint;
  now_ms bigint := (extract(epoch FROM clock_timestamp()) * 1000)::bigint;
BEGIN
  IF normalized IS NULL OR length(normalized) NOT BETWEEN 1 AND 128 THEN
    RAISE EXCEPTION 'Invalid login input';
  END IF;
  -- Reservations count immediately; concurrent requests cannot outrun PBKDF2.
  PERFORM pg_advisory_xact_lock(hashtextextended('plp-admin-login:' || normalized, 0));
  SELECT count(*), min(attempted_at_ms) INTO failure_count, oldest
    FROM plp_app.admin_login_attempts
    WHERE username=normalized AND NOT success AND attempted_at_ms > now_ms-300000;
  IF failure_count >= 10 THEN
    RETURN jsonb_build_object('kind','rate_limited','retryAfterMs',greatest(1,oldest+300000-now_ms));
  END IF;
  UPDATE plp_app.admin_login_attempts SET credential_hash=NULL WHERE username=normalized AND (finalized OR attempted_at_ms<=now_ms-300000);
  SELECT * INTO a FROM plp_app.admins WHERE username=normalized;
  INSERT INTO plp_app.admin_login_attempts(username,admin_id,credential_hash)
    VALUES(normalized,a.id,encode(sha256(convert_to(a.password_hash,'UTF8')),'hex')) RETURNING id INTO attempt_id;
  -- Server-only RPC. Unknown usernames still perform the same costly hash.
  RETURN jsonb_build_object('kind','challenge','attemptId',attempt_id,
    'salt',coalesce(a.salt,'00000000000000000000000000000000'),
    'iterations',coalesce(a.iterations,600000));
END $$;
CREATE OR REPLACE FUNCTION public.plp_admin_login_finish_v1(p_attempt_id uuid, p_candidate text, p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE attempt plp_app.admin_login_attempts; a plp_app.admins;
  now_ms bigint := (extract(epoch FROM clock_timestamp()) * 1000)::bigint;
  expires_ms bigint := now_ms+43200000;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Invalid session token';
  END IF;
  SELECT * INTO attempt FROM plp_app.admin_login_attempts WHERE id=p_attempt_id FOR UPDATE;
  IF NOT FOUND OR attempt.finalized OR attempt.attempted_at_ms <= now_ms-300000 THEN
    RETURN jsonb_build_object('kind','invalid');
  END IF;
  UPDATE plp_app.admin_login_attempts SET finalized=true,credential_hash=NULL WHERE id=attempt.id;
  SELECT * INTO a FROM plp_app.admins WHERE id=attempt.admin_id FOR UPDATE;
  IF NOT FOUND OR a.password_hash IS DISTINCT FROM p_candidate
    OR encode(sha256(convert_to(a.password_hash,'UTF8')),'hex') IS DISTINCT FROM attempt.credential_hash
    OR NOT EXISTS(SELECT 1 FROM plp_app.admin_access WHERE admin_id=a.id
      AND status='active' AND role IN ('admin','superadmin')) THEN
    -- Return, rather than raise: failed-attempt evidence must commit.
    RETURN jsonb_build_object('kind','invalid');
  END IF;
  INSERT INTO plp_app.admin_sessions(token_hash,admin_id,expires_at_ms)
    VALUES(encode(sha256(convert_to(p_token,'UTF8')),'hex'),a.id,expires_ms);
  UPDATE plp_app.admin_login_attempts SET success=true WHERE id=attempt.id;
  UPDATE plp_app.admins SET last_login_at_ms=now_ms WHERE id=a.id;
  RETURN jsonb_build_object('kind','authenticated','expiresAt',expires_ms,'label',a.label);
END $$;
CREATE OR REPLACE FUNCTION public.plp_admin_command_v1(p_operation text,p_args jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE session jsonb; actor text; target text; access_row plp_app.admin_access;
  invite plp_app.admin_invites; account plp_app.admins; result jsonb;
  now_ms bigint := (extract(epoch FROM clock_timestamp())*1000)::bigint;
  desired_permissions text[]; normalized text; desired_label text; audit_action text;
BEGIN
  -- Management cardinality is small; serialize invariant changes and invite use.
  PERFORM pg_advisory_xact_lock(hashtextextended('plp-admin-management',0));
  IF p_operation='_registerInvite' THEN
    SELECT * INTO invite FROM plp_app.admin_invites WHERE code_hash=p_args->>'codeHash' FOR UPDATE;
    IF NOT FOUND OR invite.status<>'active' THEN RETURN jsonb_build_object('kind','invalid_invite'); END IF;
    IF invite.expires_at_ms<=now_ms THEN
      UPDATE plp_app.admin_invites SET status='expired' WHERE id=invite.id;
      RETURN jsonb_build_object('kind','invalid_invite');
    END IF;
    normalized := lower(btrim(p_args->>'username'));
    IF length(normalized)<3 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Username minimal 3 karakter.'; END IF;
    IF EXISTS(SELECT 1 FROM plp_app.admins WHERE username=normalized) THEN RETURN jsonb_build_object('kind','username_taken'); END IF;
    INSERT INTO plp_app.admins(username,password_hash,salt,iterations,label)
      VALUES(normalized,p_args->>'passwordHash',p_args->>'salt',(p_args->>'iterations')::integer,coalesce(nullif(btrim(p_args->>'label'),''),normalized)) RETURNING * INTO account;
    INSERT INTO plp_app.admin_access(admin_id,role,status,permissions) VALUES(account.id,'admin','active',invite.permissions);
    UPDATE plp_app.admin_invites SET status='used',used_at_ms=now_ms,used_by_admin_id=account.id WHERE id=invite.id;
    INSERT INTO plp_app.admin_audit_logs(action,actor_admin_id,target_admin_id,invite_id,metadata)
      VALUES('admin_registered_via_invite',invite.created_by_admin_id,account.id,invite.id,jsonb_build_object('permissions',invite.permissions));
    RETURN jsonb_build_object('kind','created','username',normalized);
  END IF;
  session := public.plp_admin_session_v1(p_args->>'adminToken');
  IF session IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='ADMIN_SESSION_INVALID'; END IF;
  actor := session->'admin'->>'_id';

  IF p_operation='_getPassword' THEN
    SELECT * INTO account FROM plp_app.admins WHERE id=actor;
    RETURN jsonb_build_object('passwordHash',account.password_hash,'salt',account.salt,'iterations',account.iterations);
  ELSIF p_operation='_changePassword' THEN
    SELECT * INTO account FROM plp_app.admins WHERE id=actor FOR UPDATE;
    IF account.password_hash IS DISTINCT FROM p_args->>'currentHash' THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Password saat ini salah.';
    END IF;
    UPDATE plp_app.admins SET password_hash=p_args->>'passwordHash',salt=p_args->>'salt',iterations=600000 WHERE id=actor;
    DELETE FROM plp_app.admin_sessions WHERE admin_id=actor AND token_hash<>encode(sha256(convert_to(p_args->>'adminToken','UTF8')),'hex');
    INSERT INTO plp_app.admin_audit_logs(action,actor_admin_id,metadata) VALUES('admin_password_changed',actor,'{"sessionPolicy":"other_sessions_invalidated"}');
    RETURN '{"changed":true,"invalidatedOtherSessions":true}'::jsonb;
  ELSIF p_operation='updateMyAdminProfile' THEN
    normalized := lower(btrim(p_args->>'username')); desired_label := btrim(p_args->>'displayName');
    IF length(normalized)<3 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Username minimal 3 karakter.'; END IF;
    IF length(desired_label) NOT BETWEEN 1 AND 80 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Nama tampilan wajib diisi (maksimal 80 karakter).'; END IF;
    IF EXISTS(SELECT 1 FROM plp_app.admins WHERE username=normalized AND id<>actor) THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Username sudah dipakai.'; END IF;
    SELECT * INTO account FROM plp_app.admins WHERE id=actor;
    UPDATE plp_app.admins SET username=normalized,label=desired_label WHERE id=actor;
    INSERT INTO plp_app.admin_audit_logs(action,actor_admin_id,metadata) VALUES('admin_profile_updated',actor,jsonb_build_object('usernameChanged',account.username<>normalized,'displayNameChanged',account.label<>desired_label));
    RETURN jsonb_build_object('updated',true,'username',normalized,'displayName',desired_label);
  END IF;

  IF session->'access'->>'role'<>'superadmin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='ADMIN_RBAC_FORBIDDEN'; END IF;
  IF p_operation='listAdmins' THEN
    SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('_id',id,'username',username,'label',label,'createdAt',created_at_ms,'lastLoginAt',last_login_at_ms)) ORDER BY username),'[]') INTO result FROM plp_app.admins;
    RETURN result;
  ELSIF p_operation='listAdminAccess' THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('_id',a.id,'adminId',a.id,'accessId',x.id,'username',a.username,'label',a.label,'lastLoginAt',a.last_login_at_ms,
      'role',x.role,'status',coalesce(x.status,'unconfigured'),'permissions',coalesce(x.permissions,'{}'),'createdAt',coalesce(x.created_at_ms,a.created_at_ms),'updatedAt',coalesce(x.updated_at_ms,a.created_at_ms)) ORDER BY a.username),'[]')
      INTO result FROM plp_app.admins a LEFT JOIN plp_app.admin_access x ON x.admin_id=a.id;
    RETURN result;
  ELSIF p_operation='listAdminInvites' THEN
    SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('_id',id,'status',CASE WHEN status='active' AND expires_at_ms<=now_ms THEN 'expired' ELSE status END,
      'permissions',permissions,'createdAt',created_at_ms,'expiresAt',expires_at_ms,'usedAt',used_at_ms,'revokedAt',revoked_at_ms)) ORDER BY created_at_ms DESC),'[]') INTO result FROM plp_app.admin_invites;
    RETURN result;
  ELSIF p_operation='_createInvite' THEN
    SELECT ARRAY(SELECT jsonb_array_elements_text(p_args->'permissions')) INTO desired_permissions;
    IF 'admin_management'=ANY(desired_permissions) THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Capability tidak valid.'; END IF;
    INSERT INTO plp_app.admin_invites(code_hash,status,permissions,created_by_admin_id,created_at_ms,expires_at_ms)
      VALUES(p_args->>'codeHash','active',desired_permissions,actor,now_ms,(p_args->>'expiresAt')::bigint) RETURNING * INTO invite;
    INSERT INTO plp_app.admin_audit_logs(action,actor_admin_id,invite_id,metadata) VALUES('admin_invite_created',actor,invite.id,jsonb_build_object('permissions',desired_permissions,'expiresAt',invite.expires_at_ms));
    RETURN jsonb_build_object('created',true);
  ELSIF p_operation='revokeAdminInvite' THEN
    SELECT * INTO invite FROM plp_app.admin_invites WHERE id=p_args->>'inviteId' FOR UPDATE;
    IF NOT FOUND OR invite.status<>'active' THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Undangan sudah tidak aktif.'; END IF;
    IF invite.expires_at_ms<=now_ms THEN
      UPDATE plp_app.admin_invites SET status='expired' WHERE id=invite.id;
      RETURN '{"revoked":false,"expired":true}'::jsonb;
    END IF;
    UPDATE plp_app.admin_invites SET status='revoked',revoked_at_ms=now_ms WHERE id=invite.id;
    INSERT INTO plp_app.admin_audit_logs(action,actor_admin_id,invite_id) VALUES('admin_invite_revoked',actor,invite.id);
    RETURN '{"revoked":true,"expired":false}'::jsonb;
  ELSIF p_operation='deleteAdmin' THEN
    target := p_args->>'id';
    IF target=actor THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Tidak dapat menghapus akun superadmin sendiri.'; END IF;
    IF NOT EXISTS(SELECT 1 FROM plp_app.admins WHERE id=target) THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Akun admin tidak ditemukan.'; END IF;
    IF EXISTS(SELECT 1 FROM plp_app.admin_access WHERE admin_id=target AND role='superadmin') AND (SELECT count(*) FROM plp_app.admin_access WHERE role='superadmin' AND status='active')<=1 THEN
      RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Tidak dapat menghapus superadmin terakhir.';
    END IF;
    INSERT INTO plp_app.admin_audit_logs(action,actor_admin_id,target_admin_id) VALUES('admin_deleted',actor,target);
    UPDATE plp_app.admin_login_attempts SET admin_id=NULL,credential_hash=NULL,finalized=true WHERE admin_id=target;
    DELETE FROM plp_app.admin_sessions WHERE admin_id=target;
    DELETE FROM plp_app.admin_access WHERE admin_id=target;
    DELETE FROM plp_app.admins WHERE id=target;
    RETURN '{"deleted":true}'::jsonb;
  END IF;

  SELECT * INTO access_row FROM plp_app.admin_access WHERE id=p_args->>'accessId' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Admin access tidak ditemukan.'; END IF;
  IF p_operation='activateAdmin' THEN
    IF access_row.status='active' THEN RETURN '{"activated":false}'::jsonb; END IF;
    IF access_row.role='superadmin' AND access_row.status<>'pending' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Tidak dapat mengubah status superadmin.'; END IF;
    UPDATE plp_app.admin_access SET status='active',updated_at_ms=now_ms WHERE id=access_row.id;
    result := '{"activated":true}'; audit_action := 'admin_activated';
  ELSIF p_operation='disableAdmin' THEN
    IF access_row.status='disabled' THEN RETURN '{"disabled":false}'::jsonb; END IF;
    IF access_row.admin_id=actor THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Tidak dapat menonaktifkan akun superadmin sendiri.'; END IF;
    IF access_row.role='superadmin' AND (SELECT count(*) FROM plp_app.admin_access WHERE role='superadmin' AND status='active')<=1 THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Tidak dapat menonaktifkan superadmin terakhir.'; END IF;
    UPDATE plp_app.admin_access SET status='disabled',updated_at_ms=now_ms WHERE id=access_row.id;
    result := '{"disabled":true}'; audit_action := 'admin_disabled';
  ELSIF p_operation IN ('grantPermission','revokePermission') THEN
    IF access_row.role='superadmin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Tidak dapat mengubah izin superadmin.'; END IF;
    IF p_operation='grantPermission' THEN
      IF p_args->>'capability'='admin_management' THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Capability tidak valid.'; END IF;
      IF p_args->>'capability'=ANY(access_row.permissions) THEN RETURN '{"granted":false}'::jsonb; END IF;
      UPDATE plp_app.admin_access SET permissions=array_append(permissions,p_args->>'capability'),updated_at_ms=now_ms WHERE id=access_row.id;
      result := '{"granted":true}'; audit_action := 'admin_permission_granted';
    ELSE
      IF NOT (p_args->>'capability'=ANY(access_row.permissions)) THEN RETURN '{"revoked":false}'::jsonb; END IF;
      UPDATE plp_app.admin_access SET permissions=array_remove(permissions,p_args->>'capability'),updated_at_ms=now_ms WHERE id=access_row.id;
      result := '{"revoked":true}'; audit_action := 'admin_permission_revoked';
    END IF;
  ELSE RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Unknown admin operation';
  END IF;
  INSERT INTO plp_app.admin_audit_logs(action,actor_admin_id,target_admin_id,metadata) VALUES(audit_action,actor,access_row.admin_id,jsonb_build_object('accessId',access_row.id,'capability',p_args->>'capability'));
  RETURN result;
END $$;
COMMIT;
