-- Run after applying the DEV migration. Everything in this contract rolls back.
BEGIN;

DO $contract$
DECLARE
  v_before double precision;
  v_after double precision;
  v_profile_id text;
BEGIN
  IF pg_catalog.to_regclass('public.plp_public_distribution_invalidation_v1') IS NULL
    OR pg_catalog.to_regprocedure('public.plp_public_distribution_source_v1()') IS NULL
    OR pg_catalog.to_regprocedure('plp_runtime.public_distribution_source_internal_v1()') IS NULL
    OR pg_catalog.to_regprocedure('plp_runtime.public_distribution_snapshot_data_v1(jsonb)') IS NULL THEN
    RAISE EXCEPTION 'PLP public live distribution objects are missing';
  END IF;

  IF NOT (SELECT relrowsecurity AND relforcerowsecurity
      FROM pg_catalog.pg_class
      WHERE oid='public.plp_public_distribution_invalidation_v1'::regclass)
    OR NOT has_table_privilege('anon','public.plp_public_distribution_invalidation_v1','SELECT')
    OR NOT has_table_privilege('authenticated','public.plp_public_distribution_invalidation_v1','SELECT')
    OR has_table_privilege('anon','public.plp_public_distribution_invalidation_v1','INSERT')
    OR has_table_privilege('authenticated','public.plp_public_distribution_invalidation_v1','UPDATE')
    OR has_table_privilege('service_role','public.plp_public_distribution_invalidation_v1','SELECT') THEN
    RAISE EXCEPTION 'Distribution invalidation row grants or RLS changed';
  END IF;

  IF NOT has_function_privilege('service_role','public.plp_public_distribution_source_v1()','EXECUTE')
    OR has_function_privilege('anon','public.plp_public_distribution_source_v1()','EXECUTE')
    OR has_function_privilege('authenticated','public.plp_public_distribution_source_v1()','EXECUTE')
    OR NOT has_function_privilege('service_role','plp_runtime.public_distribution_source_internal_v1()','EXECUTE')
    OR has_function_privilege('anon','plp_runtime.public_distribution_source_internal_v1()','EXECUTE')
    OR has_function_privilege('authenticated','plp_runtime.public_distribution_source_internal_v1()','EXECUTE') THEN
    RAISE EXCEPTION 'Distribution source RPC must remain service-role-only';
  END IF;
  IF (SELECT prosecdef FROM pg_catalog.pg_proc
        WHERE oid='public.plp_public_distribution_source_v1()'::regprocedure) THEN
    RAISE EXCEPTION 'Public source wrapper must remain SECURITY INVOKER';
  END IF;
  IF pg_catalog.pg_get_functiondef(
      'plp_runtime.public_distribution_source_internal_v1()'::regprocedure
    ) NOT LIKE '%5000%' THEN
    RAISE EXCEPTION 'Canonical member row scan bound is missing';
  END IF;

  IF (SELECT count(*) FROM pg_catalog.pg_trigger
      WHERE tgname IN (
        'plp_public_distribution_profiles_invalidation',
        'plp_public_distribution_member_rows_invalidation',
        'plp_public_distribution_signed_users_invalidation',
        'plp_public_distribution_snapshots_invalidation',
        'plp_public_distribution_compat_invalidation'
      ) AND (tgtype & 1)=0)<>5 THEN
    RAISE EXCEPTION 'Expected five statement-level distribution invalidation triggers';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public'
      AND tablename='plp_public_distribution_invalidation_v1'
  ) THEN RAISE EXCEPTION 'Distribution invalidation row is not in Realtime'; END IF;

  SELECT updated_at_ms INTO v_before
  FROM public.plp_public_distribution_invalidation_v1 WHERE id='current';
  IF v_before IS NULL THEN RAISE EXCEPTION 'Distribution invalidation singleton is missing'; END IF;

  SELECT convex_id INTO v_profile_id
  FROM plp_domain.profiles ORDER BY convex_id LIMIT 1;
  IF v_profile_id IS NULL THEN RAISE EXCEPTION 'No profile fixture is available for invalidation test'; END IF;
  UPDATE public.plp_public_distribution_invalidation_v1 SET updated_at_ms=0 WHERE id='current';
  UPDATE plp_domain.profiles SET updated_at_ms=updated_at_ms WHERE convex_id=v_profile_id;
  SELECT updated_at_ms INTO v_after
  FROM public.plp_public_distribution_invalidation_v1 WHERE id='current';
  IF v_after<=0 THEN RAISE EXCEPTION 'Profile update did not bump the Realtime invalidation row'; END IF;
END
$contract$;

ROLLBACK;
