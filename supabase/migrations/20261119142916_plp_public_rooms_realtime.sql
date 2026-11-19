-- Publish only the existing public-safe room projection for Postgres Changes.
-- Snapshot rows emit no events until a Supabase room writer updates this table.
BEGIN;

DO $publication$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'plp_public_rooms_v1'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.plp_public_rooms_v1';
  END IF;
END
$publication$;

DO $verify$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'plp_public_rooms_v1'
  ) THEN
    RAISE EXCEPTION 'Public room projection is not in supabase_realtime';
  END IF;
  IF NOT has_table_privilege('anon', 'public.plp_public_rooms_v1', 'SELECT')
    OR has_table_privilege('anon', 'public.plp_public_rooms_v1', 'INSERT')
    OR has_table_privilege('authenticated', 'public.plp_public_rooms_v1', 'UPDATE')
  THEN
    RAISE EXCEPTION 'Public room projection grants changed';
  END IF;
END
$verify$;

COMMIT;
