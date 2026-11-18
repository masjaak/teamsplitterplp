-- Supabase DEV read-only public room projection; not live Convex replacement.
-- Source must be the pinned, verified PLP production snapshot.
BEGIN;
CREATE TABLE IF NOT EXISTS public.plp_public_rooms_v1 (
  convex_id text PRIMARY KEY,
  room_code text NOT NULL UNIQUE,
  title text NOT NULL,
  status text NOT NULL,
  match_time text NOT NULL,
  registration_deadline text NOT NULL,
  max_players integer NOT NULL CHECK(max_players >= 0),
  closed_message text NOT NULL,
  match_at text,
  registration_deadline_at text,
  timezone_label text,
  team_join_enabled_effective boolean NOT NULL,
  valid_player_count integer NOT NULL DEFAULT 0 CHECK(valid_player_count >= 0),
  created_at_ms double precision NOT NULL,
  updated_at_ms double precision NOT NULL,
  source_run_id uuid NOT NULL,
  loaded_at timestamptz NOT NULL DEFAULT now()
);
DO $plp$
DECLARE source_n integer;target_n integer;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM plp_migration.import_runs
  WHERE run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
  AND source_deployment='mellow-ermine-742' AND status='imported')
 THEN RAISE EXCEPTION 'PLP DEV source import identity failed'; END IF;
 SELECT count(*) INTO source_n FROM plp_domain.rooms;
 SELECT count(*) INTO target_n FROM public.plp_public_rooms_v1;
 IF source_n<>8 OR target_n<>0 THEN
  RAISE EXCEPTION 'Unexpected DEV room snapshot or existing public projection';
 END IF;
END $plp$;
CREATE INDEX IF NOT EXISTS plp_public_rooms_v1_created_idx
 ON public.plp_public_rooms_v1(created_at_ms DESC);
ALTER TABLE public.plp_public_rooms_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plp_public_rooms_v1 FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.plp_public_rooms_v1 TO anon,authenticated;
DROP POLICY IF EXISTS plp_public_rooms_v1_read ON public.plp_public_rooms_v1;
CREATE POLICY plp_public_rooms_v1_read ON public.plp_public_rooms_v1
 FOR SELECT TO anon,authenticated USING (true);
INSERT INTO public.plp_public_rooms_v1 (
convex_id,room_code,title,status,match_time,registration_deadline,
max_players,closed_message,match_at,registration_deadline_at,timezone_label,
team_join_enabled_effective,valid_player_count,created_at_ms,updated_at_ms,source_run_id)
SELECT r.convex_id,r.room_code,r.title,r.status,r.match_time,r.registration_deadline,
r.max_players::integer,r.closed_message,r.match_at,r.registration_deadline_at,r.timezone_label,
coalesce(r.team_join_enabled,true),
(SELECT count(*)::integer FROM plp_domain.players p WHERE p.room_id=r.convex_id AND p.is_valid),
r.created_at_ms,r.updated_at_ms,'9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
FROM plp_domain.rooms r;
DO $verify$
DECLARE n integer;
BEGIN
 SELECT count(*) INTO n FROM public.plp_public_rooms_v1;
 IF n<>8 THEN RAISE EXCEPTION 'Room projection count mismatch'; END IF;
 IF EXISTS (
 SELECT 1 FROM public.plp_public_rooms_v1 p
 FULL JOIN plp_domain.rooms r USING (convex_id)
 WHERE p.convex_id IS NULL OR r.convex_id IS NULL
 OR p.room_code IS DISTINCT FROM r.room_code
 OR p.title IS DISTINCT FROM r.title
 OR p.status IS DISTINCT FROM r.status
 OR p.created_at_ms IS DISTINCT FROM r.created_at_ms
 ) THEN RAISE EXCEPTION 'Room source parity mismatch'; END IF;
 IF has_table_privilege('anon','public.plp_public_rooms_v1','INSERT')
 OR has_table_privilege('authenticated','public.plp_public_rooms_v1','UPDATE')
 OR has_table_privilege('anon','public.plp_public_rooms_v1','DELETE')
 THEN RAISE EXCEPTION 'Public mutation privileges detected'; END IF;
END $verify$;
COMMIT;
