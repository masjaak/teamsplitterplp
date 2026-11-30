BEGIN;
-- Reads the live runtime store (plp_runtime.documents). The previous version read
-- plp_domain.rooms / compat_documents, which are the frozen 2026-11-26 migration snapshot, so
-- newer rooms never appeared. Also hides test events and events in admin Trash.
-- Output shape is unchanged.
CREATE OR REPLACE FUNCTION public.plp_public_tournament_list_v1()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT coalesce(pg_catalog.jsonb_agg(item ORDER BY created DESC), '[]'::jsonb)
  FROM (
    SELECT (room.payload->>'createdAt')::double precision AS created, pg_catalog.jsonb_build_object(
      'id', room.convex_id,
      'title', room.payload->>'title',
      'status', room.payload->>'status',
      'matchLabel', room.payload->>'matchTime',
      'timezoneLabel', room.payload->>'timezoneLabel',
      'champion', bracket.payload->>'championTeamName',
      'bracketStatus', bracket.payload->>'status'
    ) AS item
    FROM plp_runtime.documents room
    LEFT JOIN LATERAL (
      SELECT d.payload FROM plp_runtime.documents d
      WHERE d.collection_name = 'brackets' AND d.payload->>'roomCode' = room.payload->>'roomCode'
      ORDER BY d.creation_time_ms
      LIMIT 1
    ) bracket ON true
    WHERE room.collection_name = 'rooms'
      AND coalesce(room.payload->>'isTestEvent', 'false') <> 'true'
      AND room.payload->>'deletedAt' IS NULL
    ORDER BY (room.payload->>'createdAt')::double precision DESC
    LIMIT 12
  ) rows;
$function$;

REVOKE ALL ON FUNCTION public.plp_public_tournament_list_v1() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.plp_public_tournament_list_v1() TO anon, authenticated;
COMMIT;
