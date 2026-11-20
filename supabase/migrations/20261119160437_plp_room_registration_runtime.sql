BEGIN;

ALTER TABLE plp_domain.rooms
  ADD COLUMN IF NOT EXISTS registration_starts_at text,
  ADD COLUMN IF NOT EXISTS registration_auto_close_at text,
  ADD COLUMN IF NOT EXISTS registration_closed_reason text,
  ADD COLUMN IF NOT EXISTS registration_opened_at_ms double precision,
  ADD COLUMN IF NOT EXISTS registration_closed_at_ms double precision;
ALTER TABLE plp_domain.players
  ADD COLUMN IF NOT EXISTS mood text,
  ADD COLUMN IF NOT EXISTS is_captain boolean;
ALTER TABLE plp_domain.profiles
  ADD COLUMN IF NOT EXISTS membership_deactivated_at_ms double precision,
  ADD COLUMN IF NOT EXISTS membership_deleted_at_ms double precision;
ALTER TABLE plp_domain.tournaments
  ADD COLUMN IF NOT EXISTS registration_policy text;

UPDATE plp_domain.rooms r SET
  registration_starts_at = nullif(d.payload->>'registrationStartsAt',''),
  registration_auto_close_at = nullif(d.payload->>'registrationAutoCloseAt',''),
  registration_closed_reason = nullif(d.payload->>'registrationClosedReason',''),
  registration_opened_at_ms = nullif(d.payload->>'registrationOpenedAt','')::double precision,
  registration_closed_at_ms = nullif(d.payload->>'registrationClosedAt','')::double precision
FROM plp_runtime.compat_documents d
WHERE d.collection_name='rooms' AND d.convex_id=r.convex_id;
UPDATE plp_domain.players p SET
  mood = nullif(d.payload->>'mood',''),
  is_captain = CASE WHEN jsonb_typeof(d.payload->'isCaptain')='boolean'
    THEN (d.payload->>'isCaptain')::boolean ELSE NULL END
FROM plp_runtime.compat_documents d
WHERE d.collection_name='players' AND d.convex_id=p.convex_id;
UPDATE plp_domain.profiles p SET
  membership_deactivated_at_ms = nullif(d.payload->>'membershipDeactivatedAt','')::double precision,
  membership_deleted_at_ms = nullif(d.payload->>'membershipDeletedAt','')::double precision
FROM plp_runtime.compat_documents d
WHERE d.collection_name='profiles' AND d.convex_id=p.convex_id;
UPDATE plp_domain.tournaments t SET
  registration_policy = nullif(d.payload->>'registrationPolicy','')
FROM plp_runtime.compat_documents d
WHERE d.collection_name='tournaments' AND d.convex_id=t.convex_id;

CREATE UNIQUE INDEX IF NOT EXISTS idx_plp_players_room_nickname_unique
  ON plp_domain.players(room_id, lower(btrim(nickname)))
  WHERE room_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.plp_public_room_players_v1 (
  convex_id text PRIMARY KEY,
  room_id text NOT NULL,
  room_code text NOT NULL,
  name text NOT NULL,
  nickname text NOT NULL,
  main_role text NOT NULL,
  secondary_role text NOT NULL,
  rank text NOT NULL,
  rank_stars double precision,
  status text NOT NULL,
  is_valid boolean NOT NULL,
  team_name text,
  assigned_role text,
  mood text,
  registered_team_name text,
  is_captain boolean,
  created_at_ms double precision NOT NULL,
  updated_at_ms double precision NOT NULL
);
CREATE INDEX IF NOT EXISTS plp_public_room_players_room_idx
  ON public.plp_public_room_players_v1(room_code, created_at_ms, convex_id);
ALTER TABLE public.plp_public_room_players_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plp_public_room_players_v1 FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.plp_public_room_players_v1 TO anon,authenticated;
CREATE POLICY plp_public_room_players_v1_read ON public.plp_public_room_players_v1
  FOR SELECT TO anon,authenticated USING (true);

CREATE OR REPLACE FUNCTION plp_runtime.public_player_display_value_v1(p_value text)
RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $function$
DECLARE v text := pg_catalog.btrim(p_value); digits text;
BEGIN
  IF v IS NULL OR v='' OR v ~ '[^[:space:]]+@[^[:space:]]+\.[^[:space:]]+'
     OR v ~* '^(user|profile)_[a-z0-9_-]{8,}$' THEN RETURN NULL; END IF;
  digits := pg_catalog.regexp_replace(v,'[^0-9]','','g');
  IF pg_catalog.length(digits) BETWEEN 8 AND 15 THEN RETURN NULL; END IF;
  RETURN v;
