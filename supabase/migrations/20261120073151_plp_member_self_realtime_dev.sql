BEGIN;

ALTER TABLE public.plp_member_self_v1 REPLICA IDENTITY FULL;

DO $publication$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'plp_member_self_v1'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.plp_member_self_v1;
  END IF;
END $publication$;

COMMIT;
