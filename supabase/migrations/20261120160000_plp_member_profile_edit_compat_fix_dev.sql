BEGIN;

DO $fix$
DECLARE
  v_function regprocedure := to_regprocedure('plp_app.member_profile_update_internal_v1(jsonb,text)');
  v_definition text;
  v_old_guard text := $old$
  IF p_mode='edit' AND v_status IS DISTINCT FROM 'verified_member' THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_edit_requires_verified_member';
  END IF;
$old$;
  v_old_plp text := $old$
  v_plp_username := v_row.plp_username;
  IF p_profile ? 'plpUsername' THEN
    v_plp_username := coalesce(plp_app.clean_member_profile_text(p_profile->>'plpUsername',24,false),v_row.plp_username);
    IF v_plp_username IS NOT NULL AND v_plp_username !~ '^[a-zA-Z0-9._-]{2,24}$' THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='plp_username_invalid';
    END IF;
  END IF;
  v_discord_username := v_row.discord_username;
$old$;
  v_new_plp text := $new$
  v_plp_username := v_row.plp_username;
  IF p_profile ? 'plpUsername' THEN
    v_plp_username := coalesce(plp_app.clean_member_profile_text(p_profile->>'plpUsername',24,false),v_row.plp_username);
    IF v_plp_username IS NOT NULL AND v_plp_username !~ '^[a-zA-Z0-9._-]{2,24}$' THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='plp_username_invalid';
    END IF;
    v_patch := v_patch || jsonb_build_object('plpUsername',v_plp_username);
  END IF;
  v_discord_username := v_row.discord_username;
$new$;
  v_old_calendar text := $old$
    v_calendar_connected := (p_profile->>'calendarConnected')::boolean;
  END IF;
  v_participation_status := v_row.participation_status;
$old$;
  v_new_calendar text := $new$
    v_calendar_connected := (p_profile->>'calendarConnected')::boolean;
    v_patch := v_patch || jsonb_build_object('calendarConnected',v_calendar_connected);
  END IF;
  v_participation_status := v_row.participation_status;
$new$;
  v_old_participation text := $old$
    IF v_participation_status NOT IN ('active','paused') THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='participation_status_invalid';
    END IF;
  END IF;
  v_has_children := v_row.has_children;
$old$;
  v_new_participation text := $new$
    IF v_participation_status NOT IN ('active','paused') THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='participation_status_invalid';
    END IF;
    v_patch := v_patch || jsonb_build_object('participationStatus',v_participation_status);
  END IF;
  v_has_children := v_row.has_children;
$new$;
  v_old_candidate text := '  v_candidate := plp_app.profile_update_snapshot_v1(v_row) || v_patch;';
  v_new_candidate text := $new$
  IF p_mode='edit' AND v_patch='{}'::jsonb THEN
    RETURN jsonb_build_object('id',v_profile_id,'memberStatus',v_status);
  END IF;
  v_candidate := plp_app.profile_update_snapshot_v1(v_row) || v_patch;$new$;
BEGIN
  IF v_function IS NULL THEN RAISE EXCEPTION 'Member profile update function is missing'; END IF;
  v_definition := pg_get_functiondef(v_function);
  IF strpos(v_definition,v_old_guard)=0 OR strpos(v_definition,v_old_plp)=0
    OR strpos(v_definition,v_old_calendar)=0 OR strpos(v_definition,v_old_participation)=0
    OR strpos(v_definition,v_old_candidate)=0 THEN
    RAISE EXCEPTION 'Member profile edit compatibility patch did not match the expected function';
  END IF;
  v_definition := replace(v_definition,v_old_guard,'');
  v_definition := replace(v_definition,v_old_plp,v_new_plp);
  v_definition := replace(v_definition,v_old_calendar,v_new_calendar);
  v_definition := replace(v_definition,v_old_participation,v_new_participation);
  v_definition := replace(v_definition,v_old_candidate,v_new_candidate);
  EXECUTE v_definition;
END $fix$;

DO $verify$
DECLARE v_definition text := pg_get_functiondef(
  to_regprocedure('plp_app.member_profile_update_internal_v1(jsonb,text)')
);
BEGIN
  IF strpos(v_definition,'profile_edit_requires_verified_member')>0
    OR strpos(v_definition,'v_patch=''{}''::jsonb')=0
    OR strpos(v_definition,'jsonb_build_object(''participationStatus'',v_participation_status)')=0 THEN
    RAISE EXCEPTION 'Member profile edit compatibility patch was incomplete';
  END IF;
END $verify$;

NOTIFY pgrst,'reload schema';
COMMIT;
