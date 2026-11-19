-- Private Supabase compatibility document store for ALL 71 PLP collections.
-- This is an audited, immutable 2026-11-17 staging copy, NOT a live API cutover.
-- Never expose this schema through PostgREST / Data API.
-- Onboarding, auth, writes, and external workers still require real contract parity.
BEGIN;
CREATE SCHEMA IF NOT EXISTS plp_runtime;
REVOKE ALL ON SCHEMA plp_runtime FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA plp_runtime TO service_role;

CREATE TABLE IF NOT EXISTS plp_runtime.compat_documents (
  collection_name text NOT NULL CHECK (collection_name ~ '^[A-Za-z][A-Za-z0-9_]*$'),
  convex_id text NOT NULL,
  creation_time_ms double precision,
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object' AND payload->>'_id' = convex_id),
  source_run_id uuid NOT NULL,
  origin text NOT NULL DEFAULT 'convex_verified_snapshot'
    CHECK(origin = 'convex_verified_snapshot'),
  copied_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (collection_name,convex_id)
);
CREATE INDEX IF NOT EXISTS plp_runtime_compat_collection_time_idx
 ON plp_runtime.compat_documents(collection_name,creation_time_ms DESC);

ALTER TABLE plp_runtime.compat_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_runtime.compat_documents FORCE ROW LEVEL SECURITY;
REVOKE ALL ON plp_runtime.compat_documents FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON plp_runtime.compat_documents TO service_role;

DO $preflight$
DECLARE n integer; collection_count integer; dest integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM plp_migration.import_runs
    WHERE run_id = '9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
      AND status = 'imported'
      AND source_deployment = 'mellow-ermine-742'
      AND source_environment = 'production'
  ) THEN RAISE EXCEPTION 'PLP verified snapshot import missing'; END IF;
  SELECT count(*),count(distinct collection_name)
  INTO n,collection_count
  FROM plp_migration.documents
  WHERE run_id = '9285d269-f05e-41c3-92d7-353559a62d1f'::uuid;
  IF n <> 63571 OR collection_count <> 61 THEN
    RAISE EXCEPTION 'Source document inventory mismatch'; END IF;
  IF (SELECT count(*) FROM plp_migration.collections) <> 71 THEN
    RAISE EXCEPTION 'Source collection registry mismatch'; END IF;
  SELECT count(*) INTO dest FROM plp_runtime.compat_documents;
  IF dest <> 0 THEN RAISE EXCEPTION 'Existing runtime compatibility data; refusing overwrite'; END IF;
  IF EXISTS (SELECT 1 FROM plp_migration.documents
    WHERE run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
    AND payload->>'_id' IS DISTINCT FROM convex_id
  ) THEN RAISE EXCEPTION 'Source Convex IDs mismatch'; END IF;
END $preflight$;

INSERT INTO plp_runtime.compat_documents (
  collection_name,convex_id,creation_time_ms,payload,source_run_id
)
SELECT collection_name,convex_id,creation_time_ms,payload,run_id
FROM plp_migration.documents
WHERE run_id = '9285d269-f05e-41c3-92d7-353559a62d1f'::uuid;

DO $verify$
DECLARE copied integer; differences integer;
BEGIN
 SELECT count(*) INTO copied FROM plp_runtime.compat_documents;
 IF copied <> 63571 THEN RAISE EXCEPTION 'Destination count mismatch'; END IF;
 SELECT count(*) INTO differences FROM plp_migration.documents s
 FULL JOIN plp_runtime.compat_documents d ON
   s.collection_name=d.collection_name AND s.convex_id=d.convex_id
 WHERE (s.run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid OR s.run_id IS NULL)
 AND (s.convex_id IS NULL OR d.convex_id IS NULL OR
      s.payload IS DISTINCT FROM d.payload OR
      s.creation_time_ms IS DISTINCT FROM d.creation_time_ms OR
      s.run_id IS DISTINCT FROM d.source_run_id);
 IF differences <> 0 THEN RAISE EXCEPTION 'Source-vs-destination full payload mismatch'; END IF;
 IF has_table_privilege('anon','plp_runtime.compat_documents','SELECT')
   OR has_table_privilege('authenticated','plp_runtime.compat_documents','SELECT')
   OR has_table_privilege('service_role','plp_runtime.compat_documents','UPDATE')
   OR has_table_privilege('service_role','plp_runtime.compat_documents','INSERT')
   OR has_table_privilege('service_role','plp_runtime.compat_documents','DELETE')
 THEN RAISE EXCEPTION 'Unsafe runtime compatibility access grants'; END IF;
END $verify$;
COMMIT;
