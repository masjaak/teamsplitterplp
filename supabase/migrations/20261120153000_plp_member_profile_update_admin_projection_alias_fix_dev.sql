BEGIN;

DO $fix$
DECLARE
  v_function regprocedure := to_regprocedure('plp_app.member_profile_updates_admin_internal_v1(text,text,jsonb)');
  v_definition text;
  v_old_profile_timestamp text := 'profile.member_status,profile.updated_at_ms,';
  v_new_profile_timestamp text := 'profile.member_status,profile.updated_at_ms AS profile_updated_at_ms,';
  v_old_dto_timestamp text := '''memberStatus'',member_status,''updatedAt'',updated_at_ms';
  v_new_dto_timestamp text := '''memberStatus'',member_status,''updatedAt'',profile_updated_at_ms';
  v_old_limit text := 'WHEN coalesce(p_args->>''limit'','''') ~ ''^[0-9]+$''';
  v_new_limit text := 'WHEN coalesce(p_args->>''limit'','''') ~ ''^[0-9]+$'' AND pg_catalog.length(p_args->>''limit'')<=3';
BEGIN
  IF v_function IS NULL THEN RAISE EXCEPTION 'Member profile update admin function is missing'; END IF;
  v_definition := pg_get_functiondef(v_function);
  IF strpos(v_definition,v_old_profile_timestamp)=0 OR strpos(v_definition,v_old_dto_timestamp)=0 THEN
    RAISE EXCEPTION 'Profile update admin projection patch did not match expected definition';
  END IF;
  v_definition := replace(v_definition,v_old_profile_timestamp,v_new_profile_timestamp);
  v_definition := replace(v_definition,v_old_dto_timestamp,v_new_dto_timestamp);
  IF strpos(v_definition,v_old_limit)>0 THEN
    v_definition := replace(v_definition,v_old_limit,v_new_limit);
  END IF;
  EXECUTE v_definition;
END $fix$;

DO $verify$
DECLARE v_definition text := pg_get_functiondef(
  to_regprocedure('plp_app.member_profile_updates_admin_internal_v1(text,text,jsonb)')
);
BEGIN
  IF strpos(v_definition,'profile_updated_at_ms')=0
    OR strpos(v_definition,'''updatedAt'',profile_updated_at_ms')=0 THEN
    RAISE EXCEPTION 'Profile update admin timestamp remains ambiguous';
  END IF;
END $verify$;

NOTIFY pgrst,'reload schema';
COMMIT;
