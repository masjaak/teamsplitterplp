BEGIN;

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

CREATE TABLE IF NOT EXISTS plp_app.mabar_settings (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  payload jsonb NOT NULL CHECK (
    jsonb_typeof(payload) = 'object'
    AND payload->>'_id' = id
    AND jsonb_typeof(payload->'registrationStatus') = 'string'
    AND payload->>'registrationStatus' IN ('Open', 'Closed')
    AND jsonb_typeof(payload->'maxPlayers') = 'number'
    AND (payload->>'maxPlayers')::numeric >= 5
    AND jsonb_typeof(payload->'registrationDeadline') = 'string'
    AND jsonb_typeof(payload->'matchTime') = 'string'
    AND jsonb_typeof(payload->'closedMessage') = 'string'
    AND jsonb_typeof(payload->'createdAt') = 'number'
    AND jsonb_typeof(payload->'updatedAt') = 'number'
    AND (NOT (payload ? 'portalStatus') OR payload->>'portalStatus' IN ('open', 'maintenance'))
    AND (NOT (payload ? 'portalMessage') OR jsonb_typeof(payload->'portalMessage') = 'string')
    AND (NOT (payload ? 'portalSubtext') OR jsonb_typeof(payload->'portalSubtext') = 'string')
    AND (NOT (payload ? 'portalUpdatedAt') OR jsonb_typeof(payload->'portalUpdatedAt') = 'number')
  ),
  source_run_id uuid
);

CREATE INDEX IF NOT EXISTS plp_app_mabar_settings_created_at_idx
  ON plp_app.mabar_settings (((payload->>'createdAt')::numeric));

ALTER TABLE plp_app.mabar_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON plp_app.mabar_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON plp_app.mabar_settings TO service_role;

CREATE TABLE IF NOT EXISTS plp_app.merch_settings (
  id text PRIMARY KEY,
  payload jsonb NOT NULL CHECK (
    jsonb_typeof(payload) = 'object'
    AND payload->>'_id' = id
    AND jsonb_typeof(payload->'sourceMode') = 'string'
    AND payload->>'sourceMode' IN ('static_fallback', 'managed')
    AND jsonb_typeof(payload->'updatedAt') = 'number'
    AND (NOT (payload ? 'landingAutoplayEnabled') OR jsonb_typeof(payload->'landingAutoplayEnabled') = 'boolean')
    AND (NOT (payload ? 'landingAutoplayIntervalMs') OR jsonb_typeof(payload->'landingAutoplayIntervalMs') = 'number')
    AND (NOT (payload ? 'orderingMode') OR jsonb_typeof(payload->'orderingMode') = 'string')
    AND (NOT (payload ? 'updatedBy') OR jsonb_typeof(payload->'updatedBy') = 'string')
  ),
  source_run_id uuid
);

CREATE TABLE IF NOT EXISTS plp_app.community_settings (
  id text PRIMARY KEY,
  payload jsonb NOT NULL CHECK (
    jsonb_typeof(payload) = 'object'
    AND payload->>'_id' = id
    AND (NOT (payload ? 'heroImageStorageId') OR jsonb_typeof(payload->'heroImageStorageId') = 'string')
    AND (NOT (payload ? 'heroImageOriginalStorageId') OR jsonb_typeof(payload->'heroImageOriginalStorageId') = 'string')
    AND (NOT (payload ? 'heroImageWebStorageId') OR jsonb_typeof(payload->'heroImageWebStorageId') = 'string')
    AND (NOT (payload ? 'heroImageThumbnailStorageId') OR jsonb_typeof(payload->'heroImageThumbnailStorageId') = 'string')
    AND (NOT (payload ? 'introText') OR jsonb_typeof(payload->'introText') = 'string')
    AND (NOT (payload ? 'sosmedLinks') OR jsonb_typeof(payload->'sosmedLinks') = 'array')
    AND (NOT (payload ? 'adminWhatsappNumber') OR jsonb_typeof(payload->'adminWhatsappNumber') = 'string')
    AND (NOT (payload ? 'championPhotoStorageId') OR jsonb_typeof(payload->'championPhotoStorageId') = 'string')
    AND (NOT (payload ? 'championPhotoOriginalStorageId') OR jsonb_typeof(payload->'championPhotoOriginalStorageId') = 'string')
    AND (NOT (payload ? 'championPhotoWebStorageId') OR jsonb_typeof(payload->'championPhotoWebStorageId') = 'string')
    AND (NOT (payload ? 'championPhotoThumbnailStorageId') OR jsonb_typeof(payload->'championPhotoThumbnailStorageId') = 'string')
    AND (NOT (payload ? 'championTeamName') OR jsonb_typeof(payload->'championTeamName') = 'string')
    AND (NOT (payload ? 'championCaption') OR jsonb_typeof(payload->'championCaption') = 'string')
    AND (NOT (payload ? 'upcomingEvents') OR jsonb_typeof(payload->'upcomingEvents') = 'array')
    AND (NOT (payload ? 'championShowcases') OR jsonb_typeof(payload->'championShowcases') = 'array')
    AND (NOT (payload ? 'updatedAt') OR jsonb_typeof(payload->'updatedAt') = 'number')
  ),
  source_run_id uuid
);

