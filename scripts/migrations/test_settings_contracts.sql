-- Run after the PLP settings migration in DEV. All fixture writes roll back.
BEGIN;
DO $contracts$
DECLARE actual jsonb;
BEGIN
  ASSERT NOT EXISTS (
    SELECT 1
    FROM plp_runtime.compat_documents source
    WHERE source.collection_name = 'merchSettings'
      AND NOT EXISTS (
        SELECT 1 FROM plp_app.merch_settings target
        WHERE target.id = source.convex_id
          AND target.payload = source.payload
          AND target.source_run_id IS NOT DISTINCT FROM source.source_run_id
      )
  ), 'merchSettings source payload changed';
  ASSERT NOT EXISTS (
    SELECT 1
    FROM plp_runtime.compat_documents source
    WHERE source.collection_name = 'communitySettings'
      AND NOT EXISTS (
        SELECT 1 FROM plp_app.community_settings target
        WHERE target.id = source.convex_id
          AND target.payload = source.payload
          AND target.source_run_id IS NOT DISTINCT FROM source.source_run_id
      )
  ), 'communitySettings source payload changed';
  ASSERT NOT EXISTS (
    SELECT 1
    FROM plp_runtime.compat_documents source
    WHERE source.collection_name = 'communityInviteSettings'
      AND NOT EXISTS (
        SELECT 1 FROM plp_app.community_invite_settings target
        WHERE target.id = source.convex_id
          AND target.payload = source.payload
          AND target.source_run_id IS NOT DISTINCT FROM source.source_run_id
      )
  ), 'communityInviteSettings source payload changed';
  ASSERT NOT EXISTS (
    SELECT 1
    FROM plp_runtime.compat_documents source
    WHERE source.collection_name = 'teamCatalogSettings'
      AND NOT EXISTS (
        SELECT 1 FROM plp_app.team_catalog_settings target
        WHERE target.id = source.convex_id
          AND target.payload = source.payload
          AND target.source_run_id IS NOT DISTINCT FROM source.source_run_id
      )
  ), 'teamCatalogSettings source payload changed';
  ASSERT (SELECT count(*) FROM plp_runtime.compat_documents WHERE collection_name = 'mabarSettings') = 1;
  ASSERT (SELECT count(*) FROM plp_runtime.compat_documents WHERE collection_name = 'merchSettings') = 1;
  ASSERT (SELECT count(*) FROM plp_runtime.compat_documents WHERE collection_name = 'communitySettings') = 1;
  ASSERT (SELECT count(*) FROM plp_runtime.compat_documents WHERE collection_name = 'communityInviteSettings') = 1;
  ASSERT (SELECT count(*) FROM plp_runtime.compat_documents WHERE collection_name = 'teamCatalogSettings') = 1;

  INSERT INTO plp_app.merch_settings (id, payload)
  VALUES (
    'fixture-merch-settings',
    '{"_id":"fixture-merch-settings","sourceMode":"managed","landingAutoplayEnabled":false,"landingAutoplayIntervalMs":8000,"orderingMode":"disabled","updatedAt":1}'::jsonb
  );
  SELECT payload INTO actual FROM plp_app.merch_settings WHERE id = 'fixture-merch-settings';
  ASSERT actual = '{"_id":"fixture-merch-settings","sourceMode":"managed","landingAutoplayEnabled":false,"landingAutoplayIntervalMs":8000,"orderingMode":"disabled","updatedAt":1}'::jsonb;

  INSERT INTO plp_app.community_settings (id, payload)
  VALUES (
    'fixture-community-settings',
    '{"_id":"fixture-community-settings","heroImageStorageId":"storage:hero","introText":"PLP","sosmedLinks":[{"platform":"instagram","username":"pakloginpak","url":"https://instagram.com/pakloginpak"}],"adminWhatsappNumber":"+6281234567890","championPhotoStorageId":"storage:champion","upcomingEvents":[{"id":"event-1","title":"Mabar","imageStorageId":"storage:event","mobileImageStorageId":"storage:event-mobile","isActive":true,"sortOrder":0,"createdAt":1,"updatedAt":1}],"championShowcases":[{"id":"season-1","seasonLabel":"Season 1","title":"Champion","championTeamName":"PLP","imageStorageId":"storage:showcase","mobileImageStorageId":"storage:showcase-mobile","isActive":true,"sortOrder":0,"createdAt":1,"updatedAt":1}],"updatedAt":1}'::jsonb
  );
  SELECT payload INTO actual FROM plp_app.community_settings WHERE id = 'fixture-community-settings';
  ASSERT actual->>'introText' = 'PLP'
    AND actual->>'heroImageStorageId' = 'storage:hero'
    AND actual->>'championPhotoStorageId' = 'storage:champion'
    AND actual->'sosmedLinks'->0->>'url' = 'https://instagram.com/pakloginpak'
    AND actual->'upcomingEvents'->0->>'mobileImageStorageId' = 'storage:event-mobile'
    AND actual->'championShowcases'->0->>'championTeamName' = 'PLP'
    AND actual->'championShowcases'->0->>'mobileImageStorageId' = 'storage:showcase-mobile';

  INSERT INTO plp_app.community_invite_settings (id, payload)
  VALUES (
    'fixture-community-invite-settings',
    '{"_id":"fixture-community-invite-settings","key":"community_invite","mode":"controlled_test","controlledProfileIds":["profiles:fixture"],"recipientPolicy":"controlled_allowlist","maxRecipients":500,"lastWebAutomationTelemetry":[{"state":"legacy","count":1}],"updatedBy":"Fixture","updatedAt":1}'::jsonb
  );
  SELECT payload INTO actual FROM plp_app.community_invite_settings WHERE id = 'fixture-community-invite-settings';
  ASSERT actual->>'key' = 'community_invite'
    AND actual->>'mode' = 'controlled_test'
    AND actual->'controlledProfileIds'->>0 = 'profiles:fixture'
    AND actual->'lastWebAutomationTelemetry'->0->>'state' = 'legacy'
    AND (actual->>'maxRecipients')::integer = 500;

  INSERT INTO plp_app.team_catalog_settings (id, payload)
  VALUES (
    'fixture-team-catalog-settings',
    '{"_id":"fixture-team-catalog-settings","disabledCodes":["AURA","EVOS"],"updatedAt":1}'::jsonb
  );
  SELECT payload INTO actual FROM plp_app.team_catalog_settings WHERE id = 'fixture-team-catalog-settings';
  ASSERT actual->'disabledCodes' = '["AURA","EVOS"]'::jsonb;

  BEGIN
    INSERT INTO plp_app.merch_settings (id, payload)
    VALUES ('fixture-invalid-merch', '{"_id":"fixture-invalid-merch","sourceMode":"unknown","updatedAt":1}'::jsonb);
    RAISE EXCEPTION 'Invalid merch sourceMode was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO plp_app.community_settings (id, payload)
    VALUES ('fixture-invalid-community', '{"_id":"fixture-invalid-community","sosmedLinks":"invalid"}'::jsonb);
    RAISE EXCEPTION 'Invalid community sosmedLinks was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO plp_app.community_invite_settings (id, payload)
    VALUES ('fixture-invalid-invite', '{"_id":"fixture-invalid-invite","key":"community_invite","mode":"enabled","updatedBy":"Fixture","updatedAt":1}'::jsonb);
    RAISE EXCEPTION 'Invalid community invite mode was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO plp_app.team_catalog_settings (id, payload)
    VALUES ('fixture-invalid-team-catalog', '{"_id":"fixture-invalid-team-catalog","disabledCodes":"AURA","updatedAt":1}'::jsonb);
    RAISE EXCEPTION 'Invalid disabledCodes was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  ASSERT NOT has_table_privilege('anon', 'plp_app.merch_settings', 'SELECT');
  ASSERT NOT has_table_privilege('authenticated', 'plp_app.community_settings', 'INSERT');
  ASSERT NOT has_table_privilege('anon', 'plp_app.community_invite_settings', 'UPDATE');
  ASSERT NOT has_table_privilege('authenticated', 'plp_app.team_catalog_settings', 'DELETE');
END
$contracts$;
ROLLBACK;
