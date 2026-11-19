-- Private verified R2 media registry, separated from migration ledger.
-- NEVER enable a public bucket URL or expose the original storage IDs.
BEGIN;
CREATE TABLE IF NOT EXISTS plp_runtime.media_assets (
  convex_storage_id text PRIMARY KEY,
  r2_bucket text NOT NULL CHECK (r2_bucket IN ('plp-media-dev','plp-media-prod')),
  r2_object_key text NOT NULL UNIQUE,
  mime_type text,
  byte_count bigint NOT NULL CHECK (byte_count >= 0),
  sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  public_access_enabled boolean NOT NULL DEFAULT false
    CHECK (public_access_enabled IS FALSE),
  source_run_id uuid NOT NULL,
  verified_at timestamptz NOT NULL,
  copied_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT plp_runtime_storage_key CHECK(r2_object_key='convex/'||convex_storage_id)
);
ALTER TABLE plp_runtime.media_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_runtime.media_assets FORCE ROW LEVEL SECURITY;
REVOKE ALL ON plp_runtime.media_assets FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON plp_runtime.media_assets TO service_role;
DO $preflight$
DECLARE n int; bytes bigint; bucket_count int;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM plp_migration.import_runs WHERE
  run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
  AND status='imported' AND source_deployment='mellow-ermine-742')
 THEN RAISE EXCEPTION 'Unverified import source';END IF;
 SELECT count(*),coalesce(sum(byte_count),0),count(distinct r2_bucket)
 INTO n,bytes,bucket_count FROM plp_migration.media_objects
 WHERE run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
 AND status='verified' AND sha256 ~ '^[a-f0-9]{64}$'
 AND r2_object_key='convex/'||convex_storage_id;
 IF n<>137 OR bytes<>166028343 OR bucket_count<>1
 THEN RAISE EXCEPTION 'R2 media source integrity or bucket uniqueness mismatch';END IF;
 IF EXISTS(SELECT 1 FROM plp_migration.media_objects
  WHERE run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
  AND (status<>'verified' OR sha256 IS NULL))
 THEN RAISE EXCEPTION 'Unverified media in source ledger';END IF;
 IF (SELECT count(*) FROM plp_runtime.media_assets)<>0
 THEN RAISE EXCEPTION 'Media runtime registry not empty';END IF;
END $preflight$;
INSERT INTO plp_runtime.media_assets(
 convex_storage_id,r2_bucket,r2_object_key,mime_type,byte_count,sha256,
 source_run_id,verified_at
)
SELECT convex_storage_id,r2_bucket,r2_object_key,mime_type,byte_count,sha256,
 run_id,updated_at FROM plp_migration.media_objects
WHERE run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid;
DO $verify$
DECLARE missing int;n int;
BEGIN
 SELECT count(*) INTO n FROM plp_runtime.media_assets;
 IF n<>137 THEN RAISE EXCEPTION 'Media target count mismatch';END IF;
 SELECT count(*) INTO missing FROM plp_runtime.media_assets a
 FULL JOIN plp_migration.media_objects m ON a.convex_storage_id=m.convex_storage_id
 AND m.run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
 WHERE a.convex_storage_id IS NULL OR m.convex_storage_id IS NULL
 OR a.sha256 IS DISTINCT FROM m.sha256 OR a.byte_count IS DISTINCT FROM m.byte_count
 OR a.r2_object_key IS DISTINCT FROM m.r2_object_key;
 IF missing<>0 THEN RAISE EXCEPTION 'Media runtime metadata parity mismatch';END IF;
 IF has_table_privilege('anon','plp_runtime.media_assets','SELECT')
 OR has_table_privilege('authenticated','plp_runtime.media_assets','SELECT')
 OR has_table_privilege('service_role','plp_runtime.media_assets','INSERT')
 THEN RAISE EXCEPTION 'Media runtime unsafe privilege';END IF;
END $verify$;
COMMIT;
