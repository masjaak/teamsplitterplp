-- PLP DEV: data-only Hermes outbound event projection. NEVER dispatch from this table.
-- Preserves dedupe and provenance without enabling a second sender.
BEGIN;
CREATE SCHEMA IF NOT EXISTS plp_ops;
REVOKE ALL ON SCHEMA plp_ops FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA plp_ops TO service_role;
CREATE TABLE IF NOT EXISTS plp_ops.hermes_outbound_events (
  convex_id text PRIMARY KEY,
  source_run_id uuid NOT NULL,
  agent_id text NOT NULL,
  event_type text NOT NULL,
  category text NOT NULL,
  dedupe_key text NOT NULL,
  target text NOT NULL,
  status text NOT NULL CHECK(status IN('pending','processing','delivered','retry','failed','suppressed')),
  event_payload jsonb NOT NULL,
  payload_version numeric NOT NULL,
  created_at_ms numeric NOT NULL,
  available_at_ms numeric NOT NULL,
  leased_at_ms numeric NOT NULL,
  lease_expires_at_ms numeric NOT NULL,
  lease_token text NOT NULL,
  delivered_at_ms numeric,
  attempt_count numeric NOT NULL CHECK (attempt_count>=0),
  last_attempt_at_ms numeric,
  last_error_code text,
  last_error_summary text,
  source_document jsonb NOT NULL,
  dispatch_enabled boolean NOT NULL DEFAULT false CHECK (dispatch_enabled IS FALSE),
  execution_owner text NOT NULL DEFAULT 'legacy_convex' CHECK(execution_owner='legacy_convex'),
  ingested_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT plp_hermes_outbound_agent_dedupe UNIQUE(agent_id,dedupe_key)
);
CREATE INDEX IF NOT EXISTS plp_hermes_outbound_status_idx
 ON plp_ops.hermes_outbound_events(agent_id,status,available_at_ms);
ALTER TABLE plp_ops.hermes_outbound_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_ops.hermes_outbound_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON plp_ops.hermes_outbound_events FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON plp_ops.hermes_outbound_events TO service_role;
DO $preflight$
DECLARE n int; unique_pairs int; existing int;bad int;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM plp_migration.import_runs
  WHERE run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
    AND source_deployment='mellow-ermine-742' AND status='imported')
  THEN RAISE EXCEPTION 'Wrong PLP source snapshot'; END IF;
  SELECT count(*),count(distinct (payload->>'agentId',payload->>'dedupeKey')),
  count(*) FILTER (WHERE jsonb_typeof(payload->'attemptCount') <> 'number'
  OR jsonb_typeof(payload->'payloadVersion') <> 'number')
  INTO n,unique_pairs,bad FROM plp_migration.documents
  WHERE run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
    AND collection_name='hermesOutboundEvents';
  SELECT count(*) INTO existing FROM plp_ops.hermes_outbound_events;
  IF n<>591 OR unique_pairs<>591 OR bad<>0 OR existing<>0
  THEN RAISE EXCEPTION 'Hermes source inventory, dedupe or target parity failed'; END IF;
END $preflight$;
INSERT INTO plp_ops.hermes_outbound_events(
convex_id,source_run_id,agent_id,event_type,category,dedupe_key,target,status,
event_payload,payload_version,created_at_ms,available_at_ms,leased_at_ms,
lease_expires_at_ms,lease_token,delivered_at_ms,attempt_count,last_attempt_at_ms,
last_error_code,last_error_summary,source_document)
SELECT d.convex_id,d.run_id,p->>'agentId',p->>'eventType',
p->>'category',p->>'dedupeKey',p->>'target',p->>'status',
p->'payload',(p->>'payloadVersion')::numeric,(p->>'createdAt')::numeric,
(p->>'availableAt')::numeric,(p->>'leasedAt')::numeric,
(p->>'leaseExpiresAt')::numeric,p->>'leaseToken',
(p->>'deliveredAt')::numeric,(p->>'attemptCount')::numeric,
(p->>'lastAttemptAt')::numeric,p->>'lastErrorCode',p->>'lastErrorSummary',p
FROM plp_migration.documents d CROSS JOIN LATERAL (SELECT d.payload AS p) source
WHERE d.run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
AND d.collection_name='hermesOutboundEvents';
DO $verify$
DECLARE n int;bad int;
BEGIN
 SELECT count(*),count(*) FILTER(WHERE dispatch_enabled OR execution_owner<>'legacy_convex')
 INTO n,bad FROM plp_ops.hermes_outbound_events;
 IF n<>591 OR bad<>0 THEN RAISE EXCEPTION 'Hermes projection or dispatch disabled invariant failed'; END IF;
 IF EXISTS(
 SELECT 1 FROM plp_ops.hermes_outbound_events t
 FULL JOIN (
   SELECT convex_id,payload FROM plp_migration.documents
   WHERE collection_name='hermesOutboundEvents'
     AND run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
 ) d ON t.convex_id=d.convex_id
 WHERE (t.convex_id IS NULL OR d.convex_id IS NULL OR t.source_document IS DISTINCT FROM d.payload)
 ) THEN RAISE EXCEPTION 'Hermes source content mismatch'; END IF;
 IF has_table_privilege('anon','plp_ops.hermes_outbound_events','SELECT')
 OR has_table_privilege('authenticated','plp_ops.hermes_outbound_events','SELECT')
 OR has_table_privilege('service_role','plp_ops.hermes_outbound_events','UPDATE')
 THEN RAISE EXCEPTION 'Unsafe Hermes queue grants'; END IF;
END $verify$;
COMMIT;
