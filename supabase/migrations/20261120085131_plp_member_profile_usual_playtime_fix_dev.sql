BEGIN;

ALTER TABLE plp_domain.profiles
  ADD COLUMN IF NOT EXISTS usual_play_time text;

DO $preflight$
DECLARE profile_rows integer; source_rows integer;
BEGIN
  SELECT count(*) INTO profile_rows FROM plp_domain.profiles;
  SELECT count(*) INTO source_rows
  FROM plp_runtime.compat_documents
  WHERE collection_name='profiles';
  IF profile_rows <> 873 OR source_rows <> 873 THEN
    RAISE EXCEPTION 'PLP DEV profile snapshot changed before usual play-time backfill';
  END IF;
END $preflight$;

UPDATE plp_domain.profiles profile
SET usual_play_time = source.payload->>'usualPlayTime'
FROM plp_runtime.compat_documents source
WHERE source.collection_name='profiles'
  AND source.convex_id=profile.convex_id;

DO $verify$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM plp_domain.profiles profile
    JOIN plp_runtime.compat_documents source
      ON source.collection_name='profiles'
      AND source.convex_id=profile.convex_id
    WHERE profile.usual_play_time IS DISTINCT FROM source.payload->>'usualPlayTime'
  ) THEN
    RAISE EXCEPTION 'PLP DEV profile usual play-time parity failed';
  END IF;
END $verify$;

COMMIT;
