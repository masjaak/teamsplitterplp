-- Read-only preflight assertions for the pinned, previously imported PLP snapshot.
-- Run on pakloginpak-dev ONLY before first typed-domain projection.
-- No member data or identifying field values are returned.
DO $$
DECLARE
  expected_records integer;
  orphaned integer;
  target_count integer;
  source_counts jsonb := '{"profiles":873,"rooms":8,"players":412,"tournaments":12,"tournamentStages":22,"tournamentParticipants":256,"tournamentMatches":2638,"publicReviews":75,"landingImageAssets":7}'::jsonb;
  mappings jsonb := '{"profiles":"profiles","rooms":"rooms","players":"players","tournaments":"tournaments","tournamentStages":"tournament_stages","tournamentParticipants":"tournament_participants","tournamentMatches":"tournament_matches","publicReviews":"public_reviews","landingImageAssets":"landing_image_assets"}'::jsonb;
  source_table text;
  target_table text;
  source_run uuid := '9285d269-f05e-41c3-92d7-353559a62d1f'::uuid;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM plp_migration.import_runs
    WHERE run_id=source_run AND status='imported'
      AND source_environment='production'
      AND source_deployment='mellow-ermine-742'
      AND source_git_blob_sha='042a1afb576c2c4d5a5876d393ca09ff5977e6f8'
  ) THEN
    RAISE EXCEPTION 'Pinned source import run not verified';
  END IF;
  FOR source_table,target_table IN SELECT key,value FROM jsonb_each_text(mappings) LOOP
    EXECUTE format('SELECT count(*) FROM plp_migration.documents WHERE run_id=$1 AND collection_name=$2')
      INTO expected_records USING source_run,source_table;
    IF expected_records <> (source_counts->>source_table)::integer THEN
      RAISE EXCEPTION 'Source collection count mismatch for %',source_table;
    END IF;
    EXECUTE format('SELECT count(*) FROM plp_domain.%I',target_table) INTO target_count;
    IF target_count <> 0 THEN
      RAISE EXCEPTION 'Target % already contains rows; refuse duplicate projection',target_table;
    END IF;
  END LOOP;
  SELECT count(*) INTO orphaned
  FROM plp_migration.documents d
  LEFT JOIN plp_migration.documents p ON p.run_id=source_run
   AND p.collection_name='rooms' AND p.convex_id=d.payload->>'roomId'
  WHERE d.run_id=source_run AND d.collection_name='tournaments' AND p.convex_id IS NULL;
  IF orphaned <> 0 THEN
    RAISE EXCEPTION 'Tournament room references are inconsistent';
  END IF;
END $$;
