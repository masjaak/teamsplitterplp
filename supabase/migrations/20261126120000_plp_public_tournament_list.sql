BEGIN;
-- Port of convex/publicContent.ts publicTournamentList: 12 newest rooms with their
-- bracket champion/status. Brackets are read from source documents until the
-- bracket domain is migrated (no Supabase writer exists for them yet).
CREATE OR REPLACE FUNCTION public.plp_public_tournament_list_v1()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT coalesce(pg_catalog.jsonb_agg(item ORDER BY created DESC), '[]'::jsonb)
  FROM (
    SELECT room.created_at_ms AS created, pg_catalog.jsonb_build_object(
      'id', room.convex_id,
      'title', room.title,
      'status', room.status,
      'matchLabel', room.match_time,
      'timezoneLabel', room.timezone_label,
      'champion', bracket.payload->>'championTeamName',
      'bracketStatus', bracket.payload->>'status'
    ) AS item
    FROM plp_domain.rooms room
    LEFT JOIN LATERAL (
      SELECT d.payload FROM plp_runtime.compat_documents d
      WHERE d.collection_name = 'brackets' AND d.payload->>'roomCode' = room.room_code
      ORDER BY (d.payload->>'_creationTime')::numeric
      LIMIT 1
    ) bracket ON true
    ORDER BY room.created_at_ms DESC
    LIMIT 12
  ) rows;
$function$;

REVOKE ALL ON FUNCTION public.plp_public_tournament_list_v1() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.plp_public_tournament_list_v1() TO anon, authenticated;
COMMIT;
