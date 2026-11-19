BEGIN;

DO $test$
DECLARE
  room_id text := 'projection-test-' || gen_random_uuid()::text;
  player_id text := 'projection-player-' || gen_random_uuid()::text;
  projected public.plp_public_rooms_v1%ROWTYPE;
BEGIN
  IF has_function_privilege('anon', 'plp_runtime.refresh_public_room_projection_v1(text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'plp_runtime.refresh_public_room_projection_v1(text)', 'EXECUTE')
     OR has_table_privilege('anon', 'public.plp_public_rooms_v1', 'INSERT')
     OR has_table_privilege('authenticated', 'public.plp_public_rooms_v1', 'UPDATE') THEN
    RAISE EXCEPTION 'Projection writer is exposed to client roles';
  END IF;

  INSERT INTO plp_domain.rooms (
    convex_id, room_code, title, status, match_time, registration_deadline,
    max_players, closed_message, created_at_ms, updated_at_ms
  ) VALUES (
    room_id, 'projection-' || substr(replace(room_id, '-', ''), 1, 12),
    'Projection contract', 'Open', '21.00', '20.50', 5,
    'Closed', 1000, 1000
  );

  SELECT * INTO projected FROM public.plp_public_rooms_v1 WHERE convex_id = room_id;
  IF NOT FOUND OR projected.valid_player_count <> 0 OR projected.source_run_id IS NOT NULL THEN
    RAISE EXCEPTION 'Room insert did not create a live projection';
  END IF;

  INSERT INTO plp_domain.players (
    convex_id, room_id, name, nickname, main_role, secondary_role,
    rank, status, is_valid, created_at_ms, updated_at_ms
  ) VALUES (
    player_id, room_id, 'Test player', 'projection-nick', 'Tank', '',
    'Warrior', 'Ready', true, 1001, 1001
  );
  SELECT * INTO projected FROM public.plp_public_rooms_v1 WHERE convex_id = room_id;
  IF projected.valid_player_count <> 1 THEN
    RAISE EXCEPTION 'Player insert did not refresh the live count';
  END IF;

  UPDATE plp_domain.players SET is_valid = false WHERE convex_id = player_id;
  SELECT * INTO projected FROM public.plp_public_rooms_v1 WHERE convex_id = room_id;
  IF projected.valid_player_count <> 0 THEN
    RAISE EXCEPTION 'Player validity update did not refresh the live count';
  END IF;

  UPDATE plp_domain.rooms SET title = 'Projection updated' WHERE convex_id = room_id;
  SELECT * INTO projected FROM public.plp_public_rooms_v1 WHERE convex_id = room_id;
  IF projected.title <> 'Projection updated' THEN
    RAISE EXCEPTION 'Room update did not refresh the live projection';
  END IF;

  DELETE FROM plp_domain.players WHERE convex_id = player_id;
  DELETE FROM plp_domain.rooms WHERE convex_id = room_id;
  IF EXISTS (SELECT 1 FROM public.plp_public_rooms_v1 WHERE convex_id = room_id) THEN
    RAISE EXCEPTION 'Room deletion did not remove the public projection';
  END IF;
END
$test$;

ROLLBACK;
