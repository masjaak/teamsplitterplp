-- DEV public tournament detail read for the current list and player routes.
-- Source tables stay private; the projection omits profile IDs and contact fields.
BEGIN;

ALTER TABLE plp_domain.tournaments
  ADD COLUMN IF NOT EXISTS roster_status text;
ALTER TABLE plp_domain.tournament_participants
  ADD COLUMN IF NOT EXISTS roster_snapshots jsonb;
ALTER TABLE plp_domain.tournament_matches
  ADD COLUMN IF NOT EXISTS schedule_source text,
  ADD COLUMN IF NOT EXISTS schedule_revision double precision,
  ADD COLUMN IF NOT EXISTS result_revision double precision;

UPDATE plp_domain.tournaments t
SET roster_status=d.payload->>'rosterStatus'
FROM plp_runtime.compat_documents d
WHERE d.collection_name='tournaments' AND d.convex_id=t.convex_id
  AND d.payload ? 'rosterStatus' AND t.roster_status IS NULL;
UPDATE plp_domain.tournament_participants p
SET roster_snapshots=d.payload->'rosterSnapshots'
FROM plp_runtime.compat_documents d
WHERE d.collection_name='tournamentParticipants' AND d.convex_id=p.convex_id
  AND d.payload ? 'rosterSnapshots' AND p.roster_snapshots IS NULL;
UPDATE plp_domain.tournament_matches m
SET schedule_source=d.payload->>'scheduleSource',
    schedule_revision=CASE WHEN jsonb_typeof(d.payload->'scheduleRevision')='number'
      THEN (d.payload->>'scheduleRevision')::double precision END,
    result_revision=CASE WHEN jsonb_typeof(d.payload->'resultRevision')='number'
      THEN (d.payload->>'resultRevision')::double precision END
FROM plp_runtime.compat_documents d
WHERE d.collection_name='tournamentMatches' AND d.convex_id=m.convex_id;

CREATE TABLE IF NOT EXISTS public.plp_public_tournament_detail_v1 (
  convex_id text PRIMARY KEY,
  detail jsonb NOT NULL CHECK (jsonb_typeof(detail)='object'),
  updated_at_ms double precision NOT NULL
);
ALTER TABLE public.plp_public_tournament_detail_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plp_public_tournament_detail_v1 FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.plp_public_tournament_detail_v1 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.plp_public_tournament_detail_v1 TO anon,authenticated;
DROP POLICY IF EXISTS plp_public_tournament_detail_v1_read
  ON public.plp_public_tournament_detail_v1;
CREATE POLICY plp_public_tournament_detail_v1_read
  ON public.plp_public_tournament_detail_v1
  FOR SELECT TO anon,authenticated USING (true);

