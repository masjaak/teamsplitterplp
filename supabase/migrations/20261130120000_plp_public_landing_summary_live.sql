BEGIN;
-- Reads the live runtime store (plp_runtime.documents). The previous version read
-- plp_domain.*, the frozen 2026-11 migration snapshot, so new members, rooms and reviews never
-- reached Landing and /about, and it counted lowercase 'open' rooms (always 0).
-- Active rooms follow convex/landingStats.ts. Output shape is unchanged.
CREATE OR REPLACE FUNCTION public.plp_public_landing_summary_v1()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
 WITH listed_rooms AS (
   SELECT convex_id, payload FROM plp_runtime.documents
   WHERE collection_name='rooms'
     AND coalesce(payload->>'isTestEvent','false')<>'true'
     AND payload->>'deletedAt' IS NULL
 ), listed_tournaments AS (
   SELECT t.convex_id, t.payload FROM plp_runtime.documents t
   WHERE t.collection_name='tournaments'
     AND t.payload->>'deletedAt' IS NULL
     AND NOT EXISTS (
       SELECT 1 FROM plp_runtime.documents r
       WHERE r.collection_name='rooms' AND r.convex_id=t.payload->>'roomId'
         AND r.payload->>'isTestEvent'='true')
 )
 SELECT pg_catalog.jsonb_build_object(
   'signedInMembersCount',(SELECT count(*) FROM plp_runtime.documents WHERE collection_name='signedUsers'),
   'uniqueCitiesCount',(SELECT count(DISTINCT payload->>'cityOrRegency') FROM plp_runtime.documents
     WHERE collection_name='profiles' AND NULLIF(pg_catalog.btrim(payload->>'cityOrRegency'),'') IS NOT NULL),
   'activeRoomCount',(SELECT count(*) FROM listed_rooms WHERE payload->>'status' IN ('Open','Closed')),
   'activeRoomLabel',(SELECT payload->>'title' FROM listed_rooms WHERE payload->>'status' IN ('Open','Closed')
     ORDER BY (payload->>'createdAt')::double precision DESC NULLS LAST LIMIT 1),
   'seasonCount',(SELECT count(*) FROM listed_tournaments),
   'tournaments',(SELECT COALESCE(pg_catalog.jsonb_agg(
     pg_catalog.jsonb_build_object(
      'id',s.convex_id,'title',s.payload->>'name','status',s.payload->>'status','champion',NULL,'bracketStatus',NULL)
     ORDER BY s.created DESC),'[]'::jsonb)
     FROM (SELECT convex_id,payload,(payload->>'createdAt')::double precision AS created
           FROM listed_tournaments
           WHERE payload->>'archivedAt' IS NULL
           ORDER BY created DESC NULLS LAST LIMIT 20) s),
   'reviews',(SELECT COALESCE(pg_catalog.jsonb_agg(
     pg_catalog.jsonb_build_object(
      'displayName',pg_catalog.left(s.display_name,100),
      'username',pg_catalog.left(s.public_tag,60),
      'roleLabel',pg_catalog.left(COALESCE(NULLIF(s.role_label,''),'Member PLP'),70),
      'reviewText',pg_catalog.left(s.review_text,800),
      'avatarUrl', CASE WHEN s.avatar_url ~ '^https://img[.]clerk[.]com/[^[:space:]<>"'']+$' THEN s.avatar_url ELSE NULL END,
      'createdAt',s.created_at_ms)
     ORDER BY s.created_at_ms DESC),'[]'::jsonb)
     FROM (SELECT r.payload->>'displayName' AS display_name,r.payload->>'publicTag' AS public_tag,
                  r.payload->>'roleLabel' AS role_label,r.payload->>'reviewText' AS review_text,
                  (r.payload->>'createdAt')::double precision AS created_at_ms,
                  COALESCE(NULLIF(p.payload->>'avatar',''),NULLIF(r.payload->>'avatarUrl','')) AS avatar_url
           FROM plp_runtime.documents r
           LEFT JOIN LATERAL (
             SELECT d.payload FROM plp_runtime.documents d
             WHERE d.collection_name='profiles' AND d.payload->>'clerkUserId'=r.payload->>'clerkUserId'
             ORDER BY d.creation_time_ms DESC LIMIT 1) p ON true
           WHERE r.collection_name='publicReviews'
             AND r.payload->>'status'='approved' AND (r.payload->>'active')::boolean AND (r.payload->>'isVisible')::boolean AND (r.payload->>'consentPublic')::boolean AND NOT coalesce((r.payload->>'securityFlagged')::boolean,false)
             AND NULLIF(pg_catalog.btrim(r.payload->>'reviewText'),'') IS NOT NULL
           ORDER BY created_at_ms DESC NULLS LAST LIMIT 20) s)
 );
$$;
REVOKE ALL ON FUNCTION public.plp_public_landing_summary_v1() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.plp_public_landing_summary_v1() TO anon,authenticated,service_role;
COMMIT;
