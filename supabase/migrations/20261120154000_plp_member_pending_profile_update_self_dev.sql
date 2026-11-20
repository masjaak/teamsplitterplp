BEGIN;

CREATE OR REPLACE FUNCTION public.plp_member_pending_profile_update_v1()
RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $function$
  SELECT jsonb_build_object(
    'status',signal.status,
    'changedFields',to_jsonb(signal.changed_fields),
    'submittedAt',signal.submitted_at_ms
  )
  FROM public.plp_profile_update_self_v1 signal
  WHERE signal.clerk_user_id=(auth.jwt()->>'sub')
    AND (auth.jwt()->>'role')='authenticated'
  LIMIT 1
$function$;
REVOKE ALL ON FUNCTION public.plp_member_pending_profile_update_v1() FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.plp_member_pending_profile_update_v1() TO authenticated;

DO $verify$
BEGIN
  IF (SELECT prosecdef FROM pg_proc
      WHERE oid='public.plp_member_pending_profile_update_v1()'::regprocedure)
    OR has_function_privilege('anon','public.plp_member_pending_profile_update_v1()','EXECUTE')
    OR has_function_privilege('service_role','public.plp_member_pending_profile_update_v1()','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.plp_member_pending_profile_update_v1()','EXECUTE') THEN
    RAISE EXCEPTION 'Unsafe member pending profile update RPC boundary';
  END IF;
END $verify$;

NOTIFY pgrst,'reload schema';
COMMIT;
