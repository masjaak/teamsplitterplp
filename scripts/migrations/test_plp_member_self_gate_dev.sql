BEGIN;

DO $grants$
BEGIN
  IF NOT has_table_privilege('authenticated', 'public.plp_member_self_v1', 'SELECT')
    OR has_table_privilege('anon', 'public.plp_member_self_v1', 'SELECT')
    OR has_table_privilege('authenticated', 'public.plp_member_self_v1', 'INSERT')
    OR has_table_privilege('authenticated', 'public.plp_member_self_v1', 'UPDATE')
    OR has_table_privilege('authenticated', 'public.plp_member_self_v1', 'DELETE')
  THEN
    RAISE EXCEPTION 'Unexpected PLP member-self table grants';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'plp_member_self_v1'
  ) THEN
    RAISE EXCEPTION 'PLP member-self table is missing from supabase_realtime';
  END IF;
END $grants$;

DO $claims$
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    jsonb_build_object(
      'sub', (SELECT clerk_user_id FROM public.plp_member_self_v1 ORDER BY convex_id LIMIT 1),
      'role', 'authenticated'
    )::text,
    true
  );
END $claims$;
SET LOCAL ROLE authenticated;

DO $owner_policy$
DECLARE
  subject_id text := auth.jwt()->>'sub';
  owned_rows integer;
  cross_owner_rows integer;
BEGIN
  SELECT count(*) INTO owned_rows FROM public.plp_member_self_v1;
  SELECT count(*) INTO cross_owner_rows
  FROM public.plp_member_self_v1
  WHERE clerk_user_id <> subject_id;

  IF subject_id IS NULL OR owned_rows <> 1 OR cross_owner_rows <> 0 THEN
    RAISE EXCEPTION 'PLP member-self owner RLS policy failed';
  END IF;
END $owner_policy$;

RESET ROLE;
ROLLBACK;
SELECT 'PLP member-self owner RLS policy test passed' AS result;
