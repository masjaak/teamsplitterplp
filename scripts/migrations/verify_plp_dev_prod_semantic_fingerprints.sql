-- PLP read-only DEV <-> PROD historical JSONB semantic fingerprint.
--
-- Execute on BOTH isolated Supabase projects and compare the 61 returned
-- populated collection_name / documents / semantic_digest rows offline.
-- A raw payload::text hash is misleading: equivalent PostgreSQL JSONB
-- numeric values such as 5 and 5.0 serialize differently after independent
-- imports. This query recursively canonicalizes ALL JSON numeric scalars with
-- trim_scale() while retaining field paths, container types, array positions
-- and scalar values. It does NOT copy data or reveal member records.
--
-- Snapshot-only assurance; never interpret matching digests as proof of
-- live Convex delta sync, auth, all workflow parity or release readiness.
-- MD5 is for accidental import drift detection, not adversarial signatures.
WITH RECURSIVE nodes AS (
 SELECT collection_name,convex_id,ARRAY[]::text[] AS path,payload AS value
 FROM plp_runtime.compat_documents
 UNION ALL
 SELECT n.collection_name,n.convex_id,n.path || child.child_key,child.child_value
 FROM nodes n
 CROSS JOIN LATERAL (
   SELECT key AS child_key,value AS child_value
   FROM jsonb_each(CASE WHEN jsonb_typeof(n.value)='object' THEN n.value ELSE '{}'::jsonb END)
   UNION ALL
   SELECT (ord-1)::text,value
   FROM jsonb_array_elements(CASE WHEN jsonb_typeof(n.value)='array' THEN n.value ELSE '[]'::jsonb END) WITH ORDINALITY AS x(value,ord)
 ) child
), per_doc AS (
 SELECT collection_name,convex_id, md5(string_agg(
 path::text || ':' || jsonb_typeof(value) || ':' ||
 CASE WHEN jsonb_typeof(value)='number' THEN trim_scale((value #>> '{}')::numeric)::text
      WHEN jsonb_typeof(value) IN ('object','array') THEN ''
      ELSE value::text END, '|' ORDER BY path
 )) AS fingerprint
 FROM nodes GROUP BY collection_name,convex_id
)
SELECT collection_name,count(*) AS documents,
       md5(string_agg(fingerprint,'' ORDER BY convex_id)) AS semantic_digest
FROM per_doc GROUP BY collection_name ORDER BY collection_name;
