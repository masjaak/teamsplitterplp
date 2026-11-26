DO $authorization$
DECLARE
  v_message text;
BEGIN
  BEGIN
    PERFORM public.plp_admin_dashboard_summary_v1('not-a-valid-session-token');
    RAISE EXCEPTION 'Dashboard summary accepted an invalid admin session';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
    IF v_message <> 'ADMIN_RBAC_FORBIDDEN' THEN
      RAISE EXCEPTION 'Unexpected dashboard authorization error: %', v_message;
    END IF;
  END;

  IF has_function_privilege('anon', 'public.plp_admin_dashboard_summary_v1(text)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.plp_admin_dashboard_summary_v1(text)', 'EXECUTE')
    OR NOT has_function_privilege('service_role', 'public.plp_admin_dashboard_summary_v1(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Dashboard summary execute grants are unsafe';
  END IF;
END
$authorization$;

DO $authenticated_readback$
DECLARE
  v_token text := nullif(pg_catalog.current_setting('plp.test_admin_token', true), '');
  v_summary jsonb;
  v_source_ready boolean;
  v_message text;
BEGIN
  IF v_token IS NULL THEN
    RAISE NOTICE 'Authenticated dashboard readback skipped: set plp.test_admin_token to a real DEV admin session.';
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM plp_migration.cutover_gates gate
    WHERE gate.gate_key = 'source_deltas_synced'
      AND gate.status = 'passed'
      AND gate.evidence_ref IS NOT NULL
      AND gate.verified_at IS NOT NULL
  ) INTO v_source_ready;

  IF NOT v_source_ready THEN
    BEGIN
      PERFORM public.plp_admin_dashboard_summary_v1(v_token);
      RAISE EXCEPTION 'Dashboard summary returned before source delta verification';
    EXCEPTION WHEN SQLSTATE '55000' THEN
      GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
      IF v_message <> 'ADMIN_DASHBOARD_SOURCE_NOT_RECONCILED' THEN
        RAISE EXCEPTION 'Unexpected dashboard source-gate error: %', v_message;
      END IF;
    END;
    RETURN;
  END IF;

  v_summary := public.plp_admin_dashboard_summary_v1(v_token);
  IF jsonb_typeof(v_summary) <> 'object'
    OR jsonb_typeof(v_summary->'activeRooms') <> 'number'
    OR jsonb_typeof(v_summary->'registrationOpen') <> 'number'
    OR jsonb_typeof(v_summary->'upcomingTournaments') <> 'number'
    OR jsonb_typeof(v_summary->'participantCount') <> 'number'
    OR jsonb_typeof(v_summary->'needsAttention') <> 'number' THEN
    RAISE EXCEPTION 'Authenticated dashboard response does not match the canonical contract';
  END IF;
END
$authenticated_readback$;
