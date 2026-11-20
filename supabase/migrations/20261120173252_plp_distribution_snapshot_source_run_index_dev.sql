BEGIN;

CREATE INDEX IF NOT EXISTS distribution_snapshots_source_run_id_idx
  ON plp_domain.distribution_snapshots(source_run_id);

DO $verify$
BEGIN
  IF pg_catalog.to_regclass('plp_domain.distribution_snapshots_source_run_id_idx') IS NULL THEN
    RAISE EXCEPTION 'Distribution snapshot source-run index is missing';
  END IF;
END
$verify$;

COMMIT;
