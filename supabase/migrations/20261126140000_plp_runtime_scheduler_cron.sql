BEGIN;
-- Every minute, run plp-runtime's scheduler tick (outbox + crons). The shared secret is read from
-- Vault (name 'plp_scheduler_secret'); it is set outside migrations and never committed.
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE OR REPLACE FUNCTION plp_runtime.scheduler_tick_v1()
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  v_secret text;
  v_url text;
BEGIN
  SELECT decrypted_secret INTO v_secret FROM vault.decrypted_secrets WHERE name = 'plp_scheduler_secret';
  SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'plp_runtime_url';
  IF v_secret IS NULL OR v_url IS NULL THEN
    RAISE WARNING 'plp scheduler secret or runtime url missing; tick skipped';
    RETURN NULL;
  END IF;
  RETURN net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-plp-scheduler-secret', v_secret),
    body := '{"kind":"runScheduled"}'::jsonb,
    timeout_milliseconds := 55000
  );
END
$function$;
REVOKE ALL ON FUNCTION plp_runtime.scheduler_tick_v1() FROM PUBLIC, anon, authenticated;

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'plp-runtime-scheduler';
SELECT cron.schedule('plp-runtime-scheduler', '* * * * *', 'SELECT plp_runtime.scheduler_tick_v1()');
COMMIT;
