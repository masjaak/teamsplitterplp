-- NORMALIZE is a PostgreSQL special form and cannot be schema-qualified.
BEGIN;

DO $fix$
DECLARE
  v_function regprocedure := to_regprocedure('public.plp_create_member_profile_v1(jsonb)');
  v_definition text;
  v_occurrences integer;
BEGIN
  IF v_function IS NULL THEN
    RAISE EXCEPTION 'PLP member profile create function is missing';
  END IF;
  v_definition := pg_get_functiondef(v_function);
  SELECT count(*) INTO v_occurrences
  FROM regexp_matches(v_definition, 'pg_catalog\.normalize', 'g');
  IF v_occurrences = 0 THEN RETURN; END IF;
  IF v_occurrences <> 1 THEN
    RAISE EXCEPTION 'unexpected schema-qualified NORMALIZE calls in profile create function';
  END IF;
  EXECUTE replace(v_definition, 'pg_catalog.normalize', 'normalize');
END $fix$;

DO $verify$
BEGIN
  IF pg_get_functiondef(to_regprocedure('public.plp_create_member_profile_v1(jsonb)'))
     LIKE '%pg_catalog.normalize%' THEN
    RAISE EXCEPTION 'profile create function still schema-qualifies NORMALIZE';
  END IF;
END $verify$;

COMMIT;
