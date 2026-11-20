BEGIN;

DO $fix$
DECLARE
  v_function regprocedure := to_regprocedure('public.plp_create_member_profile_v1(jsonb)');
  v_definition text;
BEGIN
  IF v_function IS NULL THEN RAISE EXCEPTION 'PLP member profile create function is missing'; END IF;
  v_definition := pg_get_functiondef(v_function);
  IF position('pg_catalog.normalize' IN v_definition) = 0 THEN RETURN; END IF;
  v_definition := replace(v_definition, 'pg_catalog.normalize', 'normalize');
  IF position('pg_catalog.normalize' IN v_definition) > 0 THEN
    RAISE EXCEPTION 'profile create NORMALIZE fix did not apply';
  END IF;
  EXECUTE v_definition;
END $fix$;

COMMIT;
