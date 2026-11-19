-- Live application tables are separate from the immutable migration archive.
-- No source credential/session import or production cutover occurs here.
BEGIN;
CREATE SCHEMA plp_app;
REVOKE ALL ON SCHEMA plp_app FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA plp_app TO service_role;

CREATE TABLE plp_app.admins (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  username text UNIQUE NOT NULL CHECK(username = lower(btrim(username)) AND length(username) >= 3),
  password_hash text NOT NULL CHECK(password_hash ~ '^[a-f0-9]{64}$'),
  salt text NOT NULL,
  iterations integer NOT NULL CHECK(iterations BETWEEN 1 AND 1000000),
  label text NOT NULL,
  created_at_ms bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  last_login_at_ms bigint
);
CREATE TABLE plp_app.admin_access (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  admin_id text UNIQUE NOT NULL REFERENCES plp_app.admins(id),
  role text NOT NULL CHECK(role IN ('admin','superadmin')),
  status text NOT NULL CHECK(status IN ('pending','active','disabled')),
  permissions text[] NOT NULL DEFAULT '{}',
  created_at_ms bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  updated_at_ms bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint
);
CREATE TABLE plp_app.admin_sessions (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  token_hash text UNIQUE NOT NULL CHECK(token_hash ~ '^[a-f0-9]{64}$'),
  admin_id text NOT NULL REFERENCES plp_app.admins(id),
  expires_at_ms bigint NOT NULL,
  created_at_ms bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint
);
CREATE INDEX ON plp_app.admin_sessions(admin_id);
CREATE TABLE plp_app.admin_login_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL,
  admin_id text REFERENCES plp_app.admins(id),
  credential_hash text,
  success boolean NOT NULL DEFAULT false,
  finalized boolean NOT NULL DEFAULT false,
  attempted_at_ms bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint
);
CREATE INDEX ON plp_app.admin_login_attempts(username,attempted_at_ms DESC);

ALTER TABLE plp_app.admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_app.admin_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_app.admin_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_app.admin_login_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA plp_app FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA plp_app TO service_role;

CREATE FUNCTION public.plp_admin_login_begin_v1(p_username text) RETURNS jsonb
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
  SELECT * INTO a FROM plp_app.admins WHERE username=normalized;
  INSERT INTO plp_app.admin_login_attempts(username,admin_id,credential_hash)
    VALUES(normalized,a.id,a.password_hash) RETURNING id INTO attempt_id;
  -- Server-only RPC. Unknown usernames still perform the same costly hash.
  RETURN jsonb_build_object('kind','challenge','attemptId',attempt_id,
    'salt',coalesce(a.salt,'00000000000000000000000000000000'),
    'iterations',coalesce(a.iterations,600000));
END $$;

CREATE FUNCTION public.plp_admin_login_finish_v1(p_attempt_id uuid, p_candidate text, p_token text) RETURNS jsonb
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
  UPDATE plp_app.admin_login_attempts SET finalized=true WHERE id=attempt.id;
  SELECT * INTO a FROM plp_app.admins WHERE id=attempt.admin_id FOR UPDATE;
  IF NOT FOUND OR a.password_hash IS DISTINCT FROM p_candidate
    OR a.password_hash IS DISTINCT FROM attempt.credential_hash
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

CREATE FUNCTION public.plp_admin_session_v1(p_token text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'admin',jsonb_build_object('_id',a.id,'username',a.username,'label',a.label),
    'access',jsonb_build_object('role',x.role,'status',x.status,'permissions',x.permissions))
  FROM plp_app.admin_sessions s JOIN plp_app.admins a ON a.id=s.admin_id
    JOIN plp_app.admin_access x ON x.admin_id=a.id
  WHERE length(p_token)=64 AND s.token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex')
    AND s.expires_at_ms > extract(epoch FROM statement_timestamp())*1000
    AND x.status='active' AND x.role IN ('admin','superadmin')
$$;

CREATE FUNCTION public.plp_admin_logout_v1(p_token text) RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  DELETE FROM plp_app.admin_sessions WHERE token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex')
$$;

REVOKE ALL ON FUNCTION public.plp_admin_login_begin_v1(text),
  public.plp_admin_login_finish_v1(uuid,text,text),public.plp_admin_session_v1(text),
  public.plp_admin_logout_v1(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.plp_admin_login_begin_v1(text),
  public.plp_admin_login_finish_v1(uuid,text,text),public.plp_admin_session_v1(text),
  public.plp_admin_logout_v1(text) TO service_role;
COMMIT;
