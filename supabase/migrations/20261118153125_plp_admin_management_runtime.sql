BEGIN;
CREATE TABLE plp_app.admin_invites (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  code_hash text UNIQUE NOT NULL CHECK(code_hash ~ '^[a-f0-9]{64}$'),
  status text NOT NULL CHECK(status IN ('active','used','expired','revoked')),
  permissions text[] NOT NULL,
  created_by_admin_id text NOT NULL,
  created_at_ms bigint NOT NULL,
  expires_at_ms bigint NOT NULL,
  used_at_ms bigint,
  used_by_admin_id text,
  revoked_at_ms bigint
);
CREATE TABLE plp_app.admin_audit_logs (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  action text NOT NULL,
  actor_admin_id text NOT NULL,
  target_admin_id text,
  invite_id text,
  metadata jsonb NOT NULL DEFAULT '{}',
  created_at_ms bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp())*1000)::bigint
);
CREATE INDEX ON plp_app.admin_audit_logs(created_at_ms DESC);
ALTER TABLE plp_app.admin_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_app.admin_audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON plp_app.admin_invites,plp_app.admin_audit_logs FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON plp_app.admin_invites,plp_app.admin_audit_logs TO service_role;

CREATE FUNCTION public.plp_admin_command_v1(p_operation text,p_args jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE session jsonb; actor text; target text; access_row plp_app.admin_access;
  invite plp_app.admin_invites; account plp_app.admins; result jsonb;
  now_ms bigint := (extract(epoch FROM clock_timestamp())*1000)::bigint;
  permissions text[]; normalized text; label text; action text;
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
    normalized := lower(btrim(p_args->>'username')); label := btrim(p_args->>'displayName');
    IF length(normalized)<3 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Username minimal 3 karakter.'; END IF;
    IF length(label) NOT BETWEEN 1 AND 80 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Nama tampilan wajib diisi (maksimal 80 karakter).'; END IF;
    IF EXISTS(SELECT 1 FROM plp_app.admins WHERE username=normalized AND id<>actor) THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Username sudah dipakai.'; END IF;
    SELECT * INTO account FROM plp_app.admins WHERE id=actor;
    UPDATE plp_app.admins SET username=normalized,label=label WHERE id=actor;
    INSERT INTO plp_app.admin_audit_logs(action,actor_admin_id,metadata) VALUES('admin_profile_updated',actor,jsonb_build_object('usernameChanged',account.username<>normalized,'displayNameChanged',account.label<>label));
    RETURN jsonb_build_object('updated',true,'username',normalized,'displayName',label);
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
    SELECT ARRAY(SELECT jsonb_array_elements_text(p_args->'permissions')) INTO permissions;
    IF 'admin_management'=ANY(permissions) THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Capability tidak valid.'; END IF;
    INSERT INTO plp_app.admin_invites(code_hash,status,permissions,created_by_admin_id,created_at_ms,expires_at_ms)
      VALUES(p_args->>'codeHash','active',permissions,actor,now_ms,(p_args->>'expiresAt')::bigint) RETURNING * INTO invite;
    INSERT INTO plp_app.admin_audit_logs(action,actor_admin_id,invite_id,metadata) VALUES('admin_invite_created',actor,invite.id,jsonb_build_object('permissions',permissions,'expiresAt',invite.expires_at_ms));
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
    DELETE FROM plp_app.admin_login_attempts WHERE admin_id=target;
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
    result := '{"activated":true}'; action := 'admin_activated';
  ELSIF p_operation='disableAdmin' THEN
    IF access_row.status='disabled' THEN RETURN '{"disabled":false}'::jsonb; END IF;
    IF access_row.admin_id=actor THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Tidak dapat menonaktifkan akun superadmin sendiri.'; END IF;
    IF access_row.role='superadmin' AND (SELECT count(*) FROM plp_app.admin_access WHERE role='superadmin' AND status='active')<=1 THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Tidak dapat menonaktifkan superadmin terakhir.'; END IF;
    UPDATE plp_app.admin_access SET status='disabled',updated_at_ms=now_ms WHERE id=access_row.id;
    result := '{"disabled":true}'; action := 'admin_disabled';
  ELSIF p_operation IN ('grantPermission','revokePermission') THEN
    IF access_row.role='superadmin' THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Tidak dapat mengubah izin superadmin.'; END IF;
    IF p_operation='grantPermission' THEN
      IF p_args->>'capability'='admin_management' THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Capability tidak valid.'; END IF;
      IF p_args->>'capability'=ANY(access_row.permissions) THEN RETURN '{"granted":false}'::jsonb; END IF;
      UPDATE plp_app.admin_access SET permissions=array_append(permissions,p_args->>'capability'),updated_at_ms=now_ms WHERE id=access_row.id;
      result := '{"granted":true}'; action := 'admin_permission_granted';
    ELSE
      IF NOT (p_args->>'capability'=ANY(access_row.permissions)) THEN RETURN '{"revoked":false}'::jsonb; END IF;
      UPDATE plp_app.admin_access SET permissions=array_remove(permissions,p_args->>'capability'),updated_at_ms=now_ms WHERE id=access_row.id;
      result := '{"revoked":true}'; action := 'admin_permission_revoked';
    END IF;
  ELSE RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Unknown admin operation';
  END IF;
  INSERT INTO plp_app.admin_audit_logs(action,actor_admin_id,target_admin_id,metadata) VALUES(action,actor,access_row.admin_id,jsonb_build_object('accessId',access_row.id,'capability',p_args->>'capability'));
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.plp_admin_command_v1(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.plp_admin_command_v1(text,jsonb) TO service_role;
COMMIT;
