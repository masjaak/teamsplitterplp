BEGIN;

CREATE TABLE IF NOT EXISTS plp_domain.profile_update_requests (
  convex_id text PRIMARY KEY,
  profile_id text NOT NULL REFERENCES plp_domain.profiles(convex_id) ON DELETE CASCADE,
  requested_by_profile_id text REFERENCES plp_domain.profiles(convex_id) ON DELETE SET NULL,
  current_snapshot jsonb NOT NULL CHECK (jsonb_typeof(current_snapshot)='object'),
  proposed_changes jsonb NOT NULL CHECK (jsonb_typeof(proposed_changes)='object'),
  changed_fields text[] NOT NULL,
  status text NOT NULL CHECK (status IN ('pending','approved','rejected')),
  submitted_at_ms double precision NOT NULL CHECK (submitted_at_ms>=0),
  reviewed_at_ms double precision CHECK (reviewed_at_ms IS NULL OR reviewed_at_ms>=0),
  reviewed_by text,
  rejection_reason text,
  created_at_ms double precision NOT NULL CHECK (created_at_ms>=0),
  updated_at_ms double precision NOT NULL CHECK (updated_at_ms>=0),
  source_run_id uuid REFERENCES plp_migration.import_runs(run_id) ON DELETE RESTRICT,
  loaded_at timestamptz NOT NULL DEFAULT now(),
  source_payload jsonb NOT NULL CHECK (jsonb_typeof(source_payload)='object'),
  CONSTRAINT profile_update_request_id_matches
    CHECK (NOT (source_payload ? '_id') OR source_payload->>'_id'=convex_id)
);

CREATE INDEX IF NOT EXISTS profile_update_requests_status_submitted_idx
  ON plp_domain.profile_update_requests(status,submitted_at_ms DESC,convex_id);
CREATE INDEX IF NOT EXISTS profile_update_requests_profile_status_idx
  ON plp_domain.profile_update_requests(profile_id,status,submitted_at_ms DESC);
CREATE UNIQUE INDEX IF NOT EXISTS profile_update_requests_one_pending_per_profile_idx
  ON plp_domain.profile_update_requests(profile_id) WHERE status='pending';

ALTER TABLE plp_domain.profile_update_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.profile_update_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON plp_domain.profile_update_requests FROM PUBLIC,anon,authenticated,service_role;

DO $preflight$
DECLARE
  v_run_id uuid;
  v_source_rows bigint;
  v_distinct_ids bigint;
  v_missing_profiles bigint;
  v_invalid_payloads bigint;
  v_existing_mappings bigint;
BEGIN
  SELECT run_id INTO v_run_id
  FROM plp_migration.import_runs
  WHERE status IN ('imported','reconciled')
  ORDER BY completed_at DESC NULLS LAST
  LIMIT 1;
  IF v_run_id IS NULL THEN RAISE EXCEPTION 'No imported profile-update source run'; END IF;

  SELECT count(*),count(DISTINCT source.convex_id),
    count(*) FILTER (WHERE profile.convex_id IS NULL),
    count(*) FILTER (
      WHERE jsonb_typeof(source.payload->'currentSnapshot') IS DISTINCT FROM 'object'
        OR jsonb_typeof(source.payload->'proposedChanges') IS DISTINCT FROM 'object'
        OR jsonb_typeof(source.payload->'changedFields') IS DISTINCT FROM 'array'
        OR source.payload->>'status' NOT IN ('pending','approved','rejected')
        OR source.payload->>'submittedAt' IS NULL
        OR source.payload->>'submittedAt' !~ '^[0-9]+(\.[0-9]+)?$'
        OR source.payload->>'createdAt' IS NULL
        OR source.payload->>'createdAt' !~ '^[0-9]+(\.[0-9]+)?$'
        OR source.payload->>'updatedAt' IS NULL
        OR source.payload->>'updatedAt' !~ '^[0-9]+(\.[0-9]+)?$'
    )
  INTO v_source_rows,v_distinct_ids,v_missing_profiles,v_invalid_payloads
  FROM plp_migration.documents source
  LEFT JOIN plp_domain.profiles profile ON profile.convex_id=source.payload->>'profileId'
  WHERE source.run_id=v_run_id AND source.collection_name='profileUpdateRequests';

  IF v_source_rows<>473 OR v_distinct_ids<>v_source_rows THEN
    RAISE EXCEPTION 'Unexpected profile-update source inventory: rows %, distinct IDs %',v_source_rows,v_distinct_ids;
  END IF;
  IF v_missing_profiles<>0 THEN RAISE EXCEPTION 'Profile-update rows have % missing profile references',v_missing_profiles; END IF;
  IF v_invalid_payloads<>0 THEN RAISE EXCEPTION 'Profile-update rows have % invalid field variants',v_invalid_payloads; END IF;

  SELECT count(*) INTO v_existing_mappings
  FROM plp_migration.id_map mapping
  JOIN plp_migration.documents source USING (run_id,collection_name,convex_id)
  WHERE source.run_id=v_run_id AND source.collection_name='profileUpdateRequests'
    AND (mapping.target_table<>'plp_domain.profile_update_requests' OR mapping.target_id<>source.convex_id);
  IF v_existing_mappings<>0 THEN RAISE EXCEPTION 'Profile-update source IDs already map to another target'; END IF;
