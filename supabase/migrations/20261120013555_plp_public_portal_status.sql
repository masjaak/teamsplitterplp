BEGIN;

CREATE OR REPLACE FUNCTION public.plp_public_portal_status_v1()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
    'portalStatus', s.payload->>'portalStatus',
    'portalMessage', s.payload->>'portalMessage',
    'portalSubtext', s.payload->>'portalSubtext'
  ))
  FROM plp_app.mabar_settings s
  ORDER BY (s.payload->>'createdAt')::numeric,s.id
  LIMIT 1
$function$;

COMMENT ON FUNCTION public.plp_public_portal_status_v1() IS
  'Returns only public portal-maintenance copy from the private PLP settings row.';

REVOKE ALL ON FUNCTION public.plp_public_portal_status_v1()
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.plp_public_portal_status_v1()
  TO anon,authenticated;

COMMIT;
