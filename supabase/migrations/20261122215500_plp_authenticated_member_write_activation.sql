BEGIN;
-- Enable authenticated PLP member profile writes under the independent admin
-- username/password RBAC model; ZERO legacy adminAccess rows have Clerk subjects.
-- Clerk user IDs do not grant admin capabilities, and all create/update RPCs
-- derive the owner from auth.jwt()->>'sub', never caller-supplied IDs.
DO $preflight$
DECLARE v_source integer;v_mapped integer;v_admin integer;v_profiles integer;
BEGIN
 SELECT count(*) INTO v_profiles FROM plp_domain.profiles;
 IF v_profiles <> 873 OR
    (SELECT count(*) FROM public.plp_member_self_v1) <> 873
 THEN RAISE EXCEPTION 'Unexpected profile inventory before write activation'; END IF;
 SELECT count(*) INTO v_source FROM plp_runtime.compat_documents
 WHERE collection_name='adminAccess'
   AND nullif(payload->>'clerkUserId','') IS NOT NULL;
 SELECT count(*) INTO v_mapped FROM plp_app.clerk_admin_access;
 IF v_source<>0 OR v_mapped<>0 THEN
    RAISE EXCEPTION 'Clerk-admin mapping changed; account isolation requires re-review'; END IF;
 SELECT count(*) INTO v_admin FROM plp_app.admin_access
 WHERE role='superadmin' AND status='active';
 IF v_admin<1 THEN RAISE EXCEPTION 'No active separate PIN-login superadmin'; END IF;
 IF NOT has_function_privilege('authenticated',
    'public.plp_create_member_profile_v1(jsonb)','EXECUTE')
 OR NOT has_function_privilege('authenticated',
    'public.plp_update_member_profile_v1(jsonb,text)','EXECUTE')
 OR has_function_privilege('anon',
    'public.plp_create_member_profile_v1(jsonb)','EXECUTE')
 OR has_function_privilege('anon',
    'public.plp_update_member_profile_v1(jsonb,text)','EXECUTE')
 THEN RAISE EXCEPTION 'Member write RPC grants are unsafe'; END IF;
 IF NOT EXISTS(
   SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='plp_member_self_v1'
   AND cmd='SELECT' AND qual ILIKE '%clerk_user_id%' AND qual ILIKE '%auth.jwt%'
 ) THEN RAISE EXCEPTION 'Owner-only member read policy missing'; END IF;
 IF pg_get_functiondef('plp_app.plp_create_member_profile_internal_v1(jsonb)'::regprocedure)
    NOT ILIKE '%auth.jwt()%'
 OR pg_get_functiondef('plp_app.member_profile_update_internal_v1(jsonb,text)'::regprocedure)
    NOT ILIKE '%auth.jwt()%'
 THEN RAISE EXCEPTION 'Profile write functions missing JWT ownership'; END IF;
END $preflight$;
UPDATE plp_app.member_profile_runtime_controls
SET admin_map_verified=true, profile_create_enabled=true,
    profile_update_enabled=true, updated_at=now()
WHERE control_key='member_profile_create'
  AND NOT profile_create_enabled
  AND NOT profile_update_enabled
  AND NOT admin_map_verified;
DO $verify$
BEGIN
 IF (SELECT count(*) FROM plp_app.member_profile_runtime_controls
 WHERE profile_create_enabled AND profile_update_enabled AND admin_map_verified)<>1
 THEN RAISE EXCEPTION 'Profile write flags not activated'; END IF;
END $verify$;
COMMIT;