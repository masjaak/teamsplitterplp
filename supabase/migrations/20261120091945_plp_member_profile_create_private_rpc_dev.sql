BEGIN;

ALTER FUNCTION public.plp_create_member_profile_v1(jsonb) SET SCHEMA plp_app;
ALTER FUNCTION plp_app.plp_create_member_profile_v1(jsonb)
  RENAME TO plp_create_member_profile_internal_v1;

GRANT USAGE ON SCHEMA plp_app TO authenticated;
REVOKE ALL ON FUNCTION plp_app.plp_create_member_profile_internal_v1(jsonb)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION plp_app.plp_create_member_profile_internal_v1(jsonb)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.plp_create_member_profile_v1(p_profile jsonb)
RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $function$
  SELECT plp_app.plp_create_member_profile_internal_v1(p_profile);
$function$;

REVOKE ALL ON FUNCTION public.plp_create_member_profile_v1(jsonb)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.plp_create_member_profile_v1(jsonb)
  TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
