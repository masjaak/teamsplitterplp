BEGIN;

ALTER FUNCTION public.plp_submit_player_to_room_v1(
  text,text,text,text,text,text,double precision,text,text
) SET SCHEMA plp_runtime;
ALTER FUNCTION plp_runtime.plp_submit_player_to_room_v1(
  text,text,text,text,text,text,double precision,text,text
) RENAME TO plp_submit_player_to_room_internal_v1;

GRANT USAGE ON SCHEMA plp_runtime TO anon, authenticated;
REVOKE ALL ON FUNCTION plp_runtime.plp_submit_player_to_room_internal_v1(
  text,text,text,text,text,text,double precision,text,text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION plp_runtime.plp_submit_player_to_room_internal_v1(
  text,text,text,text,text,text,double precision,text,text
) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.plp_submit_player_to_room_v1(
  p_room_code text,
  p_name text,
  p_nickname text,
  p_main_role text,
  p_secondary_role text,
  p_rank text,
  p_rank_stars double precision,
  p_status text,
  p_mood text
) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $function$
  SELECT plp_runtime.plp_submit_player_to_room_internal_v1(
    p_room_code,p_name,p_nickname,p_main_role,p_secondary_role,p_rank,p_rank_stars,p_status,p_mood
  );
$function$;

REVOKE ALL ON FUNCTION public.plp_submit_player_to_room_v1(
  text,text,text,text,text,text,double precision,text,text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.plp_submit_player_to_room_v1(
  text,text,text,text,text,text,double precision,text,text
) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
