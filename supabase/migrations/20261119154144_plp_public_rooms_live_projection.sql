BEGIN;

ALTER TABLE public.plp_public_rooms_v1
  ALTER COLUMN source_run_id DROP NOT NULL;

COMMENT ON COLUMN public.plp_public_rooms_v1.source_run_id IS
  'Snapshot provenance; NULL marks a projection row written from mutable Supabase domain data.';

CREATE UNIQUE INDEX IF NOT EXISTS idx_plp_domain_rooms_room_code_unique
  ON plp_domain.rooms(room_code);

CREATE OR REPLACE FUNCTION plp_runtime.refresh_public_room_projection_v1(p_room_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  INSERT INTO public.plp_public_rooms_v1 (
    convex_id, room_code, title, status, match_time, registration_deadline,
    max_players, closed_message, match_at, registration_deadline_at,
    timezone_label, team_join_enabled_effective, valid_player_count,
    created_at_ms, updated_at_ms, source_run_id, loaded_at
  )
  SELECT r.convex_id, r.room_code, r.title, r.status, r.match_time,
    r.registration_deadline, r.max_players::integer, r.closed_message,
    r.match_at, r.registration_deadline_at, r.timezone_label,
    coalesce(r.team_join_enabled, true),
    (SELECT count(*)::integer FROM plp_domain.players p
      WHERE p.room_id = r.convex_id AND p.is_valid),
    r.created_at_ms, r.updated_at_ms, NULL, clock_timestamp()
  FROM plp_domain.rooms r
  WHERE r.convex_id = p_room_id
  ON CONFLICT (convex_id) DO UPDATE SET
    room_code = EXCLUDED.room_code,
    title = EXCLUDED.title,
    status = EXCLUDED.status,
    match_time = EXCLUDED.match_time,
    registration_deadline = EXCLUDED.registration_deadline,
    max_players = EXCLUDED.max_players,
    closed_message = EXCLUDED.closed_message,
    match_at = EXCLUDED.match_at,
    registration_deadline_at = EXCLUDED.registration_deadline_at,
    timezone_label = EXCLUDED.timezone_label,
    team_join_enabled_effective = EXCLUDED.team_join_enabled_effective,
    valid_player_count = EXCLUDED.valid_player_count,
    created_at_ms = EXCLUDED.created_at_ms,
    updated_at_ms = EXCLUDED.updated_at_ms,
    source_run_id = NULL,
    loaded_at = EXCLUDED.loaded_at;

  IF NOT FOUND THEN
    DELETE FROM public.plp_public_rooms_v1 WHERE convex_id = p_room_id;
  END IF;
END
$function$;

CREATE OR REPLACE FUNCTION plp_runtime.sync_public_room_from_rooms_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM plp_runtime.refresh_public_room_projection_v1(OLD.convex_id);
    RETURN OLD;
  END IF;

  PERFORM plp_runtime.refresh_public_room_projection_v1(NEW.convex_id);
  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION plp_runtime.sync_public_room_from_players_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM plp_runtime.refresh_public_room_projection_v1(NEW.room_id);
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    PERFORM plp_runtime.refresh_public_room_projection_v1(OLD.room_id);
    RETURN OLD;
  END IF;

  IF OLD.room_id IS DISTINCT FROM NEW.room_id
     OR OLD.is_valid IS DISTINCT FROM NEW.is_valid THEN
    PERFORM plp_runtime.refresh_public_room_projection_v1(OLD.room_id);
    IF NEW.room_id IS DISTINCT FROM OLD.room_id THEN
      PERFORM plp_runtime.refresh_public_room_projection_v1(NEW.room_id);
    END IF;
  END IF;
  RETURN NEW;
END
$function$;

REVOKE ALL ON FUNCTION plp_runtime.refresh_public_room_projection_v1(text),
  plp_runtime.sync_public_room_from_rooms_v1(),
  plp_runtime.sync_public_room_from_players_v1()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER plp_domain_rooms_public_projection_v1
  AFTER INSERT OR UPDATE OR DELETE ON plp_domain.rooms
  FOR EACH ROW EXECUTE FUNCTION plp_runtime.sync_public_room_from_rooms_v1();

CREATE TRIGGER plp_domain_players_public_projection_v1
  AFTER INSERT OR UPDATE OR DELETE ON plp_domain.players
  FOR EACH ROW EXECUTE FUNCTION plp_runtime.sync_public_room_from_players_v1();

COMMIT;
