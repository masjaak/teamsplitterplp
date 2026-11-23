-- Public aggregate-only landing summary for Convex-free homepage.
-- No user IDs, display names, phone numbers, profile fields or raw JSON leave DB.
CREATE OR REPLACE FUNCTION public.plp_public_landing_summary_v1()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
 SELECT pg_catalog.jsonb_build_object(
   'signedInMembersCount',(SELECT count(*) FROM plp_domain.signed_users),
   'uniqueCitiesCount',(SELECT count(DISTINCT city_or_regency) FROM plp_domain.profiles WHERE NULLIF(pg_catalog.btrim(city_or_regency),'') IS NOT NULL),
   'activeRoomCount',(SELECT count(*) FROM plp_domain.rooms WHERE status IN ('open','active')),
   'activeRoomLabel', NULL,
   'seasonCount',(SELECT count(*) FROM plp_domain.tournaments)
 );
$$;
REVOKE ALL ON FUNCTION public.plp_public_landing_summary_v1() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.plp_public_landing_summary_v1() TO anon,authenticated,service_role;
