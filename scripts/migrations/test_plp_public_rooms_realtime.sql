-- Read-only staging contract check; the publication remains public-SELECT-only.
BEGIN;
DO $verify$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'plp_public_rooms_v1'
  ) THEN
    RAISE EXCEPTION 'Public room table is missing from supabase_realtime';
  END IF;
  IF NOT has_table_privilege('anon', 'public.plp_public_rooms_v1', 'SELECT')
    OR has_table_privilege('anon', 'public.plp_public_rooms_v1', 'INSERT')
    OR has_table_privilege('authenticated', 'public.plp_public_rooms_v1', 'UPDATE')
  THEN
    RAISE EXCEPTION 'Public room projection grants changed';
  END IF;
END
$verify$;
ROLLBACK;