END
$function$;

CREATE OR REPLACE FUNCTION plp_runtime.public_player_display_name_v1(p_nickname text,p_name text)
RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $function$
  SELECT coalesce(
    plp_runtime.public_player_display_value_v1(p_nickname),
    plp_runtime.public_player_display_value_v1(p_name),
    'Member PLP'
  )
$function$;

CREATE OR REPLACE FUNCTION plp_runtime.refresh_public_room_player_projection_v1(p_player_id text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE player_row plp_domain.players%ROWTYPE; room_code_value text; display_value text;
BEGIN
  SELECT * INTO player_row FROM plp_domain.players WHERE convex_id=p_player_id;
  IF NOT FOUND OR player_row.room_id IS NULL THEN
    DELETE FROM public.plp_public_room_players_v1 WHERE convex_id=p_player_id;
    RETURN;
  END IF;
  SELECT r.room_code INTO room_code_value FROM plp_domain.rooms r
    WHERE r.convex_id=player_row.room_id;
  IF NOT FOUND THEN
    DELETE FROM public.plp_public_room_players_v1 WHERE convex_id=p_player_id;
    RETURN;
  END IF;
  display_value := plp_runtime.public_player_display_name_v1(player_row.nickname,player_row.name);
  INSERT INTO public.plp_public_room_players_v1 (
    convex_id,room_id,room_code,name,nickname,main_role,secondary_role,rank,
    rank_stars,status,is_valid,team_name,assigned_role,mood,registered_team_name,
    is_captain,created_at_ms,updated_at_ms
  ) VALUES (
    player_row.convex_id,player_row.room_id,room_code_value,display_value,display_value,
    player_row.main_role,player_row.secondary_role,player_row.rank,player_row.rank_stars,
    player_row.status,player_row.is_valid,player_row.team_name,player_row.assigned_role,
    player_row.mood,player_row.registered_team_name,player_row.is_captain,
    player_row.created_at_ms,player_row.updated_at_ms
  )
  ON CONFLICT (convex_id) DO UPDATE SET
    room_id=EXCLUDED.room_id,room_code=EXCLUDED.room_code,name=EXCLUDED.name,
    nickname=EXCLUDED.nickname,main_role=EXCLUDED.main_role,
    secondary_role=EXCLUDED.secondary_role,rank=EXCLUDED.rank,
    rank_stars=EXCLUDED.rank_stars,status=EXCLUDED.status,is_valid=EXCLUDED.is_valid,
    team_name=EXCLUDED.team_name,assigned_role=EXCLUDED.assigned_role,
    mood=EXCLUDED.mood,registered_team_name=EXCLUDED.registered_team_name,
    is_captain=EXCLUDED.is_captain,created_at_ms=EXCLUDED.created_at_ms,
    updated_at_ms=EXCLUDED.updated_at_ms;
END
$function$;

CREATE OR REPLACE FUNCTION plp_runtime.sync_public_room_player_v1()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
BEGIN
  IF TG_OP='DELETE' THEN
    PERFORM plp_runtime.refresh_public_room_player_projection_v1(OLD.convex_id);
    RETURN OLD;
  END IF;
  PERFORM plp_runtime.refresh_public_room_player_projection_v1(NEW.convex_id);
  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION plp_runtime.sync_public_room_player_codes_v1()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
BEGIN
  IF OLD.room_code IS DISTINCT FROM NEW.room_code THEN
    UPDATE public.plp_public_room_players_v1
      SET room_code=NEW.room_code WHERE room_id=NEW.convex_id;
  END IF;
  RETURN NEW;
END
$function$;

REVOKE ALL ON FUNCTION plp_runtime.public_player_display_value_v1(text),
  plp_runtime.public_player_display_name_v1(text,text),
  plp_runtime.refresh_public_room_player_projection_v1(text),
  plp_runtime.sync_public_room_player_v1(),
  plp_runtime.sync_public_room_player_codes_v1()
  FROM PUBLIC,anon,authenticated,service_role;

INSERT INTO public.plp_public_room_players_v1 (
  convex_id,room_id,room_code,name,nickname,main_role,secondary_role,rank,
  rank_stars,status,is_valid,team_name,assigned_role,mood,registered_team_name,
  is_captain,created_at_ms,updated_at_ms
)
SELECT p.convex_id,p.room_id,r.room_code,
  plp_runtime.public_player_display_name_v1(p.nickname,p.name),
  plp_runtime.public_player_display_name_v1(p.nickname,p.name),
  p.main_role,p.secondary_role,p.rank,p.rank_stars,p.status,p.is_valid,
  p.team_name,p.assigned_role,p.mood,p.registered_team_name,p.is_captain,
  p.created_at_ms,p.updated_at_ms
FROM plp_domain.players p
JOIN plp_domain.rooms r ON r.convex_id=p.room_id
ON CONFLICT (convex_id) DO UPDATE SET
  room_id=EXCLUDED.room_id,room_code=EXCLUDED.room_code,name=EXCLUDED.name,
  nickname=EXCLUDED.nickname,main_role=EXCLUDED.main_role,
  secondary_role=EXCLUDED.secondary_role,rank=EXCLUDED.rank,
  rank_stars=EXCLUDED.rank_stars,status=EXCLUDED.status,is_valid=EXCLUDED.is_valid,
  team_name=EXCLUDED.team_name,assigned_role=EXCLUDED.assigned_role,
  mood=EXCLUDED.mood,registered_team_name=EXCLUDED.registered_team_name,
  is_captain=EXCLUDED.is_captain,created_at_ms=EXCLUDED.created_at_ms,
  updated_at_ms=EXCLUDED.updated_at_ms;

CREATE TRIGGER plp_domain_players_public_roster_v1
  AFTER INSERT OR UPDATE OR DELETE ON plp_domain.players
  FOR EACH ROW EXECUTE FUNCTION plp_runtime.sync_public_room_player_v1();
CREATE TRIGGER plp_domain_rooms_public_roster_code_v1
  AFTER UPDATE OF room_code ON plp_domain.rooms
  FOR EACH ROW EXECUTE FUNCTION plp_runtime.sync_public_room_player_codes_v1();

DO $publication$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public'
      AND tablename='plp_public_room_players_v1') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.plp_public_room_players_v1';
  END IF;
