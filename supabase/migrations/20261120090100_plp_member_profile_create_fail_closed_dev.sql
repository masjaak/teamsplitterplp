BEGIN;

ALTER TABLE plp_app.clerk_admin_access
  DROP CONSTRAINT IF EXISTS clerk_admin_access_admin_id_fkey;

INSERT INTO plp_app.clerk_admin_access(
  clerk_user_id, admin_id, role, status, permissions, source_run_id, refreshed_at
)
SELECT
  source.payload->>'clerkUserId', source.payload->>'adminId',
  source.payload->>'role', source.payload->>'status',
  CASE WHEN jsonb_typeof(source.payload->'permissions') = 'array'
    THEN ARRAY(SELECT jsonb_array_elements_text(source.payload->'permissions'))
    ELSE '{}'::text[]
  END,
  source.source_run_id, now()
FROM plp_runtime.compat_documents source
WHERE source.collection_name = 'adminAccess'
  AND nullif(source.payload->>'clerkUserId', '') IS NOT NULL
  AND nullif(source.payload->>'adminId', '') IS NOT NULL
  AND nullif(source.payload->>'role', '') IS NOT NULL
  AND nullif(source.payload->>'status', '') IS NOT NULL
ON CONFLICT (clerk_user_id, admin_id) DO UPDATE
SET role=excluded.role, status=excluded.status, permissions=excluded.permissions,
    source_run_id=excluded.source_run_id, refreshed_at=excluded.refreshed_at;

CREATE TABLE IF NOT EXISTS plp_app.member_profile_runtime_controls (
  control_key text PRIMARY KEY CHECK (control_key='member_profile_create'),
  profile_create_enabled boolean NOT NULL DEFAULT false,
  admin_map_verified boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE plp_app.member_profile_runtime_controls ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_app.member_profile_runtime_controls FORCE ROW LEVEL SECURITY;
REVOKE ALL ON plp_app.member_profile_runtime_controls FROM PUBLIC, anon, authenticated, service_role;
INSERT INTO plp_app.member_profile_runtime_controls(control_key)
VALUES ('member_profile_create')
ON CONFLICT (control_key) DO NOTHING;

DO $patch_function$
DECLARE
  v_function regprocedure := to_regprocedure('public.plp_create_member_profile_v1(jsonb)');
  v_definition text;
  v_old text := E'  IF p_profile IS NULL OR jsonb_typeof(p_profile) IS DISTINCT FROM ''object''\n     OR pg_catalog.octet_length(p_profile::text) > 65536 THEN';
  v_new text := E'  IF NOT EXISTS (\n    SELECT 1 FROM plp_app.member_profile_runtime_controls\n    WHERE control_key=''member_profile_create''\n      AND profile_create_enabled AND admin_map_verified\n  ) THEN\n    RAISE EXCEPTION USING ERRCODE=''P0001'', MESSAGE=''profile_create_not_ready'';\n  END IF;\n  IF p_profile IS NULL OR jsonb_typeof(p_profile) IS DISTINCT FROM ''object''\n     OR pg_catalog.octet_length(p_profile::text) > 65536 THEN';
BEGIN
  IF v_function IS NULL THEN RAISE EXCEPTION 'PLP member profile create function is missing'; END IF;
  v_definition := pg_get_functiondef(v_function);
  IF strpos(v_definition, v_old)=0 THEN
    RAISE EXCEPTION 'profile create payload guard did not match the expected implementation';
  END IF;
  EXECUTE replace(v_definition, v_old, v_new);
END $patch_function$;

DO $verify$
BEGIN
  IF pg_get_functiondef(to_regprocedure('public.plp_create_member_profile_v1(jsonb)'))
      NOT LIKE '%profile_create_not_ready%' THEN
    RAISE EXCEPTION 'profile creation is not fail-closed by runtime controls';
  END IF;
  IF (SELECT profile_create_enabled OR admin_map_verified
      FROM plp_app.member_profile_runtime_controls
      WHERE control_key='member_profile_create') THEN
    RAISE EXCEPTION 'profile create control must default off';
  END IF;
END $verify$;

COMMIT;
