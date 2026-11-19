-- Runtime jobs are separate from the immutable Convex snapshot mirror.
BEGIN;
CREATE TABLE plp_ops.hermes_worker_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id text NOT NULL CHECK (agent_id IN ('plp-hermes','plp-guardian')),
  event_type text NOT NULL CHECK (event_type ~ '^[a-z][a-z0-9_:-]{0,99}$'),
  feature_key text NOT NULL CHECK (feature_key ~ '^[a-z][a-z0-9_]{0,79}$'),
  dedupe_key text NOT NULL CHECK (length(dedupe_key) BETWEEN 1 AND 256 AND dedupe_key !~ '[[:cntrl:]]'),
  target text NOT NULL CHECK (length(target) BETWEEN 1 AND 200 AND target !~ '[[:cntrl:]]'),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','processing','retry','delivered','dead_letter','suppressed')),
  available_at timestamptz NOT NULL DEFAULT now(),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0 AND attempt_count <= 6),
  max_attempts integer NOT NULL DEFAULT 6 CHECK (max_attempts = 6),
  lease_owner text,
  lease_token uuid,
  lease_expires_at timestamptz,
  delivery_reference text,
  delivered_at timestamptz,
  last_attempt_at timestamptz,
  last_error_code text CHECK (last_error_code IS NULL OR last_error_code ~ '^[a-z0-9_:-]{1,80}$'),
  last_error_summary text CHECK (last_error_summary IS NULL OR length(last_error_summary) <= 240),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (agent_id,dedupe_key),
  CHECK (
    (status = 'processing' AND lease_owner IS NOT NULL AND lease_token IS NOT NULL AND lease_expires_at IS NOT NULL)
    OR
    (status <> 'processing' AND lease_owner IS NULL AND lease_token IS NULL AND lease_expires_at IS NULL)
  ),
  CHECK (
    (status='delivered' AND delivery_reference IS NOT NULL AND delivered_at IS NOT NULL)
    OR (status<>'delivered' AND delivery_reference IS NULL AND delivered_at IS NULL)
  )
);
CREATE INDEX plp_hermes_worker_due_idx
  ON plp_ops.hermes_worker_queue(agent_id,available_at,created_at)
  WHERE status IN ('pending','retry');
CREATE INDEX plp_hermes_worker_expired_lease_idx
  ON plp_ops.hermes_worker_queue(agent_id,lease_expires_at)
  WHERE status = 'processing';
ALTER TABLE plp_ops.hermes_worker_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_ops.hermes_worker_queue FORCE ROW LEVEL SECURITY;
REVOKE ALL ON plp_ops.hermes_worker_queue FROM PUBLIC,anon,authenticated,service_role;

CREATE TABLE plp_ops.hermes_worker_attempts (
  job_id uuid NOT NULL REFERENCES plp_ops.hermes_worker_queue(id),
  attempt_count integer NOT NULL CHECK (attempt_count BETWEEN 1 AND 6),
  worker_id text NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('processing','delivered','retry','dead_letter','suppressed','unknown')),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  delivery_reference text,
  error_code text CHECK (error_code IS NULL OR error_code ~ '^[a-z0-9_:-]{1,80}$'),
  error_summary text CHECK (error_summary IS NULL OR length(error_summary) <= 240),
  PRIMARY KEY (job_id,attempt_count)
);
CREATE INDEX plp_hermes_worker_attempts_latest_idx
  ON plp_ops.hermes_worker_attempts(job_id,attempt_count DESC);