CREATE TABLE IF NOT EXISTS plp_app.community_invite_settings (
  id text PRIMARY KEY,
  payload jsonb NOT NULL CHECK (
    jsonb_typeof(payload) = 'object'
    AND payload->>'_id' = id
    AND payload->>'key' = 'community_invite'
    AND jsonb_typeof(payload->'mode') = 'string'
    AND payload->>'mode' IN ('disabled', 'controlled_test', 'production_enabled')
    AND jsonb_typeof(payload->'updatedBy') = 'string'
    AND jsonb_typeof(payload->'updatedAt') = 'number'
    AND (NOT (payload ? 'controlledProfileIds') OR jsonb_typeof(payload->'controlledProfileIds') = 'array')
    AND (NOT (payload ? 'recipientPolicy') OR payload->>'recipientPolicy' IN ('controlled_allowlist', 'admin_selected'))
    AND (NOT (payload ? 'maxRecipients') OR jsonb_typeof(payload->'maxRecipients') = 'number')
    AND (NOT (payload ? 'lastWebAutomationRunAt') OR jsonb_typeof(payload->'lastWebAutomationRunAt') = 'number')
    AND (NOT (payload ? 'lastWebAutomationCampaignId') OR jsonb_typeof(payload->'lastWebAutomationCampaignId') = 'string')
    AND (NOT (payload ? 'lastWebAutomationResult') OR jsonb_typeof(payload->'lastWebAutomationResult') = 'string')
  ),
  source_run_id uuid
);

CREATE TABLE IF NOT EXISTS plp_app.team_catalog_settings (
  id text PRIMARY KEY,
  payload jsonb NOT NULL CHECK (
    jsonb_typeof(payload) = 'object'
    AND payload->>'_id' = id
    AND jsonb_typeof(payload->'disabledCodes') = 'array'
    AND jsonb_typeof(payload->'updatedAt') = 'number'
  ),
  source_run_id uuid
);

ALTER TABLE plp_app.merch_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_app.community_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_app.community_invite_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_app.team_catalog_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON plp_app.merch_settings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON plp_app.community_settings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON plp_app.community_invite_settings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON plp_app.team_catalog_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON plp_app.merch_settings TO service_role;
GRANT SELECT, INSERT, UPDATE ON plp_app.community_settings TO service_role;
GRANT SELECT, INSERT, UPDATE ON plp_app.community_invite_settings TO service_role;
GRANT SELECT, INSERT, UPDATE ON plp_app.team_catalog_settings TO service_role;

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
  WHERE target.payload IS DISTINCT FROM source.payload
    OR target.source_run_id IS DISTINCT FROM source.source_run_id
  LIMIT 1;

  IF conflict_collection IS NOT NULL THEN
    RAISE EXCEPTION 'source payload conflict for collection % and id %', conflict_collection, conflict_id;
  END IF;
END
$conflicts$;

INSERT INTO plp_app.mabar_settings (id, payload, source_run_id)
SELECT convex_id, payload, source_run_id FROM plp_runtime.compat_documents
WHERE collection_name = 'mabarSettings'
ON CONFLICT (id) DO NOTHING;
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

