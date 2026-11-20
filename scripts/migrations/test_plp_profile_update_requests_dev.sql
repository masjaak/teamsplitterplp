BEGIN;

DO $test$
DECLARE
  v_run_id uuid;
  v_source_rows bigint;
  v_target_rows bigint;
  v_mismatches bigint;
  v_source_status jsonb;
  v_target_status jsonb;
BEGIN
  SELECT run_id INTO v_run_id
  FROM plp_migration.import_runs
  WHERE status IN ('imported','reconciled')
  ORDER BY completed_at DESC NULLS LAST
  LIMIT 1;
  IF v_run_id IS NULL THEN RAISE EXCEPTION 'No reconciled profile-update source run'; END IF;

  SELECT count(*) INTO v_source_rows
  FROM plp_migration.documents
  WHERE run_id=v_run_id AND collection_name='profileUpdateRequests';
  SELECT count(*) INTO v_target_rows FROM plp_domain.profile_update_requests WHERE source_run_id=v_run_id;
  IF v_source_rows <> 473 OR v_target_rows <> v_source_rows THEN
    RAISE EXCEPTION 'Profile update request count mismatch: source %, target %',v_source_rows,v_target_rows;
  END IF;

  SELECT count(*) INTO v_mismatches
  FROM plp_migration.documents source
  LEFT JOIN plp_domain.profile_update_requests target
    ON target.convex_id=source.convex_id AND target.source_run_id=v_run_id
  WHERE source.run_id=v_run_id AND source.collection_name='profileUpdateRequests'
    AND (target.convex_id IS NULL OR target.source_payload IS DISTINCT FROM source.payload
      OR target.profile_id IS DISTINCT FROM source.payload->>'profileId'
      OR target.requested_by_profile_id IS DISTINCT FROM nullif(source.payload->>'requestedByProfileId','')
      OR target.current_snapshot IS DISTINCT FROM source.payload->'currentSnapshot'
      OR target.proposed_changes IS DISTINCT FROM source.payload->'proposedChanges'
      OR target.changed_fields IS DISTINCT FROM ARRAY(
        SELECT field.value FROM jsonb_array_elements_text(source.payload->'changedFields')
          WITH ORDINALITY AS field(value,ordinality) ORDER BY field.ordinality
      )
      OR target.status IS DISTINCT FROM source.payload->>'status'
      OR target.submitted_at_ms IS DISTINCT FROM (source.payload->>'submittedAt')::double precision
      OR target.created_at_ms IS DISTINCT FROM (source.payload->>'createdAt')::double precision
      OR target.reviewed_at_ms IS DISTINCT FROM nullif(source.payload->>'reviewedAt','')::double precision
      OR target.reviewed_by IS DISTINCT FROM source.payload->>'reviewedBy'
      OR target.rejection_reason IS DISTINCT FROM source.payload->>'rejectionReason'
      OR target.updated_at_ms IS DISTINCT FROM (source.payload->>'updatedAt')::double precision);
  IF v_mismatches <> 0 THEN RAISE EXCEPTION 'Profile update request semantic mismatch: %',v_mismatches; END IF;

  SELECT jsonb_object_agg(status,total) INTO v_source_status FROM (
    SELECT payload->>'status' AS status,count(*) AS total
    FROM plp_migration.documents
    WHERE run_id=v_run_id AND collection_name='profileUpdateRequests'
    GROUP BY payload->>'status'
  ) source_status;
  SELECT jsonb_object_agg(status,total) INTO v_target_status FROM (
    SELECT status,count(*) AS total FROM plp_domain.profile_update_requests
    WHERE source_run_id=v_run_id GROUP BY status
  ) target_status;
  IF v_target_status IS DISTINCT FROM v_source_status THEN
    RAISE EXCEPTION 'Profile update request status mismatch: source %, target %',v_source_status,v_target_status;
  END IF;

  IF (SELECT relrowsecurity AND relforcerowsecurity
      FROM pg_class WHERE oid='plp_domain.profile_update_requests'::regclass) IS DISTINCT FROM true
    OR has_table_privilege('anon','plp_domain.profile_update_requests','SELECT')
    OR has_table_privilege('authenticated','plp_domain.profile_update_requests','SELECT')
    OR has_table_privilege('service_role','plp_domain.profile_update_requests','SELECT')
  THEN RAISE EXCEPTION 'Profile update request projection is exposed or lacks forced RLS'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname='plp_domain' AND tablename='profile_update_requests'
      AND indexname='profile_update_requests_profile_status_idx'
  ) THEN RAISE EXCEPTION 'Missing profile/status request index'; END IF;
  IF EXISTS (
    SELECT 1 FROM plp_migration.documents source
    LEFT JOIN plp_migration.id_map mapping USING (run_id,collection_name,convex_id)
    WHERE source.run_id=v_run_id AND source.collection_name='profileUpdateRequests'
      AND (mapping.target_table IS DISTINCT FROM 'plp_domain.profile_update_requests'
        OR mapping.target_id IS DISTINCT FROM source.convex_id)
  ) THEN RAISE EXCEPTION 'Profile update request IDs are not fully reconciled in the migration map'; END IF;
END $test$;

ROLLBACK;