CREATE OR REPLACE FUNCTION plp_runtime.build_public_tournament_detail_v1(p_tournament_id text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT pg_catalog.jsonb_build_object(
    'tournament',pg_catalog.jsonb_build_object(
      '_id',t.convex_id,'name',t.name,'participantMode',t.participant_mode,
      'teamSize',t.team_size,'formatPreset',t.format_preset,'status',t.status,
      'activeStageId',t.active_stage_id,'updatedAt',t.updated_at_ms
    ),
    'room',CASE WHEN r.convex_id IS NULL THEN NULL ELSE pg_catalog.jsonb_build_object(
      '_id',r.convex_id,'roomCode',r.room_code,'title',r.title,'status',r.status,
      'maxPlayers',r.max_players,'matchTime',r.match_time,
      'registrationDeadline',r.registration_deadline,
      'registrationDeadlineAt',r.registration_deadline_at,'matchAt',r.match_at,
      'timezoneLabel',r.timezone_label
    ) END,
    'stages',COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        '_id',s.convex_id,'order',s.stage_order,'type',s.type,'name',s.name,
        'status',s.status,
        'participantIds',COALESCE(s.participant_ids,'[]'::jsonb),
        'config',pg_catalog.jsonb_build_object(
          'groupCount',COALESCE(NULLIF(s.config::jsonb->>'groupCount','')::integer,1),
          'balanced',COALESCE(NULLIF(s.config::jsonb->>'balanced','')::boolean,false),
          'pointsWin',COALESCE(NULLIF(s.config::jsonb->>'pointsWin','')::double precision,3),
          'pointsLoss',COALESCE(NULLIF(s.config::jsonb->>'pointsLoss','')::double precision,0)
        )
      ) ORDER BY s.stage_order,s.convex_id)
      FROM plp_domain.tournament_stages s
      WHERE s.tournament_id=t.convex_id
    ),'[]'::jsonb),
    'participants',COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        '_id',p.convex_id,'sourceType',p.source_type,
        'sourceTeamName',p.source_team_name,'displayName',p.display_name,
        'teamIdentity',p.catalog_identity,'seed',p.seed,'group',p.participant_group,
        'qualifyingRank',p.qualifying_rank
      ) ORDER BY p.seed NULLS LAST,p.display_name,p.convex_id)
      FROM plp_domain.tournament_participants p
      WHERE p.tournament_id=t.convex_id AND p.status='selected'
        AND (t.registration_policy IS DISTINCT FROM 'solo_v2' OR t.roster_status='locked')
    ),'[]'::jsonb),
    'matches',COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        '_id',m.convex_id,'stageId',m.stage_id,'matchKey',m.match_key,
        'group',m.match_group,'bracketSection',m.bracket_section,
        'round',m.round,'matchNumber',m.match_number,
        'participantAId',m.participant_a_id,'participantBId',m.participant_b_id,
        'scoreA',m.score_a,'scoreB',m.score_b,
        'winnerParticipantId',m.winner_participant_id,'status',m.status,
        'scheduledAt',m.scheduled_at_ms,'scheduleSource',m.schedule_source,
        'scheduleRevision',m.schedule_revision,'bestOf',m.best_of,
        'nextMatchKey',m.next_match_key,'nextSlot',m.next_slot,
        'loserNextMatchKey',m.loser_next_match_key,'loserNextSlot',m.loser_next_slot
      ) ORDER BY m.round,m.match_number,m.convex_id)
      FROM plp_domain.tournament_matches m
      WHERE m.tournament_id=t.convex_id
    ),'[]'::jsonb)
  )
  FROM plp_domain.tournaments t
  LEFT JOIN plp_domain.rooms r ON r.convex_id=t.room_id
  WHERE t.convex_id=p_tournament_id
    AND t.status NOT IN ('draft','archived')
  LIMIT 1
