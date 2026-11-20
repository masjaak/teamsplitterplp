-- DEV public tournament-detail contract and realtime trigger. Roll back the fixture update.
BEGIN;

DO $test$
DECLARE
  detail_id text;
  original_updated_at double precision;
  expected_count integer;
  actual_count integer;
BEGIN
  SELECT count(*) INTO expected_count FROM plp_domain.tournaments
    WHERE status NOT IN ('draft','archived');
  SELECT count(*) INTO actual_count FROM public.plp_public_tournament_detail_v1;
  IF actual_count IS DISTINCT FROM expected_count THEN
    RAISE EXCEPTION 'Public tournament detail count mismatch';
  END IF;
  IF NOT has_table_privilege('anon','public.plp_public_tournament_detail_v1','SELECT')
    OR has_table_privilege('anon','public.plp_public_tournament_detail_v1','UPDATE')
    OR has_table_privilege('authenticated','public.plp_public_tournament_detail_v1','INSERT') THEN
    RAISE EXCEPTION 'Public tournament detail grants are unsafe';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public'
      AND tablename='plp_public_tournament_detail_v1'
  ) THEN
    RAISE EXCEPTION 'Public tournament detail is missing from Realtime';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.plp_public_tournament_detail_v1 d,
         LATERAL jsonb_array_elements(d.detail->'participants') AS p(value),
         LATERAL jsonb_object_keys(p.value) AS field(key)
    WHERE lower(key) IN (
      'sourceprofileid','source_profile_id','clerkuserid','clerk_user_id',
      'email','phone','whatsappname','identitystatus','identity_status'
    )
  ) THEN
    RAISE EXCEPTION 'Private participant identity field reached the public detail projection';
  END IF;

  SELECT t.convex_id,t.updated_at_ms
    INTO detail_id,original_updated_at
  FROM plp_domain.tournaments t
  JOIN public.plp_public_tournament_detail_v1 d ON d.convex_id=t.convex_id
  ORDER BY t.updated_at_ms DESC,t.convex_id
  LIMIT 1;
  IF detail_id IS NULL THEN RAISE EXCEPTION 'Public tournament fixture is missing'; END IF;

  UPDATE plp_domain.tournaments
    SET updated_at_ms=coalesce(original_updated_at,0)+1
    WHERE convex_id=detail_id;
  IF NOT EXISTS (
    SELECT 1 FROM public.plp_public_tournament_detail_v1 d
    WHERE d.convex_id=detail_id
      AND (d.detail#>>'{tournament,updatedAt}')::double precision=coalesce(original_updated_at,0)+1
  ) THEN
    RAISE EXCEPTION 'Tournament detail projection did not refresh after a source update';
  END IF;
END
$test$;

ROLLBACK;