CREATE OR REPLACE FUNCTION public.plp_settings_v1(p_operation text, p_args jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  current_row plp_app.mabar_settings;
  patch jsonb;
  normalized_status text;
  now_ms bigint := (extract(epoch FROM clock_timestamp()) * 1000)::bigint;
  new_id text;
BEGIN
  IF p_operation = 'getSettings' THEN
    SELECT * INTO current_row
    FROM plp_app.mabar_settings
    ORDER BY (payload->>'createdAt')::numeric, id
    LIMIT 1;
    RETURN current_row.payload;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('plp-mabar-settings', 0));

  IF p_operation = 'ensureDefaultSettings' THEN
    SELECT * INTO current_row
    FROM plp_app.mabar_settings
    ORDER BY (payload->>'createdAt')::numeric, id
    LIMIT 1;
    IF FOUND THEN RETURN to_jsonb(current_row.id); END IF;

    new_id := gen_random_uuid()::text;
    INSERT INTO plp_app.mabar_settings (id, payload)
    VALUES (
      new_id,
      jsonb_build_object(
        '_id', new_id,
        '_creationTime', now_ms,
        'registrationStatus', 'Open',
        'maxPlayers', 50,
        'registrationDeadline', '20.50',
        'matchTime', '21.00',
        'closedMessage', 'Form mabar sudah ditutup. Tunggu admin share hasil split team di grup WhatsApp.',
        'createdAt', now_ms,
        'updatedAt', now_ms
      )
    );
    RETURN to_jsonb(new_id);
  END IF;

  IF public.plp_admin_session_v1(p_args->>'adminToken') IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'ADMIN_SESSION_INVALID';
  END IF;

  SELECT * INTO current_row
  FROM plp_app.mabar_settings
  WHERE id = p_args->>'id'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Settings tidak ditemukan.';
  END IF;

  IF p_operation = 'saveSettings' THEN
    patch := p_args->'patch';
    IF jsonb_typeof(patch) <> 'object' OR EXISTS (
      SELECT 1
      FROM jsonb_object_keys(patch) AS key
      WHERE key <> ALL (ARRAY[
        'registrationStatus', 'maxPlayers', 'registrationDeadline', 'matchTime', 'closedMessage'
      ])
    ) THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Patch settings tidak valid.';
    END IF;
    IF patch ? 'maxPlayers' AND (
      jsonb_typeof(patch->'maxPlayers') <> 'number' OR (patch->>'maxPlayers')::numeric < 5
    ) THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Max players minimal 5.';
    END IF;
    IF patch ? 'registrationStatus' AND patch->>'registrationStatus' NOT IN ('Open', 'Closed') THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Registration status harus Open atau Closed.';
    END IF;
    IF patch ? 'closedMessage' THEN
      IF btrim(patch->>'closedMessage') = '' THEN
        RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Closed message tidak boleh kosong.';
      END IF;
      patch := jsonb_set(patch, '{closedMessage}', to_jsonb(btrim(patch->>'closedMessage')));
    END IF;
  ELSIF p_operation IN ('openRegistration', 'closeRegistration') THEN
    patch := jsonb_build_object(
      'registrationStatus',
      CASE WHEN p_operation = 'openRegistration' THEN 'Open' ELSE 'Closed' END
    );
  ELSIF p_operation = 'setPortalStatus' THEN
    normalized_status := lower(btrim(p_args->>'status'));
    IF normalized_status NOT IN ('open', 'maintenance') THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Status portal harus open atau maintenance.';
    END IF;
    IF length(p_args->>'message') > 120 OR length(p_args->>'subtext') > 240 THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Pesan portal terlalu panjang.';
    END IF;
    current_row.payload := current_row.payload - ARRAY['portalMessage', 'portalSubtext'];
    patch := jsonb_strip_nulls(jsonb_build_object(
      'portalStatus', normalized_status,
      'portalMessage', nullif(btrim(p_args->>'message'), ''),
      'portalSubtext', nullif(btrim(p_args->>'subtext'), ''),
      'portalUpdatedAt', now_ms
    ));
  ELSE
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Unknown settings operation';
  END IF;

  UPDATE plp_app.mabar_settings
  SET payload = current_row.payload || patch || jsonb_build_object('updatedAt', now_ms)
  WHERE id = current_row.id;
  RETURN NULL;
END
$function$;

REVOKE ALL ON FUNCTION public.plp_settings_v1(text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.plp_settings_v1(text, jsonb) TO service_role;

COMMIT;
