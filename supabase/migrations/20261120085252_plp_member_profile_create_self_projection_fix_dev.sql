-- Keep the app-created self-projection INSERT aligned with its explicit column list.
BEGIN;

DO $fix$
DECLARE
  v_function regprocedure := to_regprocedure('public.plp_create_member_profile_v1(jsonb)');
  v_definition text;
  v_old text := 'v_registration_mode,''active'',''pending_review'',NULL,NULL,NULL,NULL,NULL,v_now_ms,';
  v_new text := 'v_registration_mode,''active'',''pending_review'',NULL,NULL,NULL,NULL,NULL,NULL,v_now_ms,';
  v_matches integer;
BEGIN
  IF v_function IS NULL THEN RAISE EXCEPTION 'PLP member profile create function is missing'; END IF;
  v_definition := pg_get_functiondef(v_function);
  SELECT count(*) INTO v_matches FROM regexp_matches(v_definition, 'v_registration_mode,''active'',''pending_review'',NULL,NULL,NULL,NULL,NULL,v_now_ms,', 'g');
  IF v_matches <> 1 THEN
    RAISE EXCEPTION 'unexpected member self-projection INSERT shape';
  END IF;
  EXECUTE replace(v_definition, v_old, v_new);
END $fix$;

COMMIT;
