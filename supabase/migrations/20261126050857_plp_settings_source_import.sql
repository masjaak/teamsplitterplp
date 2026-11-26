BEGIN;

LOCK TABLE plp_app.mabar_settings, plp_app.merch_settings,
  plp_app.community_settings, plp_app.community_invite_settings,
  plp_app.team_catalog_settings IN SHARE ROW EXCLUSIVE MODE;

DO $preflight$
DECLARE
  source_count bigint;
  source_collection text;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM plp_migration.cutover_gates
    WHERE gate_key = 'source_deltas_synced'
      AND status = 'passed'
      AND evidence_ref IS NOT NULL
      AND verified_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Final source delta reconciliation is required before importing settings.';
  END IF;

  SELECT count(*) INTO source_count
  FROM plp_runtime.compat_documents
  WHERE collection_name = 'mabarSettings';
  IF source_count <> 1 THEN
    RAISE EXCEPTION 'Expected exactly one reconciled mabarSettings document; found %.', source_count;
  END IF;

  FOREACH source_collection IN ARRAY ARRAY[
    'merchSettings', 'communitySettings', 'communityInviteSettings', 'teamCatalogSettings'
  ] LOOP
    SELECT count(*) INTO source_count
    FROM plp_runtime.compat_documents
    WHERE collection_name = source_collection;
    IF source_count <> 1 THEN
      RAISE EXCEPTION 'Expected exactly one reconciled % document; found %.', source_collection, source_count;
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM plp_runtime.compat_documents
    WHERE collection_name = ANY (ARRAY[
      'mabarSettings', 'merchSettings', 'communitySettings',
      'communityInviteSettings', 'teamCatalogSettings'
    ])
      AND (jsonb_typeof(payload) <> 'object' OR payload->>'_id' IS DISTINCT FROM convex_id)
  ) THEN
    RAISE EXCEPTION 'A settings source document has an invalid object payload or mismatched Convex id.';
  END IF;
END
$preflight$;

DO $conflicts$
DECLARE
  conflict_collection text;
  conflict_id text;
BEGIN
  WITH source_documents AS (
    SELECT collection_name, convex_id AS id, payload, source_run_id
    FROM plp_runtime.compat_documents
    WHERE collection_name = ANY (ARRAY[
      'mabarSettings', 'merchSettings', 'communitySettings',
      'communityInviteSettings', 'teamCatalogSettings'
    ])
  ), target_documents AS (
    SELECT 'mabarSettings'::text AS collection_name, id, payload, source_run_id FROM plp_app.mabar_settings
    UNION ALL
    SELECT 'merchSettings', id, payload, source_run_id FROM plp_app.merch_settings
    UNION ALL
    SELECT 'communitySettings', id, payload, source_run_id FROM plp_app.community_settings
    UNION ALL
    SELECT 'communityInviteSettings', id, payload, source_run_id FROM plp_app.community_invite_settings
    UNION ALL
    SELECT 'teamCatalogSettings', id, payload, source_run_id FROM plp_app.team_catalog_settings
  )
  SELECT source.collection_name, source.id
  INTO conflict_collection, conflict_id
  FROM source_documents source
  JOIN target_documents target USING (collection_name, id)
  WHERE target.source_run_id IS DISTINCT FROM source.source_run_id
    OR CASE
      WHEN source.collection_name = 'mabarSettings' THEN
        (target.payload - ARRAY['updatedAt', 'portalUpdatedAt']) IS DISTINCT FROM
        (source.payload - ARRAY['updatedAt', 'portalUpdatedAt'])
      ELSE target.payload IS DISTINCT FROM source.payload
    END
  LIMIT 1;

  IF conflict_collection IS NOT NULL THEN
    RAISE EXCEPTION 'source payload conflict for collection % and id %', conflict_collection, conflict_id;
  END IF;
END
$conflicts$;

INSERT INTO plp_app.mabar_settings (id, payload, source_run_id)
SELECT convex_id, payload, source_run_id FROM plp_runtime.compat_documents
WHERE collection_name = 'mabarSettings'
ON CONFLICT (id) DO UPDATE
SET payload = CASE
  WHEN plp_app.mabar_settings.payload ? 'portalUpdatedAt'
    OR EXCLUDED.payload ? 'portalUpdatedAt'
  THEN jsonb_set(
    plp_app.mabar_settings.payload || jsonb_build_object(
      'updatedAt', greatest(
        (plp_app.mabar_settings.payload->>'updatedAt')::numeric,
        (EXCLUDED.payload->>'updatedAt')::numeric
      )
    ),
    '{portalUpdatedAt}',
    to_jsonb(greatest(
      coalesce((plp_app.mabar_settings.payload->>'portalUpdatedAt')::numeric, '-Infinity'::numeric),
      coalesce((EXCLUDED.payload->>'portalUpdatedAt')::numeric, '-Infinity'::numeric)
    )),
    true
  )
  ELSE plp_app.mabar_settings.payload || jsonb_build_object(
    'updatedAt', greatest(
      (plp_app.mabar_settings.payload->>'updatedAt')::numeric,
      (EXCLUDED.payload->>'updatedAt')::numeric
    )
  )
END
WHERE plp_app.mabar_settings.source_run_id IS NOT DISTINCT FROM EXCLUDED.source_run_id
  AND (plp_app.mabar_settings.payload - ARRAY['updatedAt', 'portalUpdatedAt']) IS NOT DISTINCT FROM
    (EXCLUDED.payload - ARRAY['updatedAt', 'portalUpdatedAt']);
INSERT INTO plp_app.merch_settings (id, payload, source_run_id)
SELECT convex_id, payload, source_run_id FROM plp_runtime.compat_documents
WHERE collection_name = 'merchSettings'
ON CONFLICT (id) DO NOTHING;
INSERT INTO plp_app.community_settings (id, payload, source_run_id)
SELECT convex_id, payload, source_run_id FROM plp_runtime.compat_documents
WHERE collection_name = 'communitySettings'
ON CONFLICT (id) DO NOTHING;
INSERT INTO plp_app.community_invite_settings (id, payload, source_run_id)
SELECT convex_id, payload, source_run_id FROM plp_runtime.compat_documents
WHERE collection_name = 'communityInviteSettings'
ON CONFLICT (id) DO NOTHING;
INSERT INTO plp_app.team_catalog_settings (id, payload, source_run_id)
SELECT convex_id, payload, source_run_id FROM plp_runtime.compat_documents
WHERE collection_name = 'teamCatalogSettings'
ON CONFLICT (id) DO NOTHING;

COMMIT;
