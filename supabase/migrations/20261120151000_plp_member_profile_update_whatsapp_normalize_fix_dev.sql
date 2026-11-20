BEGIN;

DO $fix$
DECLARE
  v_function regprocedure := to_regprocedure('plp_app.member_profile_update_internal_v1(jsonb,text)');
  v_definition text;
  v_old text := $old$v_whatsapp_digits := pg_catalog.normalize(pg_catalog.btrim(coalesce(p_profile->>'whatsappName','')),NFKC);$old$;
  v_new text := $new$v_whatsapp_digits := plp_app.clean_member_profile_text(p_profile->>'whatsappName',80,true);$new$;
BEGIN
  IF v_function IS NULL THEN RAISE EXCEPTION 'Member profile update function is missing'; END IF;
  v_definition := pg_get_functiondef(v_function);
  IF strpos(v_definition,v_old)=0 THEN
    RAISE EXCEPTION 'Member profile WhatsApp normalization patch did not match the expected implementation';
  END IF;
  EXECUTE replace(v_definition,v_old,v_new);
END $fix$;

DO $verify$
BEGIN
  IF pg_get_functiondef(to_regprocedure('plp_app.member_profile_update_internal_v1(jsonb,text)'))
    LIKE '%pg_catalog.normalize(pg_catalog.btrim(coalesce(p_profile->>''whatsappName'','''')),NFKC)%' THEN
    RAISE EXCEPTION 'Unsafe WhatsApp normalization expression remains in profile update function';
  END IF;
END $verify$;

NOTIFY pgrst,'reload schema';
COMMIT;