ALTER TABLE plp_ops.hermes_worker_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_ops.hermes_worker_attempts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON plp_ops.hermes_worker_attempts FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.plp_hermes_worker_enqueue_v1(
  p_agent_id text,
  p_event_type text,
  p_feature_key text,
  p_dedupe_key text,
  p_target text,
  p_payload jsonb,
  p_available_at timestamptz DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_id uuid;
  v_row plp_ops.hermes_worker_queue%ROWTYPE;
  v_control plp_ops.dispatcher_control%ROWTYPE;
  v_ready boolean;
BEGIN
  IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'worker service role required' USING ERRCODE='42501';
  END IF;
  IF p_agent_id IS NULL OR p_agent_id NOT IN ('plp-hermes','plp-guardian')
     OR p_event_type IS NULL OR p_event_type !~ '^[a-z][a-z0-9_:-]{0,99}$'
     OR p_feature_key IS NULL OR p_feature_key !~ '^[a-z][a-z0-9_]{0,79}$'
     OR p_dedupe_key IS NULL OR length(p_dedupe_key) NOT BETWEEN 1 AND 256
     OR p_dedupe_key ~ '[[:cntrl:]]'
     OR p_target IS NULL OR length(p_target) NOT BETWEEN 1 AND 200
     OR p_target ~ '[[:cntrl:]]'
     OR p_payload IS NULL OR jsonb_typeof(p_payload)<>'object'
     OR octet_length(p_payload::text)>65536
  THEN RAISE EXCEPTION 'invalid worker job' USING ERRCODE='22023'; END IF;

  SELECT * INTO v_control FROM plp_ops.dispatcher_control d
   WHERE d.agent_id=p_agent_id FOR SHARE;
  IF v_control.agent_id IS NULL OR v_control.execution_owner<>'supabase'
     OR NOT v_control.dispatch_enabled OR v_control.cutover_epoch<=0 THEN
    RETURN jsonb_build_object('created',false,'status','disabled');
  END IF;
  SELECT count(*)=11 AND coalesce(bool_and(g.status='passed'),false)
    INTO v_ready FROM plp_migration.cutover_gates g;
  IF NOT coalesce(v_ready,false) THEN
    RETURN jsonb_build_object('created',false,'status','disabled');
  END IF;

  INSERT INTO plp_ops.hermes_worker_queue(
    agent_id,event_type,feature_key,dedupe_key,target,payload,available_at
  ) VALUES (
    p_agent_id,p_event_type,p_feature_key,p_dedupe_key,p_target,p_payload,
    coalesce(p_available_at,clock_timestamp())
  )
  ON CONFLICT (agent_id,dedupe_key) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NOT NULL THEN
    RETURN jsonb_build_object('created',true,'id',v_id,'status','pending');
  END IF;

  SELECT * INTO v_row FROM plp_ops.hermes_worker_queue
   WHERE agent_id=p_agent_id AND dedupe_key=p_dedupe_key;
  IF NOT FOUND OR v_row.event_type<>p_event_type OR v_row.feature_key<>p_feature_key
     OR v_row.target<>p_target OR v_row.payload IS DISTINCT FROM p_payload
  THEN RAISE EXCEPTION 'worker idempotency key reused with different job' USING ERRCODE='23505'; END IF;
  RETURN jsonb_build_object('created',false,'id',v_row.id,'status',v_row.status);
END;
$$;
REVOKE ALL ON FUNCTION public.plp_hermes_worker_enqueue_v1(text,text,text,text,text,jsonb,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.plp_hermes_worker_enqueue_v1(text,text,text,text,text,jsonb,timestamptz) TO service_role;

CREATE FUNCTION public.plp_hermes_worker_claim_v1(
  p_agent_id text,
  p_worker_id text,
  p_limit integer DEFAULT 10
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_ready boolean;
  v_control plp_ops.dispatcher_control%ROWTYPE;
  v_job plp_ops.hermes_worker_queue%ROWTYPE;
  v_claimed plp_ops.hermes_worker_queue%ROWTYPE;
  v_jobs jsonb := '[]'::jsonb;
  v_now timestamptz := clock_timestamp();
BEGIN
  IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'worker service role required' USING ERRCODE='42501';
  END IF;
  IF p_agent_id IS NULL OR p_agent_id NOT IN ('plp-hermes','plp-guardian')
     OR p_worker_id IS NULL OR p_worker_id !~ '^[A-Za-z0-9._-]{1,128}$'
     OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20
  THEN RAISE EXCEPTION 'invalid worker claim' USING ERRCODE='22023'; END IF;

  SELECT * INTO v_control FROM plp_ops.dispatcher_control d
   WHERE d.agent_id=p_agent_id FOR SHARE;
  IF v_control.agent_id IS NULL OR v_control.execution_owner<>'supabase'
     OR NOT v_control.dispatch_enabled OR v_control.cutover_epoch<=0 THEN
    RETURN jsonb_build_object('enabled',false,'jobs',v_jobs);
  END IF;
  SELECT count(*)=11 AND coalesce(bool_and(g.status='passed'),false)
    INTO v_ready FROM plp_migration.cutover_gates g;
  IF NOT coalesce(v_ready,false) THEN
    RETURN jsonb_build_object('enabled',false,'jobs',v_jobs);
  END IF;

  UPDATE plp_ops.hermes_worker_attempts a
     SET outcome='unknown',finished_at=v_now,error_code='lease_expired',
         error_summary='Worker lease expired before acknowledgement'
    FROM plp_ops.hermes_worker_queue q
   WHERE a.job_id=q.id AND a.attempt_count=q.attempt_count
     AND a.outcome='processing' AND q.agent_id=p_agent_id
     AND q.status='processing' AND q.lease_expires_at<=v_now;
  UPDATE plp_ops.hermes_worker_queue
     SET status=CASE WHEN attempt_count>=max_attempts THEN 'dead_letter' ELSE 'retry' END,
         available_at=v_now, lease_owner=NULL, lease_token=NULL, lease_expires_at=NULL,
         last_error_code='lease_expired',last_error_summary='Worker lease expired',updated_at=v_now
   WHERE agent_id=p_agent_id AND status='processing' AND lease_expires_at<=v_now;

  FOR v_job IN
    SELECT q.* FROM plp_ops.hermes_worker_queue q
     WHERE q.agent_id=p_agent_id AND q.status IN ('pending','retry')
       AND q.available_at<=v_now AND q.attempt_count<q.max_attempts
     ORDER BY q.available_at,q.created_at,q.id
     FOR UPDATE SKIP LOCKED
     LIMIT p_limit
  LOOP
    UPDATE plp_ops.hermes_worker_queue
       SET status='processing',attempt_count=v_job.attempt_count+1,
           lease_owner=p_worker_id,lease_token=gen_random_uuid(),
           lease_expires_at=v_now+interval '90 seconds',
           last_attempt_at=v_now,updated_at=v_now
     WHERE id=v_job.id RETURNING * INTO v_claimed;
    INSERT INTO plp_ops.hermes_worker_attempts(job_id,attempt_count,worker_id,outcome,started_at)
      VALUES(v_claimed.id,v_claimed.attempt_count,p_worker_id,'processing',v_now);
    v_jobs := v_jobs || jsonb_build_array(jsonb_build_object(
      'id',v_claimed.id,'agentId',v_claimed.agent_id,'eventType',v_claimed.event_type,
      'featureKey',v_claimed.feature_key,'dedupeKey',v_claimed.dedupe_key,
      'target',v_claimed.target,'payload',v_claimed.payload,'status',v_claimed.status,
      'attemptCount',v_claimed.attempt_count,'leaseToken',v_claimed.lease_token
    ));
  END LOOP;
  RETURN jsonb_build_object('enabled',true,'jobs',v_jobs);
END;
$$;
REVOKE ALL ON FUNCTION public.plp_hermes_worker_claim_v1(text,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.plp_hermes_worker_claim_v1(text,text,integer) TO service_role;

CREATE FUNCTION public.plp_hermes_worker_ack_v1(
  p_job_id uuid,
  p_lease_token uuid,
  p_outcome text,
  p_delivery_reference text DEFAULT NULL,
  p_error_code text DEFAULT NULL,
  p_error_summary text DEFAULT NULL,
  p_retryable boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_job plp_ops.hermes_worker_queue%ROWTYPE;
  v_ready boolean;
  v_control plp_ops.dispatcher_control%ROWTYPE;
  v_status text;
  v_delay integer;
  v_code text;
  v_attempt_rows integer;
BEGIN
  IF (auth.jwt()->>'role') IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'worker service role required' USING ERRCODE='42501';
  END IF;
  IF p_job_id IS NULL OR p_lease_token IS NULL OR p_outcome IS NULL
     OR p_outcome NOT IN ('delivered','failed') OR p_retryable IS NULL
     OR (p_outcome='delivered' AND (p_delivery_reference IS NULL OR length(p_delivery_reference) NOT BETWEEN 1 AND 256
       OR p_delivery_reference ~ '[[:cntrl:]]' OR p_retryable))
     OR (p_outcome='failed' AND (p_error_code IS NULL OR p_error_code !~ '^[a-z0-9_:-]{1,80}$'))
     OR (p_outcome='failed' AND p_delivery_reference IS NOT NULL)
  THEN RAISE EXCEPTION 'invalid worker acknowledgement' USING ERRCODE='22023'; END IF;

  SELECT * INTO v_job FROM plp_ops.hermes_worker_queue WHERE id=p_job_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'worker job not found' USING ERRCODE='P0002'; END IF;
  SELECT * INTO v_control FROM plp_ops.dispatcher_control d
   WHERE d.agent_id=v_job.agent_id FOR SHARE;
  SELECT * INTO v_job FROM plp_ops.hermes_worker_queue WHERE id=p_job_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'worker job not found' USING ERRCODE='P0002'; END IF;
  IF v_job.status='delivered' THEN
    RETURN jsonb_build_object('status','delivered','duplicate',true);
  END IF;
  IF v_job.status<>'processing' OR v_job.lease_token<>p_lease_token THEN
    RAISE EXCEPTION 'worker lease is stale' USING ERRCODE='23514';
  END IF;

  IF p_outcome='delivered' THEN
    UPDATE plp_ops.hermes_worker_queue
       SET status='delivered',delivery_reference=p_delivery_reference,
           delivered_at=clock_timestamp(),lease_owner=NULL,lease_token=NULL,
           lease_expires_at=NULL,last_error_code=NULL,last_error_summary=NULL,updated_at=clock_timestamp()
     WHERE id=p_job_id;
    UPDATE plp_ops.hermes_worker_attempts
       SET outcome='delivered',finished_at=clock_timestamp(),
           delivery_reference=p_delivery_reference,error_code=NULL,error_summary=NULL
     WHERE job_id=p_job_id AND attempt_count=v_job.attempt_count AND outcome='processing';
    GET DIAGNOSTICS v_attempt_rows=ROW_COUNT;
    IF v_attempt_rows<>1 THEN RAISE EXCEPTION 'worker attempt audit row missing' USING ERRCODE='23514'; END IF;
    RETURN jsonb_build_object('status','delivered','duplicate',false);
  END IF;

  v_code := lower(p_error_code);
  IF v_control.agent_id IS NULL OR v_control.execution_owner<>'supabase'
     OR NOT v_control.dispatch_enabled OR v_control.cutover_epoch<=0 THEN
    v_ready := false;
  ELSE
    SELECT count(*)=11 AND coalesce(bool_and(g.status='passed'),false)
      INTO v_ready FROM plp_migration.cutover_gates g;
  END IF;
  IF NOT coalesce(v_ready,false) THEN
    v_status := 'suppressed';
  ELSIF NOT p_retryable OR v_job.attempt_count>=v_job.max_attempts THEN
    v_status := 'dead_letter';
  ELSE
    v_status := 'retry';
  END IF;

  v_delay := CASE v_job.attempt_count
    WHEN 1 THEN 30 WHEN 2 THEN 120 WHEN 3 THEN 300 WHEN 4 THEN 900 ELSE 1800 END;
  UPDATE plp_ops.hermes_worker_queue
     SET status=v_status,
         available_at=CASE WHEN v_status='retry' THEN clock_timestamp()+make_interval(secs=>v_delay) ELSE available_at END,
         lease_owner=NULL,lease_token=NULL,lease_expires_at=NULL,
         last_error_code=v_code,
         last_error_summary=left(regexp_replace(coalesce(p_error_summary,''),'[[:cntrl:]]',' ','g'),240),
         updated_at=clock_timestamp()
   WHERE id=p_job_id;
  UPDATE plp_ops.hermes_worker_attempts
     SET outcome=v_status,finished_at=clock_timestamp(),error_code=v_code,
         error_summary=left(regexp_replace(coalesce(p_error_summary,''),'[[:cntrl:]]',' ','g'),240)
   WHERE job_id=p_job_id AND attempt_count=v_job.attempt_count AND outcome='processing';
  GET DIAGNOSTICS v_attempt_rows=ROW_COUNT;
  IF v_attempt_rows<>1 THEN RAISE EXCEPTION 'worker attempt audit row missing' USING ERRCODE='23514'; END IF;
  RETURN jsonb_build_object('status',v_status,'duplicate',false);
END;
$$;
REVOKE ALL ON FUNCTION public.plp_hermes_worker_ack_v1(uuid,uuid,text,text,text,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.plp_hermes_worker_ack_v1(uuid,uuid,text,text,text,text,boolean) TO service_role;

DO $verify$
BEGIN
  IF (SELECT count(*) FROM plp_ops.dispatcher_control
      WHERE execution_owner='legacy_convex' AND dispatch_enabled=false AND cutover_epoch=0)<>2 THEN
    RAISE EXCEPTION 'Hermes/Guardian ownership changed while adding the isolated queue';
  END IF;
  IF has_table_privilege('anon','plp_ops.hermes_worker_queue','SELECT')
     OR has_table_privilege('authenticated','plp_ops.hermes_worker_queue','SELECT')
     OR has_table_privilege('service_role','plp_ops.hermes_worker_queue','SELECT')
     OR has_table_privilege('anon','plp_ops.hermes_worker_attempts','SELECT')
     OR has_table_privilege('authenticated','plp_ops.hermes_worker_attempts','SELECT')
     OR has_table_privilege('service_role','plp_ops.hermes_worker_attempts','SELECT')
     OR has_function_privilege('anon','public.plp_hermes_worker_enqueue_v1(text,text,text,text,text,jsonb,timestamptz)','EXECUTE')
     OR has_function_privilege('authenticated','public.plp_hermes_worker_enqueue_v1(text,text,text,text,text,jsonb,timestamptz)','EXECUTE')
     OR has_function_privilege('anon','public.plp_hermes_worker_claim_v1(text,text,integer)','EXECUTE')
     OR has_function_privilege('authenticated','public.plp_hermes_worker_claim_v1(text,text,integer)','EXECUTE')
     OR has_function_privilege('anon','public.plp_hermes_worker_ack_v1(uuid,uuid,text,text,text,text,boolean)','EXECUTE')
     OR has_function_privilege('authenticated','public.plp_hermes_worker_ack_v1(uuid,uuid,text,text,text,text,boolean)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.plp_hermes_worker_enqueue_v1(text,text,text,text,text,jsonb,timestamptz)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.plp_hermes_worker_claim_v1(text,text,integer)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.plp_hermes_worker_ack_v1(uuid,uuid,text,text,text,text,boolean)','EXECUTE') THEN
    RAISE EXCEPTION 'Hermes/Guardian worker access is not server-only';
  END IF;
END;
$verify$;
COMMIT;