END $preflight$;

DO $backfill$
DECLARE v_run_id uuid;
BEGIN
  SELECT run_id INTO v_run_id
  FROM plp_migration.import_runs
  WHERE status IN ('imported','reconciled')
  ORDER BY completed_at DESC NULLS LAST
  LIMIT 1;

  INSERT INTO plp_domain.profile_update_requests(
    convex_id,profile_id,requested_by_profile_id,current_snapshot,proposed_changes,
    changed_fields,status,submitted_at_ms,reviewed_at_ms,reviewed_by,rejection_reason,
    created_at_ms,updated_at_ms,source_run_id,source_payload
  )
  SELECT
    source.convex_id,
    source.payload->>'profileId',
    nullif(source.payload->>'requestedByProfileId',''),
    source.payload->'currentSnapshot',
    source.payload->'proposedChanges',
    ARRAY(SELECT field.value FROM jsonb_array_elements_text(source.payload->'changedFields')
      WITH ORDINALITY AS field(value,ordinality) ORDER BY field.ordinality),
    source.payload->>'status',
    (source.payload->>'submittedAt')::double precision,
    nullif(source.payload->>'reviewedAt','')::double precision,
    source.payload->>'reviewedBy',
    source.payload->>'rejectionReason',
    (source.payload->>'createdAt')::double precision,
    (source.payload->>'updatedAt')::double precision,
    source.run_id,
    source.payload
  FROM plp_migration.documents source
  WHERE source.run_id=v_run_id AND source.collection_name='profileUpdateRequests'
  ON CONFLICT (convex_id) DO NOTHING;

  INSERT INTO plp_migration.id_map(run_id,collection_name,convex_id,target_table,target_id)
  SELECT source.run_id,source.collection_name,source.convex_id,
    'plp_domain.profile_update_requests',source.convex_id
  FROM plp_migration.documents source
  WHERE source.run_id=v_run_id AND source.collection_name='profileUpdateRequests'
  ON CONFLICT (run_id,collection_name,convex_id) DO NOTHING;
END $backfill$;

DO $verify$
DECLARE
  v_source_rows bigint;
  v_target_rows bigint;
  v_mismatches bigint;
BEGIN
  SELECT count(*) INTO v_source_rows
  FROM plp_migration.documents source
  JOIN plp_domain.profile_update_requests target
    ON target.convex_id=source.convex_id AND target.source_run_id=source.run_id
  WHERE source.collection_name='profileUpdateRequests'
    AND source.run_id=target.source_run_id;
  SELECT count(*) INTO v_target_rows
  FROM plp_domain.profile_update_requests
  WHERE source_run_id=(SELECT run_id FROM plp_migration.import_runs
    WHERE status IN ('imported','reconciled') ORDER BY completed_at DESC NULLS LAST LIMIT 1);
  IF v_source_rows<>473 OR v_target_rows<>v_source_rows THEN
    RAISE EXCEPTION 'Profile-update backfill count mismatch: source %, target %',v_source_rows,v_target_rows;
  END IF;

  SELECT count(*) INTO v_mismatches
  FROM plp_migration.documents source
  JOIN plp_domain.profile_update_requests target
    ON target.convex_id=source.convex_id AND target.source_run_id=source.run_id
  WHERE source.collection_name='profileUpdateRequests'
    AND source.run_id=target.source_run_id
    AND (target.source_payload IS DISTINCT FROM source.payload
      OR target.profile_id IS DISTINCT FROM source.payload->>'profileId'
      OR target.current_snapshot IS DISTINCT FROM source.payload->'currentSnapshot'
      OR target.proposed_changes IS DISTINCT FROM source.payload->'proposedChanges'
      OR target.changed_fields IS DISTINCT FROM ARRAY(
        SELECT field.value FROM jsonb_array_elements_text(source.payload->'changedFields')
          WITH ORDINALITY AS field(value,ordinality) ORDER BY field.ordinality
      )
      OR target.status IS DISTINCT FROM source.payload->>'status'
      OR target.submitted_at_ms IS DISTINCT FROM (source.payload->>'submittedAt')::double precision
      OR target.reviewed_at_ms IS DISTINCT FROM nullif(source.payload->>'reviewedAt','')::double precision
      OR target.reviewed_by IS DISTINCT FROM source.payload->>'reviewedBy'
      OR target.rejection_reason IS DISTINCT FROM source.payload->>'rejectionReason'
      OR target.created_at_ms IS DISTINCT FROM (source.payload->>'createdAt')::double precision
      OR target.updated_at_ms IS DISTINCT FROM (source.payload->>'updatedAt')::double precision);
  IF v_mismatches<>0 THEN RAISE EXCEPTION 'Profile-update backfill semantic mismatch: %',v_mismatches; END IF;

  IF has_table_privilege('anon','plp_domain.profile_update_requests','SELECT')
    OR has_table_privilege('authenticated','plp_domain.profile_update_requests','SELECT')
    OR has_table_privilege('service_role','plp_domain.profile_update_requests','SELECT')
    OR (SELECT NOT relrowsecurity OR NOT relforcerowsecurity
      FROM pg_class WHERE oid='plp_domain.profile_update_requests'::regclass)
  THEN RAISE EXCEPTION 'Profile-update projection has unsafe client access'; END IF;
END $verify$;

COMMIT;
