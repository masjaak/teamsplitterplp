-- Exact publicContent.publicTournamentList query shape from canonical Convex.
-- Public fields only. Historical projection, never a live realtime bridge.
BEGIN;
CREATE TABLE IF NOT EXISTS public.plp_public_tournament_cards_v1(
  room_id text PRIMARY KEY,
  title text NOT NULL,
  status text NOT NULL,
  match_label text,
  timezone_label text,
  champion text,
  bracket_status text,
  created_at_ms double precision NOT NULL,
  source_run_id uuid NOT NULL,
  loaded_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.plp_public_tournament_cards_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plp_public_tournament_cards_v1 FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.plp_public_tournament_cards_v1 FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.plp_public_tournament_cards_v1 TO anon,authenticated;
DROP POLICY IF EXISTS plp_tournament_cards_public_read ON public.plp_public_tournament_cards_v1;
CREATE POLICY plp_tournament_cards_public_read ON public.plp_public_tournament_cards_v1 FOR SELECT TO anon,authenticated USING(true);
DO $preflight$
DECLARE n int;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM plp_migration.import_runs
  WHERE run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
  AND status='imported' AND source_deployment='mellow-ermine-742')
 THEN RAISE EXCEPTION 'Source import identity mismatch';END IF;
 SELECT count(*) INTO n FROM public.plp_public_tournament_cards_v1;
 IF n <> 0 THEN RAISE EXCEPTION 'Tournament cards previously populated';END IF;
 SELECT count(*) INTO n FROM plp_domain.rooms;
 IF n <> 8 THEN RAISE EXCEPTION 'Unexpected room snapshot count';END IF;
END $preflight$;
WITH rooms AS (
 SELECT * FROM plp_domain.rooms ORDER BY created_at_ms DESC LIMIT 12
)
INSERT INTO public.plp_public_tournament_cards_v1(
 room_id,title,status,match_label,timezone_label,champion,bracket_status,
 created_at_ms,source_run_id
)
SELECT r.convex_id,r.title,r.status,r.match_time,r.timezone_label,
       b.champion_team_name,b.bracket_status,r.created_at_ms,
       '9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
FROM rooms r
LEFT JOIN LATERAL (
  SELECT d.payload->>'championTeamName' AS champion_team_name,
         d.payload->>'status' AS bracket_status
  FROM plp_migration.documents d
  WHERE d.run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
   AND d.collection_name='brackets'
   AND d.payload->>'roomCode'=r.room_code
  ORDER BY d.creation_time_ms ASC, d.convex_id ASC LIMIT 1
) b ON true;
DO $verify$
DECLARE n int; mismatches int;
BEGIN
 SELECT count(*) INTO n FROM public.plp_public_tournament_cards_v1;
 IF n <> 8 THEN RAISE EXCEPTION 'Tournament cards count mismatch';END IF;
 SELECT count(*) INTO mismatches
 FROM public.plp_public_tournament_cards_v1 p
 FULL JOIN plp_domain.rooms r ON p.room_id=r.convex_id
 WHERE p.room_id IS NULL OR r.convex_id IS NULL
 OR p.title IS DISTINCT FROM r.title
 OR p.status IS DISTINCT FROM r.status
 OR p.match_label IS DISTINCT FROM r.match_time
 OR p.timezone_label IS DISTINCT FROM r.timezone_label;
 IF mismatches <> 0 THEN RAISE EXCEPTION 'Tournament cards room source mismatch';END IF;
 IF has_table_privilege('anon','public.plp_public_tournament_cards_v1','INSERT')
 OR has_table_privilege('anon','public.plp_public_tournament_cards_v1','UPDATE')
 OR has_table_privilege('authenticated','public.plp_public_tournament_cards_v1','DELETE')
 THEN RAISE EXCEPTION 'Tournament cards public write grant detected';END IF;
END $verify$;
COMMIT;
