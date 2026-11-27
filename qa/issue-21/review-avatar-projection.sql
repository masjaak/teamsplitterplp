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
      'avatarUrl', CASE WHEN s.avatar_url ~ '^https://img[.]clerk[.]com/[^[:space:]<>"'']+$' THEN s.avatar_url ELSE NULL END,
      'createdAt',s.created_at_ms)
     ORDER BY s.created_at_ms DESC),'[]'::jsonb)
     FROM (SELECT r.display_name,r.public_tag,r.role_label,r.review_text,r.created_at_ms,
                  COALESCE(NULLIF(p.avatar,''),NULLIF(r.avatar_url,'')) AS avatar_url
           FROM plp_domain.public_reviews r
           LEFT JOIN plp_domain.profiles p ON p.clerk_user_id=r.clerk_user_id
           WHERE r.status='approved' AND r.active AND r.is_visible AND r.consent_public AND NOT r.security_flagged
             AND NULLIF(pg_catalog.btrim(r.review_text),'') IS NOT NULL
           ORDER BY r.created_at_ms DESC LIMIT 20) s),
   'sourceSnapshotDate','2026-11-17'
 );
$$;
REVOKE ALL ON FUNCTION public.plp_public_landing_summary_v1() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.plp_public_landing_summary_v1() TO anon,authenticated,service_role;
