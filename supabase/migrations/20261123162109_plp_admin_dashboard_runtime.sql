BEGIN;

DO $preflight$
BEGIN
  IF pg_catalog.to_regclass('plp_domain.rooms') IS NULL
    OR pg_catalog.to_regclass('plp_domain.tournaments') IS NULL
    OR pg_catalog.to_regclass('plp_domain.tournament_participants') IS NULL
    OR pg_catalog.to_regclass('plp_migration.cutover_gates') IS NULL
    OR pg_catalog.to_regnamespace('plp_runtime') IS NULL
    OR pg_catalog.to_regprocedure('public.plp_admin_session_v1(text)') IS NULL THEN
    RAISE EXCEPTION 'Canonical admin dashboard source contract is incomplete';
  END IF;
END
$preflight$;

CREATE OR REPLACE FUNCTION plp_runtime.admin_dashboard_timestamp_v1(p_value text)
RETURNS timestamptz
LANGUAGE plpgsql IMMUTABLE SET search_path = '' SET TimeZone = 'UTC' AS $function$
BEGIN
  IF p_value IS NULL OR pg_catalog.btrim(p_value) = '' THEN RETURN NULL; END IF;
  RETURN p_value::timestamptz;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END
$function$;
REVOKE ALL ON FUNCTION plp_runtime.admin_dashboard_timestamp_v1(text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.plp_admin_dashboard_summary_v1(p_admin_token text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  v_session jsonb := public.plp_admin_session_v1(p_admin_token);
  v_now timestamptz := pg_catalog.statement_timestamp();
  v_result jsonb;
BEGIN
  IF v_session IS NULL OR (
    coalesce(v_session #>> '{access,role}', '') <> 'superadmin'
    AND NOT (coalesce(v_session #> '{access,permissions}', '[]'::jsonb) ? 'dashboard')
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'ADMIN_RBAC_FORBIDDEN';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM plp_migration.cutover_gates gate
    WHERE gate.gate_key = 'source_deltas_synced'
      AND gate.status = 'passed'
      AND gate.evidence_ref IS NOT NULL
      AND gate.verified_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'ADMIN_DASHBOARD_SOURCE_NOT_RECONCILED';
  END IF;

  SELECT pg_catalog.jsonb_build_object(
    'activeRooms', (
      SELECT count(*) FROM plp_domain.rooms room
      WHERE room.status IN ('Open', 'Closed')
    ),
    'registrationOpen', (
      SELECT count(*) FROM plp_domain.rooms room
      WHERE room.status NOT IN ('Archived', 'Finished')
        AND (room.registration_starts_at IS NULL OR (
          plp_runtime.admin_dashboard_timestamp_v1(room.registration_starts_at) IS NOT NULL
          AND plp_runtime.admin_dashboard_timestamp_v1(room.registration_starts_at) <= v_now
        ))
        AND room.registration_state IS DISTINCT FROM 'closed'
        AND NOT (room.status = 'Closed' AND room.registration_state IS NULL)
        AND (
          plp_runtime.admin_dashboard_timestamp_v1(
            coalesce(nullif(room.registration_auto_close_at, ''), nullif(room.registration_deadline_at, ''))
          ) IS NULL
          OR plp_runtime.admin_dashboard_timestamp_v1(
            coalesce(nullif(room.registration_auto_close_at, ''), nullif(room.registration_deadline_at, ''))
          ) > v_now
        )
    ),
    'upcomingTournaments', (
      SELECT count(*) FROM plp_domain.tournaments tournament
      JOIN plp_domain.rooms room ON room.convex_id = tournament.room_id
      WHERE tournament.status NOT IN ('archived', 'completed')
        AND (
          plp_runtime.admin_dashboard_timestamp_v1(room.match_at) IS NULL
          OR plp_runtime.admin_dashboard_timestamp_v1(room.match_at) > v_now
        )
    ),
    'participantCount', (
      SELECT count(*) FROM plp_domain.tournament_participants participant
      WHERE participant.status = 'selected'
    ),
    'needsAttention', (
      SELECT count(*) FROM plp_domain.tournaments tournament
      WHERE tournament.status = 'draft'
    )
  ) INTO v_result;

  RETURN v_result;
END
$function$;

REVOKE ALL ON FUNCTION public.plp_admin_dashboard_summary_v1(text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.plp_admin_dashboard_summary_v1(text) TO service_role;

DO $verify$
BEGIN
  IF has_function_privilege('anon', 'public.plp_admin_dashboard_summary_v1(text)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.plp_admin_dashboard_summary_v1(text)', 'EXECUTE')
    OR NOT has_function_privilege('service_role', 'public.plp_admin_dashboard_summary_v1(text)', 'EXECUTE')
    OR NOT (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
      FROM pg_catalog.pg_proc
      WHERE oid = 'public.plp_admin_dashboard_summary_v1(text)'::regprocedure) THEN
    RAISE EXCEPTION 'Admin dashboard summary RPC privilege boundary is incomplete';
  END IF;
END
$verify$;

COMMIT;
