BEGIN;

DO $test$
DECLARE
  room_id text := 'room-contract-' || gen_random_uuid()::text;
  room_code_value text := 'contract-' || substr(replace(gen_random_uuid()::text,'-',''),1,18);
  player_id text;
  profile_id text := 'profile-contract-' || gen_random_uuid()::text;
  clerk_id text := 'user_contract_' || replace(gen_random_uuid()::text,'-','');
  tournament_id text := 'tournament-contract-' || gen_random_uuid()::text;
  settings_id text;
  original_settings jsonb;
  result jsonb;
  error_message text;
  i integer;
  public_writer regprocedure := to_regprocedure('public.plp_submit_player_to_room_v1(text,text,text,text,text,text,double precision,text,text)');
  private_writer regprocedure := to_regprocedure('plp_runtime.plp_submit_player_to_room_internal_v1(text,text,text,text,text,text,double precision,text,text)');
  now_ms double precision := (extract(epoch FROM clock_timestamp())*1000)::double precision;
BEGIN
  IF public_writer IS NULL OR private_writer IS NULL
     OR NOT has_function_privilege('anon', public_writer, 'EXECUTE')
     OR NOT has_function_privilege('authenticated', public_writer, 'EXECUTE')
     OR has_function_privilege('service_role', public_writer, 'EXECUTE')
     OR (SELECT prosecdef FROM pg_proc WHERE oid=public_writer)
     OR NOT (SELECT prosecdef FROM pg_proc WHERE oid=private_writer)
     OR NOT (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid=private_writer)
     OR NOT has_function_privilege('anon', private_writer, 'EXECUTE')
     OR NOT has_function_privilege('authenticated', private_writer, 'EXECUTE')
     OR has_function_privilege('service_role', private_writer, 'EXECUTE')
     OR has_table_privilege('anon','plp_domain.players','INSERT')
     OR has_table_privilege('authenticated','plp_domain.players','SELECT')
     OR has_table_privilege('anon','public.plp_public_room_players_v1','INSERT') THEN
    RAISE EXCEPTION 'Unsafe room registration privileges';
  END IF;

  INSERT INTO plp_domain.rooms (
    convex_id,room_code,title,status,match_time,registration_deadline,max_players,
    closed_message,match_at,registration_deadline_at,registration_auto_close_at,
    registration_state,timezone_label,created_at_ms,updated_at_ms
  ) VALUES (
    room_id,room_code_value,'Room registration contract','Open','21.00','20.50',5,
    'Closed message',(clock_timestamp()+interval '2 days')::text,
    (clock_timestamp()+interval '1 day')::text,
    (clock_timestamp()+interval '1 day')::text,'open','WIB',now_ms,now_ms
  );

  PERFORM set_config('request.jwt.claims','{"role":"anon"}',true);
  result := public.plp_submit_player_to_room_v1(
    room_code_value,'private.person@example.com','Guest Contract','Midlaner','',
    'Epic',NULL,'Ready','Santai aja'
  );
  player_id := result->>'id';
  IF player_id IS NULL OR result->>'roomCode' IS DISTINCT FROM room_code_value THEN
    RAISE EXCEPTION 'Successful registration returned an invalid result';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.plp_public_room_players_v1
      WHERE convex_id=player_id AND name='Guest Contract' AND nickname='Guest Contract') THEN
    RAISE EXCEPTION 'Public player projection exposed or failed to sanitize the submitted name';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.plp_public_rooms_v1
      WHERE convex_id=room_id AND valid_player_count=1) THEN
    RAISE EXCEPTION 'Registration did not update the public room count';
  END IF;

  error_message := NULL;
  BEGIN
    PERFORM public.plp_submit_player_to_room_v1(
      room_code_value,'Another Person','guest contract','Midlaner','',
      'Epic',NULL,'Ready',NULL
    );
  EXCEPTION WHEN SQLSTATE 'P0001' THEN error_message := SQLERRM;
  END;
  IF error_message IS NULL OR error_message NOT LIKE '%Nickname ini sudah terdaftar%' THEN
    RAISE EXCEPTION 'Duplicate nickname was not rejected';
  END IF;

  FOR i IN 1..4 LOOP
    INSERT INTO plp_domain.players (
      convex_id,room_id,name,nickname,main_role,secondary_role,rank,status,is_valid,
      created_at_ms,updated_at_ms
    ) VALUES (
      'filler-'||i||'-'||room_id,room_id,'Filler '||i,'filler-'||i,
      'Roamer','', 'Epic','Ready',true,now_ms+i,now_ms+i
    );
  END LOOP;
  error_message := NULL;
  BEGIN
    PERFORM public.plp_submit_player_to_room_v1(
      room_code_value,'Last Person','last-person','Midlaner','',
      'Epic',NULL,'Ready',NULL
    );
  EXCEPTION WHEN SQLSTATE 'P0001' THEN error_message := SQLERRM;
  END;
  IF error_message IS NULL OR error_message NOT LIKE '%penuh%' THEN
    RAISE EXCEPTION 'Room capacity was not enforced';
  END IF;

  SELECT id,payload INTO settings_id,original_settings FROM plp_app.mabar_settings
    ORDER BY (payload->>'createdAt')::numeric,id LIMIT 1;
  IF settings_id IS NULL THEN RAISE EXCEPTION 'PLP settings fixture is missing'; END IF;
  UPDATE plp_app.mabar_settings SET payload=payload||'{"portalStatus":"maintenance"}'::jsonb
    WHERE id=settings_id;
  error_message := NULL;
  BEGIN
    PERFORM public.plp_submit_player_to_room_v1(
      room_code_value,'Maintenance Person','maintenance-person','Midlaner','',
      'Epic',NULL,'Ready',NULL
    );
  EXCEPTION WHEN SQLSTATE 'P0001' THEN error_message := SQLERRM;
  END;
  IF error_message IS NULL OR error_message NOT LIKE '%Portal lagi maintenance%' THEN
    RAISE EXCEPTION 'Portal maintenance was not enforced';
  END IF;
  UPDATE plp_app.mabar_settings SET payload=original_settings WHERE id=settings_id;

  INSERT INTO plp_domain.profiles (
    convex_id,clerk_user_id,ingame_nickname,mobile_legend_id,main_role,current_rank,
    participation_status,allow_notifications,calendar_connected,registration_mode,
    created_at_ms,updated_at_ms,membership_deactivated_at_ms
  ) VALUES (
    profile_id,clerk_id,'Contract Member','contract-id','Midlaner','Epic',
    'active',false,false,'member',now_ms,now_ms,now_ms
  );
  PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',clerk_id)::text,true);
  error_message := NULL;
  BEGIN
    PERFORM public.plp_submit_player_to_room_v1(
      room_code_value,'Deactivated Person','deactivated-person','Midlaner','',
      'Epic',NULL,'Ready',NULL
    );
  EXCEPTION WHEN SQLSTATE 'P0001' THEN error_message := SQLERRM;
  END;
  IF error_message IS NULL OR error_message NOT LIKE '%Akses member belum tersedia%' THEN
    RAISE EXCEPTION 'Deactivated member was not rejected';
  END IF;

  PERFORM set_config('request.jwt.claims','{"role":"anon"}',true);
  INSERT INTO plp_domain.tournaments (
    convex_id,room_id,name,participant_mode,team_size,format_preset,status,revision,
    created_by,updated_by,created_at_ms,updated_at_ms,registration_policy
  ) VALUES (
    tournament_id,room_id,'V2 contract','solo',1,'single_elimination','draft',0,
    'test','test',now_ms,now_ms,'solo_v2'
  );
  error_message := NULL;
  BEGIN
    PERFORM public.plp_submit_player_to_room_v1(
      room_code_value,'V2 Person','v2-person','Midlaner','',
      'Epic',NULL,'Ready',NULL
    );
  EXCEPTION WHEN SQLSTATE 'P0001' THEN error_message := SQLERRM;
  END;
  IF error_message IS NULL OR error_message NOT LIKE '%hanya menerima pendaftaran member%' THEN
    RAISE EXCEPTION 'The V2 member-only registration policy was not enforced';
  END IF;
  DELETE FROM plp_domain.tournaments WHERE convex_id=tournament_id;

  UPDATE plp_domain.rooms SET status='Closed' WHERE convex_id=room_id;
  error_message := NULL;
  BEGIN
    PERFORM public.plp_submit_player_to_room_v1(
      room_code_value,'Closed Person','closed-person','Midlaner','',
      'Epic',NULL,'Ready',NULL
    );
  EXCEPTION WHEN SQLSTATE 'P0001' THEN error_message := SQLERRM;
  END;
  IF error_message IS DISTINCT FROM 'Closed message' THEN
    RAISE EXCEPTION 'Closed room returned unexpected message: %',coalesce(error_message,'<none>');
  END IF;
END
$test$;

ROLLBACK;
