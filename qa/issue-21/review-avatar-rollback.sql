-- Public landing summaries: only consented, approved reviews and public tournament metadata.
-- Never expose clerk_user_id, phone numbers, raw profile payload or private reviews.
CREATE OR REPLACE FUNCTION public.plp_public_landing_summary_v1()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
 SELECT pg_catalog.jsonb_build_object(
   'signedInMembersCount',(SELECT count(*) FROM plp_domain.signed_users),
   'uniqueCitiesCount',(SELECT count(DISTINCT city_or_regency) FROM plp_domain.profiles WHERE NULLIF(pg_catalog.btrim(city_or_regency),'') IS NOT NULL),
   'activeRoomCount',(SELECT count(*) FROM plp_domain.rooms WHERE status IN ('open','active')),
   'activeRoomLabel',NULL,
   'seasonCount',(SELECT count(*) FROM plp_domain.tournaments),
   'tournaments',(SELECT COALESCE(pg_catalog.jsonb_agg(
     pg_catalog.jsonb_build_object(
      'id',s.convex_id,'title',s.name,'status',s.status,'champion',NULL,'bracketStatus',NULL)
     ORDER BY s.created_at_ms DESC),'[]'::jsonb)
     FROM (SELECT convex_id,name,status,created_at_ms
           FROM plp_domain.tournaments
           WHERE archived_at_ms IS NULL
           ORDER BY created_at_ms DESC LIMIT 20) s),
   'reviews',(SELECT COALESCE(pg_catalog.jsonb_agg(
     pg_catalog.jsonb_build_object(
      'displayName',pg_catalog.left(s.display_name,100),
      'username',pg_catalog.left(s.public_tag,60),
      'roleLabel',pg_catalog.left(COALESCE(NULLIF(s.role_label,''),'Member PLP'),70),
      'reviewText',pg_catalog.left(s.review_text,800),
      'createdAt',s.created_at_ms)
     ORDER BY s.created_at_ms DESC),'[]'::jsonb)
     FROM (SELECT display_name,public_tag,role_label,review_text,created_at_ms
           FROM plp_domain.public_reviews
           WHERE status='approved' AND active AND is_visible AND consent_public AND NOT security_flagged
             AND NULLIF(pg_catalog.btrim(review_text),'') IS NOT NULL
           ORDER BY created_at_ms DESC LIMIT 20) s),
   'sourceSnapshotDate','2026-11-17'
 );
$$;
REVOKE ALL ON FUNCTION public.plp_public_landing_summary_v1() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.plp_public_landing_summary_v1() TO anon,authenticated,service_role;