END
$publication$;

CREATE OR REPLACE FUNCTION plp_runtime.parse_legacy_room_time_v1(p_value text,p_timezone_label text)
RETURNS timestamptz
LANGUAGE plpgsql STABLE SET search_path = '' AS $function$
DECLARE parts text[]; hours_value integer; minutes_value integer; zone_name text;
BEGIN
  parts := pg_catalog.regexp_match(pg_catalog.btrim(p_value),
    '^([0-9]{1,2})[.:]([0-9]{2})([[:space:]]*(WIB|WITA|WIT))?$','i');
  IF parts IS NULL THEN RETURN NULL; END IF;
  hours_value := parts[1]::integer;
  minutes_value := parts[2]::integer;
  IF hours_value NOT BETWEEN 0 AND 23 OR minutes_value NOT BETWEEN 0 AND 59 THEN
    RETURN NULL;
  END IF;
  zone_name := CASE pg_catalog.upper(p_timezone_label)
    WHEN 'WITA' THEN 'Asia/Makassar' WHEN 'WIT' THEN 'Asia/Jayapura'
    ELSE 'Asia/Jakarta' END;
  RETURN ((pg_catalog.statement_timestamp() AT TIME ZONE zone_name)::date
    + pg_catalog.make_time(hours_value,minutes_value,0)) AT TIME ZONE zone_name;
END
$function$;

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
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  v_clerk_user_id text := nullif(auth.jwt()->>'sub','');
  profile_count integer := 0;
  is_deactivated boolean := false;
  settings_payload jsonb;
  room_row plp_domain.rooms%ROWTYPE;
  room_id_value text;
  room_code_value text := pg_catalog.btrim(p_room_code);
  input_name text := pg_catalog.btrim(p_name);
  input_nickname text := pg_catalog.btrim(p_nickname);
  display_name_value text;
  display_nickname_value text;
  normalized_nickname text;
  match_time_value timestamptz;
  deadline_value timestamptz;
  starts_value timestamptz;
  now_value timestamptz := pg_catalog.clock_timestamp();
  current_occupancy integer;
  player_id text := gen_random_uuid()::text;
  mood_value text := nullif(p_mood,'');
  stars_value double precision;