$function$;
REVOKE ALL ON FUNCTION plp_runtime.build_public_tournament_detail_v1(text)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION plp_runtime.refresh_public_tournament_detail_v1(p_tournament_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE public_detail jsonb;
BEGIN
  public_detail:=plp_runtime.build_public_tournament_detail_v1(p_tournament_id);
  IF public_detail IS NULL THEN
    DELETE FROM public.plp_public_tournament_detail_v1 WHERE convex_id=p_tournament_id;
  ELSE
    INSERT INTO public.plp_public_tournament_detail_v1(convex_id,detail,updated_at_ms)
    VALUES (p_tournament_id,public_detail,(extract(epoch FROM clock_timestamp())*1000)::double precision)
    ON CONFLICT (convex_id) DO UPDATE SET
      detail=EXCLUDED.detail,
      updated_at_ms=EXCLUDED.updated_at_ms;
  END IF;
END
$function$;
REVOKE ALL ON FUNCTION plp_runtime.refresh_public_tournament_detail_v1(text)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION plp_runtime.sync_public_tournament_detail_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE tournament_id text;
BEGIN
  IF TG_TABLE_NAME='rooms' THEN
    IF TG_OP='DELETE' THEN
      FOR tournament_id IN SELECT t.convex_id FROM plp_domain.tournaments t WHERE t.room_id=OLD.convex_id LOOP
        PERFORM plp_runtime.refresh_public_tournament_detail_v1(tournament_id);
      END LOOP;
    ELSE
      FOR tournament_id IN SELECT t.convex_id FROM plp_domain.tournaments t WHERE t.room_id=NEW.convex_id LOOP
        PERFORM plp_runtime.refresh_public_tournament_detail_v1(tournament_id);
      END LOOP;
    END IF;
  ELSIF TG_TABLE_NAME='tournaments' THEN
    IF TG_OP='DELETE' THEN
      PERFORM plp_runtime.refresh_public_tournament_detail_v1(OLD.convex_id);
    ELSE
      PERFORM plp_runtime.refresh_public_tournament_detail_v1(NEW.convex_id);
    END IF;
  ELSIF TG_OP='DELETE' THEN
    PERFORM plp_runtime.refresh_public_tournament_detail_v1(OLD.tournament_id);
  ELSE
    PERFORM plp_runtime.refresh_public_tournament_detail_v1(NEW.tournament_id);
    IF TG_OP='UPDATE' AND OLD.tournament_id IS DISTINCT FROM NEW.tournament_id THEN
      PERFORM plp_runtime.refresh_public_tournament_detail_v1(OLD.tournament_id);
    END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION plp_runtime.sync_public_tournament_detail_v1()
  FROM PUBLIC,anon,authenticated,service_role;

DROP TRIGGER IF EXISTS plp_tournament_detail_tournaments_v1 ON plp_domain.tournaments;
CREATE TRIGGER plp_tournament_detail_tournaments_v1
AFTER INSERT OR UPDATE OR DELETE ON plp_domain.tournaments
FOR EACH ROW EXECUTE FUNCTION plp_runtime.sync_public_tournament_detail_v1();
DROP TRIGGER IF EXISTS plp_tournament_detail_rooms_v1 ON plp_domain.rooms;
CREATE TRIGGER plp_tournament_detail_rooms_v1
AFTER INSERT OR UPDATE OR DELETE ON plp_domain.rooms
FOR EACH ROW EXECUTE FUNCTION plp_runtime.sync_public_tournament_detail_v1();
DROP TRIGGER IF EXISTS plp_tournament_detail_stages_v1 ON plp_domain.tournament_stages;
CREATE TRIGGER plp_tournament_detail_stages_v1
AFTER INSERT OR UPDATE OR DELETE ON plp_domain.tournament_stages
FOR EACH ROW EXECUTE FUNCTION plp_runtime.sync_public_tournament_detail_v1();
DROP TRIGGER IF EXISTS plp_tournament_detail_participants_v1 ON plp_domain.tournament_participants;
CREATE TRIGGER plp_tournament_detail_participants_v1
AFTER INSERT OR UPDATE OR DELETE ON plp_domain.tournament_participants
FOR EACH ROW EXECUTE FUNCTION plp_runtime.sync_public_tournament_detail_v1();
DROP TRIGGER IF EXISTS plp_tournament_detail_matches_v1 ON plp_domain.tournament_matches;
CREATE TRIGGER plp_tournament_detail_matches_v1
AFTER INSERT OR UPDATE OR DELETE ON plp_domain.tournament_matches
FOR EACH ROW EXECUTE FUNCTION plp_runtime.sync_public_tournament_detail_v1();

DO $publication$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public'
      AND tablename='plp_public_tournament_detail_v1'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.plp_public_tournament_detail_v1';
  END IF;
END
$publication$;

INSERT INTO public.plp_public_tournament_detail_v1(convex_id,detail,updated_at_ms)
SELECT t.convex_id,plp_runtime.build_public_tournament_detail_v1(t.convex_id),
  (extract(epoch FROM clock_timestamp())*1000)::double precision
FROM plp_domain.tournaments t
WHERE t.status NOT IN ('draft','archived')
ON CONFLICT (convex_id) DO UPDATE SET
  detail=EXCLUDED.detail,
  updated_at_ms=EXCLUDED.updated_at_ms;

DO $verify$
DECLARE expected_count integer; actual_count integer;
BEGIN
  SELECT count(*) INTO expected_count FROM plp_domain.tournaments
    WHERE status NOT IN ('draft','archived');
  SELECT count(*) INTO actual_count FROM public.plp_public_tournament_detail_v1;
  IF actual_count IS DISTINCT FROM expected_count THEN
    RAISE EXCEPTION 'Public tournament detail count mismatch';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.plp_public_tournament_detail_v1 d
    WHERE jsonb_typeof(d.detail->'stages') IS DISTINCT FROM 'array'
      OR jsonb_typeof(d.detail->'participants') IS DISTINCT FROM 'array'
      OR jsonb_typeof(d.detail->'matches') IS DISTINCT FROM 'array'
  ) THEN RAISE EXCEPTION 'Public tournament detail projection malformed'; END IF;
  IF has_table_privilege('anon','public.plp_public_tournament_detail_v1','INSERT')
    OR has_table_privilege('anon','public.plp_public_tournament_detail_v1','UPDATE')
    OR has_table_privilege('authenticated','public.plp_public_tournament_detail_v1','DELETE')
  THEN RAISE EXCEPTION 'Public tournament detail write grant detected'; END IF;
END
$verify$;

COMMIT;
