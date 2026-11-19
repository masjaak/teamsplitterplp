-- PLP DEV: public approved review snapshot, no private member identity or moderation fields.
-- Original moderation contract: status approved, explicit public consent,
-- not explicitly hidden/inactive/security flagged, author not blocked.
-- Additional conservative XSS defense in depth: refuse angle-bracket HTML.
BEGIN;
CREATE TABLE IF NOT EXISTS public.plp_public_reviews_v1 (
  review_id text PRIMARY KEY,
  display_name text NOT NULL,
  username text,
  avatar_url text,
  role_label text NOT NULL,
  review_text text NOT NULL,
  created_at_ms numeric NOT NULL,
  approved_at_ms numeric,
  updated_at_ms numeric NOT NULL,
  source_run_id uuid NOT NULL,
  loaded_at timestamptz NOT NULL DEFAULT now()
);
DO $preflight$
DECLARE n int; existing int;
BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM plp_migration.import_runs
   WHERE run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
   AND source_deployment='mellow-ermine-742' AND status='imported'
 ) THEN RAISE EXCEPTION 'PLP source snapshot not validated'; END IF;
 SELECT count(*) INTO n FROM plp_domain.public_reviews;
 SELECT count(*) INTO existing FROM public.plp_public_reviews_v1;
 IF n<>75 OR existing<>0 THEN RAISE EXCEPTION 'Unexpected PLP reviews input or existing projection'; END IF;
END $preflight$;
CREATE INDEX IF NOT EXISTS plp_public_reviews_v1_sort
 ON public.plp_public_reviews_v1(approved_at_ms DESC NULLS LAST,updated_at_ms DESC,created_at_ms DESC);
ALTER TABLE public.plp_public_reviews_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plp_public_reviews_v1 FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.plp_public_reviews_v1 FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.plp_public_reviews_v1 TO anon, authenticated;
DROP POLICY IF EXISTS plp_public_reviews_v1_select ON public.plp_public_reviews_v1;
CREATE POLICY plp_public_reviews_v1_select
 ON public.plp_public_reviews_v1 FOR SELECT TO anon,authenticated USING (true);
WITH joined AS (
 SELECT r.*,d.payload AS raw_review,p.payload AS reviewer
 FROM plp_domain.public_reviews r
 JOIN plp_migration.documents d
 ON d.collection_name='publicReviews'
   AND d.run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
   AND d.convex_id=r.convex_id
 JOIN plp_migration.documents p
 ON p.collection_name='profiles'
   AND p.run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
   AND p.payload->>'clerkUserId'=r.clerk_user_id
)
INSERT INTO public.plp_public_reviews_v1(
  review_id,display_name,username,avatar_url,role_label,review_text,
  created_at_ms,approved_at_ms,updated_at_ms,source_run_id
)
SELECT convex_id, display_name, public_tag,
 CASE
  WHEN avatar_url LIKE 'https://%' AND avatar_url !~ '[[:space:]<>"'']' THEN avatar_url
  WHEN (reviewer->>'avatar') LIKE 'https://%' AND (reviewer->>'avatar') !~ '[[:space:]<>"'']' THEN reviewer->>'avatar'
  ELSE NULL
 END,
 role_label, review_text,
 created_at_ms::numeric,approved_at_ms::numeric,updated_at_ms::numeric,
 '9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
FROM joined
WHERE status='approved'
 AND consent_public IS TRUE
 AND is_visible IS DISTINCT FROM FALSE
 AND active IS DISTINCT FROM FALSE
 AND security_flagged IS DISTINCT FROM TRUE
 AND raw_review->>'adminStatus' IS DISTINCT FROM 'blocked'
 AND raw_review->>'moderationStatus' IS DISTINCT FROM 'blocked'
 AND raw_review->>'isActive' IS DISTINCT FROM 'false'
 AND reviewer->>'moderationStatus' IS DISTINCT FROM 'blocked'
 AND display_name !~* '(<|javascript:|vbscript:|data[[:space:]]*:[[:space:]]*text/html|on(error|load|click|mouseover)[[:space:]]*=)'
 AND coalesce(public_tag,'') !~* '(<|javascript:|vbscript:|data[[:space:]]*:[[:space:]]*text/html|on(error|load|click|mouseover)[[:space:]]*=)'
 AND role_label !~* '(<|javascript:|vbscript:|data[[:space:]]*:[[:space:]]*text/html|on(error|load|click|mouseover)[[:space:]]*=)'
 AND review_text !~* '(<|javascript:|vbscript:|data[[:space:]]*:[[:space:]]*text/html|on(error|load|click|mouseover)[[:space:]]*=)';
DO $verify$
DECLARE n int;
BEGIN
 SELECT count(*) INTO n FROM public.plp_public_reviews_v1;
 IF n<>72 THEN RAISE EXCEPTION 'Unexpected public review count; moderation parity requires manual review'; END IF;
 IF EXISTS (
 SELECT 1 FROM public.plp_public_reviews_v1 r
 LEFT JOIN plp_domain.public_reviews src ON src.convex_id=r.review_id
 WHERE src.convex_id IS NULL OR src.status<>'approved' OR NOT src.consent_public
 OR src.is_visible IS FALSE OR src.active IS FALSE OR src.security_flagged IS TRUE
 ) THEN RAISE EXCEPTION 'Public review eligibility mismatch'; END IF;
 IF has_table_privilege('anon','public.plp_public_reviews_v1','INSERT')
 OR has_table_privilege('authenticated','public.plp_public_reviews_v1','UPDATE')
 OR has_table_privilege('anon','public.plp_public_reviews_v1','DELETE')
 THEN RAISE EXCEPTION 'Unsafe review snapshot mutation permissions'; END IF;
END $verify$;
COMMIT;