BEGIN
  IF v_clerk_user_id IS NOT NULL THEN
    SELECT count(*)::integer,
      coalesce(bool_or(coalesce(membership_deactivated_at_ms>0,false)
        OR coalesce(membership_deleted_at_ms>0,false)),false)
    INTO profile_count,is_deactivated
    FROM plp_domain.profiles WHERE plp_domain.profiles.clerk_user_id=v_clerk_user_id;
    IF profile_count>1 THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Linkage profile History ambigu.';
    END IF;
    IF is_deactivated THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Akses member belum tersedia.';
    END IF;
  END IF;

  SELECT s.payload INTO settings_payload FROM plp_app.mabar_settings s
    ORDER BY (s.payload->>'createdAt')::numeric,s.id LIMIT 1;
  IF settings_payload->>'portalStatus'='maintenance' THEN
    RAISE EXCEPTION USING ERRCODE='P0001',
      MESSAGE='Portal lagi maintenance. Admin lagi setup, balik lagi sebentar ya 🛠️';
  END IF;

  IF room_code_value IS NULL OR room_code_value='' OR pg_catalog.length(room_code_value)>100 THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Room mabar tidak ditemukan.';
  END IF;
  SELECT r.* INTO room_row FROM plp_domain.rooms r
    WHERE r.room_code=room_code_value FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Room mabar tidak ditemukan.'; END IF;
  room_id_value := room_row.convex_id;

  IF EXISTS (SELECT 1 FROM plp_domain.tournaments t
    WHERE t.room_id=room_id_value AND t.registration_policy='solo_v2') THEN
    RAISE EXCEPTION USING ERRCODE='P0001',
      MESSAGE='Event ini hanya menerima pendaftaran member melalui akun.';
  END IF;

  IF input_name IS NULL OR input_name='' THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Nama belum diisi.';
  END IF;
  IF input_nickname IS NULL OR input_nickname='' THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Nickname ML belum diisi.';
  END IF;
  IF pg_catalog.length(input_name)>256 OR pg_catalog.length(input_nickname)>256 THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Nama atau nickname terlalu panjang.';
  END IF;
  IF nullif(pg_catalog.btrim(p_main_role),'') IS NULL THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Pilih role utama dulu.';
  END IF;
  IF nullif(pg_catalog.btrim(p_rank),'') IS NULL THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Pilih rank dulu.';
  END IF;
  IF nullif(pg_catalog.btrim(p_status),'') IS NULL THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Pilih status dulu.';
  END IF;
  IF mood_value IS NOT NULL AND mood_value NOT IN (
    'Santai aja','Ngantuk tapi gas','Cari hiburan','Butuh win',
    'Nunggu aman','Lagi cooldown hidup','War tipis-tipis'
  ) THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Mood tidak valid.';
  END IF;

  display_nickname_value := coalesce(
    plp_runtime.public_player_display_value_v1(input_nickname),
    plp_runtime.public_player_display_value_v1(input_name),
    'Member PLP'
  );
  display_name_value := coalesce(
    plp_runtime.public_player_display_value_v1(input_name),
    plp_runtime.public_player_display_value_v1(display_nickname_value),
    'Member PLP'
  );
  normalized_nickname := pg_catalog.lower(display_nickname_value);

  IF room_row.status<>'Open' THEN
    IF room_row.status='Closed' THEN
      RAISE EXCEPTION USING ERRCODE='P0001',
        MESSAGE=coalesce(nullif(pg_catalog.btrim(room_row.closed_message),''),'Form mabar sudah ditutup.');
    END IF;
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Pendaftaran untuk room ini tidak tersedia.';
  END IF;
  IF room_row.registration_state='closed' THEN
    IF room_row.registration_closed_reason='deadline' THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Form mabar sudah ditutup. Tunggu admin split team dan share hasilnya di grup WhatsApp.';
    ELSIF room_row.registration_closed_reason='capacity' THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Slot mabar sudah penuh. Tunggu arahan admin di grup WhatsApp.';
    END IF;
    RAISE EXCEPTION USING ERRCODE='P0001',
      MESSAGE=coalesce(nullif(pg_catalog.btrim(room_row.closed_message),''),'Form mabar sudah ditutup.');
  END IF;
  IF room_row.max_players<5 OR room_row.max_players<>pg_catalog.trunc(room_row.max_players) THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Konfigurasi kapasitas room tidak valid.';
  END IF;

  IF room_row.registration_starts_at IS NOT NULL THEN
    BEGIN starts_value := room_row.registration_starts_at::timestamptz;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Tanggal mulai pendaftaran room tidak valid.';
    END;
    IF starts_value>now_value THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Pendaftaran belum dimulai.';
    END IF;
  END IF;
  IF room_row.registration_deadline_at IS NOT NULL THEN
    BEGIN PERFORM room_row.registration_deadline_at::timestamptz;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Jadwal pendaftaran room tidak valid.';
    END;
  ELSIF plp_runtime.parse_legacy_room_time_v1(room_row.registration_deadline,room_row.timezone_label) IS NULL THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Jadwal pendaftaran room tidak valid.';
  END IF;
  IF room_row.match_at IS NOT NULL THEN
    BEGIN match_time_value := room_row.match_at::timestamptz;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Jadwal pertandingan room tidak valid.';
    END;
  ELSE
    match_time_value := plp_runtime.parse_legacy_room_time_v1(room_row.match_time,room_row.timezone_label);
  END IF;
  IF room_row.registration_auto_close_at IS NOT NULL THEN
    BEGIN deadline_value := room_row.registration_auto_close_at::timestamptz;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Jadwal pendaftaran room tidak valid.';
    END;
  ELSIF room_row.registration_deadline_at IS NOT NULL THEN
    deadline_value := room_row.registration_deadline_at::timestamptz;
  ELSE
    deadline_value := plp_runtime.parse_legacy_room_time_v1(room_row.registration_deadline,room_row.timezone_label);
  END IF;

  SELECT count(*)::integer INTO current_occupancy FROM plp_domain.players p
    WHERE p.room_id=room_id_value AND p.is_valid=true;
  IF current_occupancy>=room_row.max_players THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Slot mabar sudah penuh.';
  END IF;
  IF match_time_value IS NOT NULL AND now_value>=match_time_value THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Mabar sudah dimulai. Tunggu sesi berikutnya ya.';
  END IF;
  IF deadline_value IS NOT NULL AND now_value>=deadline_value THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Form mabar sudah ditutup. Tunggu admin split team dan share hasilnya di grup WhatsApp.';
  END IF;
  IF EXISTS (SELECT 1 FROM plp_domain.players p
    WHERE p.room_id=room_id_value AND pg_catalog.lower(pg_catalog.btrim(p.nickname))=normalized_nickname) THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Nickname ini sudah terdaftar di room ini.';
  END IF;

  IF p_rank IN ('Mythic','Mythical Honor','Mythical Glory','Mythical Immortal') THEN
    IF p_rank_stars IS NULL THEN stars_value:=0;
    ELSIF p_rank_stars<0 OR p_rank_stars>9999 OR p_rank_stars<>pg_catalog.trunc(p_rank_stars) THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Jumlah Bintang tidak valid.';
    ELSE stars_value:=p_rank_stars;
    END IF;
  ELSE stars_value:=NULL;
  END IF;

  INSERT INTO plp_domain.players (
    convex_id,room_id,name,nickname,main_role,secondary_role,rank,rank_stars,
    status,is_valid,mood,created_at_ms,updated_at_ms
  ) VALUES (
    player_id,room_id_value,input_name,display_nickname_value,
    pg_catalog.btrim(p_main_role),coalesce(pg_catalog.btrim(p_secondary_role),''),
    pg_catalog.btrim(p_rank),stars_value,pg_catalog.btrim(p_status),true,mood_value,
    (extract(epoch FROM now_value)*1000)::double precision,
    (extract(epoch FROM now_value)*1000)::double precision
  );
  RETURN jsonb_build_object('id',player_id,'roomCode',room_row.room_code);
END
$function$;

REVOKE ALL ON FUNCTION plp_runtime.public_player_display_value_v1(text),
  plp_runtime.public_player_display_name_v1(text,text),
  plp_runtime.refresh_public_room_player_projection_v1(text),
  plp_runtime.sync_public_room_player_v1(),
  plp_runtime.sync_public_room_player_codes_v1(),
  plp_runtime.parse_legacy_room_time_v1(text,text),
  public.plp_submit_player_to_room_v1(text,text,text,text,text,text,double precision,text,text)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.plp_submit_player_to_room_v1(
  text,text,text,text,text,text,double precision,text,text
) TO anon,authenticated;
COMMIT;
