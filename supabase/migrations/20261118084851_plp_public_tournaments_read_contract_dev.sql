-- PLP Supabase DEV only: public tournament snapshot read.
-- Mirrors Convex getPublic: exclude draft/archived, never leak admin fields.
BEGIN;
CREATE TABLE IF NOT EXISTS public.plp_public_tournaments_v1 (
  convex_id text PRIMARY KEY,
  room_id text NOT NULL,
  name text NOT NULL,
  participant_mode text NOT NULL,
  team_size numeric NOT NULL,
  format_preset text NOT NULL,
  status text NOT NULL CHECK (status NOT IN ('draft','archived')),
  active_stage_id text,
  created_at_ms double precision NOT NULL,
  updated_at_ms double precision NOT NULL,
  started_at_ms double precision,
  completed_at_ms double precision,
  source_run_id uuid NOT NULL,
  loaded_at timestamptz NOT NULL DEFAULT now()
);
DO $guard$
DECLARE source_count int;target_count int;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM plp_migration.import_runs
 WHERE run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
 AND status='imported' AND source_deployment='mellow-ermine-742')
 THEN RAISE EXCEPTION 'Source manifest mismatch'; END IF;
 SELECT count(*) INTO source_count FROM plp_domain.tournaments;
 SELECT count(*) INTO target_count FROM public.plp_public_tournaments_v1;
 IF source_count<>12 OR target_count<>0 THEN RAISE EXCEPTION 'Tournament source or target count drift'; END IF;
END $guard$;
ALTER TABLE public.plp_public_tournaments_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plp_public_tournaments_v1 FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.plp_public_tournaments_v1 TO anon,authenticated;
DROP POLICY IF EXISTS plp_public_tournaments_read ON public.plp_public_tournaments_v1;
CREATE POLICY plp_public_tournaments_read ON public.plp_public_tournaments_v1
FOR SELECT TO anon,authenticated USING (status NOT IN ('draft','archived'));
INSERT INTO public.plp_public_tournaments_v1(
convex_id,room_id,name,participant_mode,team_size,format_preset,status,
active_stage_id,created_at_ms,updated_at_ms,started_at_ms,completed_at_ms,source_run_id
)
SELECT convex_id,room_id,name,participant_mode,team_size,format_preset,status,
 active_stage_id,created_at_ms,updated_at_ms,started_at_ms,completed_at_ms,
 '9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
FROM plp_domain.tournaments
WHERE status NOT IN ('draft','archived');
CREATE INDEX IF NOT EXISTS plp_public_tournaments_room_idx ON public.plp_public_tournaments_v1(room_id,updated_at_ms DESC);
DO $verify$
DECLARE n int;
BEGIN
 SELECT count(*) INTO n FROM public.plp_public_tournaments_v1;
 IF n <> (SELECT count(*) FROM plp_domain.tournaments WHERE status NOT IN ('draft','archived'))
 THEN RAISE EXCEPTION 'Public tournament row parity mismatch'; END IF;
 IF EXISTS(
  SELECT 1 FROM public.plp_public_tournaments_v1 p
  FULL JOIN (
   SELECT convex_id,room_id,name,status FROM plp_domain.tournaments
   WHERE status NOT IN ('draft','archived')
  ) t ON t.convex_id=p.convex_id
  WHERE p.convex_id IS NULL OR t.convex_id IS NULL
  OR p.room_id IS DISTINCT FROM t.room_id
  OR p.name IS DISTINCT FROM t.name OR p.status IS DISTINCT FROM t.status
 ) THEN RAISE EXCEPTION 'Public tournament value parity mismatch'; END IF;
 IF has_table_privilege('anon','public.plp_public_tournaments_v1','INSERT')
 OR has_table_privilege('authenticated','public.plp_public_tournaments_v1','UPDATE')
 OR has_table_privilege('anon','public.plp_public_tournaments_v1','DELETE')
 THEN RAISE EXCEPTION 'Unsafe tournament mutation privileges'; END IF;
END $verify$;
COMMIT;
