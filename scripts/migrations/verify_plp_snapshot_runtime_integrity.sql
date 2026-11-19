-- PLP safe read-only snapshot parity check. Run on DEV and PROD.
-- IMPORTANT: this verifies imported snapshot consistency, NOT a live Convex
-- delta sync, live Clerk tokens, complete backend parity, or release readiness.
-- No member IDs or document payloads are returned.
WITH docs AS (
 SELECT count(*)::bigint AS total,
   count(*) FILTER (WHERE d.convex_id IS NULL)::bigint AS missing_source,
   count(*) FILTER (WHERE c.convex_id IS NULL)::bigint AS missing_runtime,
   count(*) FILTER (WHERE d.payload IS DISTINCT FROM c.payload)::bigint AS payload_errors,
   count(*) FILTER (WHERE d.creation_time_ms IS DISTINCT FROM c.creation_time_ms)::bigint AS timestamp_errors
 FROM plp_migration.documents d
 FULL JOIN plp_runtime.compat_documents c USING(collection_name,convex_id)
), media AS (
 SELECT count(*)::bigint AS total,
   count(*) FILTER (WHERE m.convex_storage_id IS NULL OR a.convex_storage_id IS NULL)::bigint AS missing,
   count(*) FILTER (WHERE m.sha256 IS DISTINCT FROM a.sha256 OR m.byte_count IS DISTINCT FROM a.byte_count OR m.r2_bucket IS DISTINCT FROM a.r2_bucket OR m.r2_object_key IS DISTINCT FROM a.r2_object_key)::bigint AS mismatched,
   count(*) FILTER (WHERE m.sha256 IS NULL OR a.sha256 IS NULL)::bigint AS no_sha256,
   count(*) FILTER (WHERE a.public_access_enabled)::bigint AS public_objects
 FROM plp_migration.media_objects m
 FULL JOIN plp_runtime.media_assets a USING(convex_storage_id)
), gates AS (
 SELECT count(*)::int AS total, count(*) FILTER (WHERE status='passed')::int AS passed
 FROM plp_migration.cutover_gates
), jobs AS (
 SELECT count(*) FILTER (WHERE dispatch_enabled OR execution_owner <> 'legacy_convex')::int AS prematurely_activated
 FROM plp_ops.dispatcher_control
)
SELECT docs.total AS documents_compared,docs.missing_source,docs.missing_runtime,docs.payload_errors,docs.timestamp_errors,
 media.total AS media_compared,media.missing,media.mismatched,media.no_sha256,media.public_objects,
 jobs.prematurely_activated,gates.passed AS cutover_gates_passed,gates.total AS cutover_gates_total,
 (docs.total>0 AND docs.missing_source=0 AND docs.missing_runtime=0 AND docs.payload_errors=0 AND docs.timestamp_errors=0
  AND media.total>0 AND media.missing=0 AND media.mismatched=0 AND media.no_sha256=0 AND media.public_objects=0
  AND jobs.prematurely_activated=0) AS snapshot_integrity_passed,
 (gates.total=11 AND gates.passed=11) AS production_cutover_authorized
FROM docs CROSS JOIN media CROSS JOIN gates CROSS JOIN jobs;