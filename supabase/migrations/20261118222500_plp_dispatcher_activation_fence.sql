-- PLP dispatcher ownership fence: fail-closed until 11/11 gates pass.
-- This DOES NOT register or run any external workers or schedule messages.
BEGIN;
CREATE TABLE IF NOT EXISTS plp_ops.dispatcher_control (
  agent_id text PRIMARY KEY CHECK(agent_id IN ('plp-hermes','plp-guardian')),
  execution_owner text NOT NULL DEFAULT 'legacy_convex'
    CHECK(execution_owner IN('legacy_convex','supabase','disabled')),
  dispatch_enabled boolean NOT NULL DEFAULT false,
  cutover_epoch bigint NOT NULL DEFAULT 0 CHECK(cutover_epoch>=0),
  notes text NOT NULL DEFAULT 'Historical mirror only; no Supabase dispatcher active',
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT supabase_dispatch_owner_only CHECK(NOT dispatch_enabled OR execution_owner='supabase')
);
ALTER TABLE plp_ops.dispatcher_control ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_ops.dispatcher_control FORCE ROW LEVEL SECURITY;
REVOKE ALL ON plp_ops.dispatcher_control FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON plp_ops.dispatcher_control TO service_role;
CREATE OR REPLACE FUNCTION plp_ops.reject_unverified_dispatch_activation()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog,plp_ops,plp_migration
AS $guard$
BEGIN
  IF NEW.execution_owner='supabase' AND NEW.dispatch_enabled THEN
    IF (SELECT count(*) FROM plp_migration.cutover_gates WHERE status='passed')<>11
    OR EXISTS(SELECT 1 FROM plp_migration.cutover_gates WHERE status<>'passed')
    THEN RAISE EXCEPTION 'PLP new dispatcher cannot activate before 11/11 verified gates'
      USING ERRCODE='23514'; END IF;
    IF NEW.cutover_epoch<=OLD.cutover_epoch
    THEN RAISE EXCEPTION 'PLP dispatcher activation requires a new fencing epoch'
      USING ERRCODE='23514'; END IF;
  END IF;
  IF OLD.execution_owner='supabase' AND OLD.dispatch_enabled AND
    NEW.execution_owner<>'supabase' AND NEW.dispatch_enabled
  THEN RAISE EXCEPTION 'PLP dispatcher owner mismatch'
    USING ERRCODE='23514'; END IF;
  NEW.updated_at=now();
  RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION plp_ops.reject_unverified_dispatch_activation() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS plp_dispatch_activation_guard ON plp_ops.dispatcher_control;
CREATE TRIGGER plp_dispatch_activation_guard
 BEFORE UPDATE ON plp_ops.dispatcher_control
 FOR EACH ROW EXECUTE FUNCTION plp_ops.reject_unverified_dispatch_activation();
DO $preflight$
BEGIN
 IF (SELECT count(*) FROM plp_migration.cutover_gates)<>11
 THEN RAISE EXCEPTION 'Cutover gate registry incomplete'; END IF;
 IF EXISTS(SELECT 1 FROM plp_ops.dispatcher_control)
 THEN RAISE EXCEPTION 'Dispatcher control already configured'; END IF;
END $preflight$;
INSERT INTO plp_ops.dispatcher_control(agent_id,execution_owner,dispatch_enabled,cutover_epoch)
VALUES ('plp-hermes','legacy_convex',false,0),
       ('plp-guardian','legacy_convex',false,0);
DO $verify$
DECLARE fail_expected boolean:=false;
BEGIN
 BEGIN
  UPDATE plp_ops.dispatcher_control
   SET execution_owner='supabase',dispatch_enabled=true,cutover_epoch=1
   WHERE agent_id='plp-hermes';
 EXCEPTION WHEN check_violation THEN
  fail_expected:=true;
 END;
 IF NOT fail_expected THEN
  RAISE EXCEPTION 'Dispatcher activation unexpectedly allowed';END IF;
 IF (SELECT count(*) FROM plp_ops.dispatcher_control
    WHERE execution_owner='legacy_convex' AND NOT dispatch_enabled
      AND cutover_epoch=0)<>2
 THEN RAISE EXCEPTION 'Dispatcher ownership changed unexpectedly';END IF;
 IF has_table_privilege('anon','plp_ops.dispatcher_control','SELECT')
 OR has_table_privilege('authenticated','plp_ops.dispatcher_control','UPDATE')
 OR has_table_privilege('service_role','plp_ops.dispatcher_control','UPDATE')
 THEN RAISE EXCEPTION 'Unsafe dispatcher control privileges';END IF;
END $verify$;
COMMIT;
