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

DO $patch_function$
DECLARE
  v_function regprocedure := to_regprocedure('public.plp_create_member_profile_v1(jsonb)');
  v_definition text;
  v_old text := E'FROM plp_app.clerk_admin_access access\n  JOIN plp_app.admins admin_account ON admin_account.id=access.admin_id';
  v_new text := E'FROM plp_app.admin_access access\n  JOIN plp_app.admins admin_account ON admin_account.id=access.admin_id';
BEGIN
  IF v_function IS NULL THEN RAISE EXCEPTION 'PLP member profile create function is missing'; END IF;
  v_definition := pg_get_functiondef(v_function);
  IF strpos(v_definition, v_old)=0 THEN
    RAISE EXCEPTION 'profile reviewer source did not match the expected implementation';
  END IF;
  EXECUTE replace(v_definition, v_old, v_new);
END $patch_function$;

COMMIT;
