-- Disable the public distribution-map flag before running this rollback.
-- It removes only the map endpoint's invalidation signal and private helpers;
-- it does not delete or alter PLP source data.
BEGIN;

DROP TRIGGER IF EXISTS plp_public_distribution_profiles_invalidation
  ON plp_domain.profiles;
DROP TRIGGER IF EXISTS plp_public_distribution_member_rows_invalidation
  ON plp_domain.member_database_rows;
DROP TRIGGER IF EXISTS plp_public_distribution_signed_users_invalidation
  ON plp_domain.signed_users;
DROP TRIGGER IF EXISTS plp_public_distribution_snapshots_invalidation
  ON plp_domain.distribution_snapshots;
DROP TRIGGER IF EXISTS plp_public_distribution_compat_invalidation
  ON plp_runtime.compat_documents;

DO $publication$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public'
      AND tablename='plp_public_distribution_invalidation_v1'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime DROP TABLE public.plp_public_distribution_invalidation_v1';
  END IF;
END
$publication$;

DROP FUNCTION IF EXISTS plp_runtime.invalidate_public_distribution_v1();
DROP FUNCTION IF EXISTS public.plp_public_distribution_source_v1();
DROP FUNCTION IF EXISTS plp_runtime.public_distribution_source_internal_v1();
DROP FUNCTION IF EXISTS plp_runtime.public_distribution_snapshot_data_v1(jsonb);
DROP TABLE IF EXISTS public.plp_public_distribution_invalidation_v1;

COMMIT;
