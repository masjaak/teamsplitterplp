BEGIN;

ALTER TABLE plp_app.member_profile_runtime_controls
  ADD COLUMN IF NOT EXISTS profile_update_enabled boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION plp_app.profile_update_snapshot_v1(
  p_profile plp_domain.profiles
) RETURNS jsonb
LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path = '' AS $function$
  SELECT jsonb_build_object(
    'displayName',(p_profile).display_name,
    'discordUsername',(p_profile).discord_username,
    'whatsappName',(p_profile).whatsapp_name,
    'ingameNickname',(p_profile).ingame_nickname,
    'ingameNicknameDisplay',(p_profile).ingame_nickname_display,
    'mobileLegendId',(p_profile).mobile_legend_id,
    'mlbbId',(p_profile).mlbb_id,
    'mlbbServer',(p_profile).mlbb_server,
    'mlbbServerId',(p_profile).mlbb_server_id,
    'mainRole',(p_profile).main_role,
    'secondaryRole',(p_profile).secondary_role,
    'currentRank',(p_profile).current_rank,
    'currentRankStars',(p_profile).current_rank_stars,
    'usualPlayTime',(p_profile).usual_play_time,
    'province',(p_profile).province,
    'provinceNormalized',(p_profile).province_normalized,
    'cityOrRegency',(p_profile).city_or_regency,
    'cityOrRegencyNormalized',(p_profile).city_or_regency_normalized,
    'district',(p_profile).district,
    'districtNormalized',(p_profile).district_normalized,
    'alreadyJoinedCommunityGroup',(p_profile).already_joined_community_group,
    'referralName',(p_profile).referral_name,
    'reasonToJoin',(p_profile).reason_to_join,
    'cultureConsent',(p_profile).culture_consent,
    'maritalStatus',(p_profile).marital_status,
    'eligibilityAttestedAt',(p_profile).eligibility_attested_at_ms,
    'hasChildren',(p_profile).has_children,
    'discoverySource',(p_profile).discovery_source,
    'registrationMode',(p_profile).registration_mode,
    'allowNotifications',(p_profile).allow_notifications,
    'avatar',(p_profile).avatar
  )
$function$;
REVOKE ALL ON FUNCTION plp_app.profile_update_snapshot_v1(plp_domain.profiles)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE TABLE IF NOT EXISTS public.plp_profile_update_self_v1 (
  profile_id text PRIMARY KEY REFERENCES plp_domain.profiles(convex_id) ON DELETE CASCADE,
  clerk_user_id text NOT NULL,
  request_id text NOT NULL UNIQUE REFERENCES plp_domain.profile_update_requests(convex_id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status='pending'),
  changed_fields text[] NOT NULL,
  submitted_at_ms double precision NOT NULL,
  updated_at_ms double precision NOT NULL
);
CREATE INDEX IF NOT EXISTS plp_profile_update_self_clerk_user_idx
  ON public.plp_profile_update_self_v1(clerk_user_id);
ALTER TABLE public.plp_profile_update_self_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plp_profile_update_self_v1 FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.plp_profile_update_self_v1 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.plp_profile_update_self_v1 TO authenticated;
DROP POLICY IF EXISTS plp_profile_update_self_owner_select ON public.plp_profile_update_self_v1;
CREATE POLICY plp_profile_update_self_owner_select
  ON public.plp_profile_update_self_v1 FOR SELECT TO authenticated
  USING (clerk_user_id=(auth.jwt()->>'sub') AND (auth.jwt()->>'role')='authenticated');

CREATE TABLE IF NOT EXISTS public.plp_profile_update_admin_signal_v1 (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  version bigint NOT NULL DEFAULT 0,
  updated_at_ms double precision NOT NULL DEFAULT 0
);
INSERT INTO public.plp_profile_update_admin_signal_v1(singleton,version,updated_at_ms)
VALUES (true,0,0) ON CONFLICT(singleton) DO NOTHING;
ALTER TABLE public.plp_profile_update_admin_signal_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plp_profile_update_admin_signal_v1 FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.plp_profile_update_admin_signal_v1 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.plp_profile_update_admin_signal_v1 TO anon,authenticated;
DROP POLICY IF EXISTS plp_profile_update_admin_signal_public_read ON public.plp_profile_update_admin_signal_v1;
CREATE POLICY plp_profile_update_admin_signal_public_read
  ON public.plp_profile_update_admin_signal_v1 FOR SELECT TO anon,authenticated
  USING (singleton);

CREATE OR REPLACE FUNCTION plp_app.sync_profile_update_signals_v1()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  v_profile_id text;
  v_now double precision := pg_catalog.date_part('epoch',pg_catalog.clock_timestamp())*1000;
BEGIN
  v_profile_id := CASE WHEN TG_OP='DELETE' THEN OLD.profile_id ELSE NEW.profile_id END;
  DELETE FROM public.plp_profile_update_self_v1 WHERE profile_id=v_profile_id;
  INSERT INTO public.plp_profile_update_self_v1(
    profile_id,clerk_user_id,request_id,status,changed_fields,submitted_at_ms,updated_at_ms
  )
  SELECT request.profile_id,profile.clerk_user_id,request.convex_id,request.status,
    request.changed_fields,request.submitted_at_ms,request.updated_at_ms
  FROM plp_domain.profile_update_requests request
  JOIN plp_domain.profiles profile ON profile.convex_id=request.profile_id
  WHERE request.profile_id=v_profile_id AND request.status='pending'
  ORDER BY request.submitted_at_ms DESC,request.convex_id
  LIMIT 1;
  UPDATE public.plp_profile_update_admin_signal_v1
  SET version=version+1,updated_at_ms=v_now WHERE singleton=true;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION plp_app.sync_profile_update_signals_v1()
  FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS profile_update_request_signal_refresh ON plp_domain.profile_update_requests;
CREATE TRIGGER profile_update_request_signal_refresh
  AFTER INSERT OR UPDATE OR DELETE ON plp_domain.profile_update_requests
  FOR EACH ROW EXECUTE FUNCTION plp_app.sync_profile_update_signals_v1();

INSERT INTO public.plp_profile_update_self_v1(
  profile_id,clerk_user_id,request_id,status,changed_fields,submitted_at_ms,updated_at_ms
)
SELECT request.profile_id,profile.clerk_user_id,request.convex_id,request.status,
  request.changed_fields,request.submitted_at_ms,request.updated_at_ms
FROM plp_domain.profile_update_requests request
JOIN plp_domain.profiles profile ON profile.convex_id=request.profile_id
WHERE request.status='pending'
ON CONFLICT(profile_id) DO UPDATE SET
  clerk_user_id=excluded.clerk_user_id,request_id=excluded.request_id,status=excluded.status,
  changed_fields=excluded.changed_fields,submitted_at_ms=excluded.submitted_at_ms,
  updated_at_ms=excluded.updated_at_ms;
UPDATE public.plp_profile_update_admin_signal_v1
SET version=version+1,updated_at_ms=pg_catalog.date_part('epoch',pg_catalog.clock_timestamp())*1000
WHERE singleton=true AND EXISTS (SELECT 1 FROM public.plp_profile_update_self_v1);

ALTER TABLE public.plp_profile_update_self_v1 REPLICA IDENTITY FULL;
ALTER TABLE public.plp_profile_update_admin_signal_v1 REPLICA IDENTITY FULL;
DO $publication$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime'
      AND schemaname='public' AND tablename='plp_profile_update_self_v1') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.plp_profile_update_self_v1;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime'
      AND schemaname='public' AND tablename='plp_profile_update_admin_signal_v1') THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.plp_profile_update_admin_signal_v1;
    END IF;
  END IF;
END $publication$;

CREATE OR REPLACE FUNCTION plp_app.member_profile_update_internal_v1(
  p_profile jsonb,p_mode text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  v_user_id text := nullif(auth.jwt()->>'sub','');
  v_row plp_domain.profiles%ROWTYPE;
  v_snapshot jsonb;
  v_candidate jsonb;
  v_patch jsonb := '{}'::jsonb;
  v_changes jsonb := '{}'::jsonb;
  v_changed_fields text[] := '{}';
  v_field text;
  v_profile_id text;
  v_request_id text;
  v_audit_id text;
  v_dedupe text;
  v_now double precision := pg_catalog.date_part('epoch',pg_catalog.clock_timestamp())*1000;
  v_status text;
  v_display_name text;
  v_plp_username text;
  v_discord_username text;
  v_whatsapp_name text;
  v_whatsapp_digits text;
  v_nickname_display text;
  v_mlbb_id text;
  v_mlbb_server text;
  v_main_role text;
  v_secondary_role text;
  v_current_rank text;
  v_rank_stars double precision;
  v_usual_play_time text;
  v_province text;
  v_province_normalized text;
  v_city text;
  v_city_normalized text;
  v_district text;
  v_district_normalized text;
  v_group_status text;
  v_referral_name text;
  v_reason text;
  v_registration_mode text;
  v_culture_consent boolean;
  v_allow_notifications boolean;
  v_calendar_connected boolean;
  v_participation_status text;
  v_avatar text;
  v_marital_status text;
  v_eligibility_attested_at double precision;
  v_has_children boolean;
  v_discovery_source text;
  v_submitted_at double precision;
  v_waiting_reason text;
  v_complete boolean;
  v_is_new_request boolean := false;
  v_rows integer;
  v_safe_name text;
BEGIN
  IF v_user_id IS NULL OR (auth.jwt()->>'role') IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='authenticated Clerk session required';
  END IF;
  IF p_mode NOT IN ('edit','onboarding') OR p_profile IS NULL
    OR jsonb_typeof(p_profile) IS DISTINCT FROM 'object'
    OR pg_catalog.octet_length(p_profile::text)>65536 THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_payload_invalid';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_object_keys(p_profile) AS supplied(key)
    WHERE supplied.key NOT IN (
      'displayName','plpUsername','discordUsername','whatsappName','ingameNickname',
      'mobileLegendId','mlbbId','mlbbServer','mlbbServerId','mainRole','secondaryRole',
      'currentRank','currentRankStars','usualPlayTime','province','cityOrRegency','district',
      'alreadyJoinedCommunityGroup','referralName','reasonToJoin','cultureConsent',
      'allowNotifications','calendarConnected','participationStatus','registrationMode','avatar',
      'notificationConsent','maritalStatus','eligibilityAttested','hasChildren','discoverySource'
    )
  ) THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_field_not_allowed'; END IF;
  IF p_mode='onboarding' AND p_profile->>'notificationConsent' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='notification_consent_required';
  END IF;
  IF p_mode='onboarding' AND (p_profile ? 'calendarConnected' OR p_profile ? 'participationStatus') THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_field_not_allowed';
  END IF;
  IF p_mode='edit' AND (p_profile ? 'notificationConsent' OR p_profile ? 'maritalStatus'
    OR p_profile ? 'eligibilityAttested' OR p_profile ? 'hasChildren' OR p_profile ? 'discoverySource') THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_field_not_allowed';
  END IF;
  IF p_mode='onboarding' AND (
    NOT (p_profile ? 'displayName') OR NOT (p_profile ? 'whatsappName')
    OR NOT (p_profile ? 'ingameNickname') OR NOT (p_profile ? 'mainRole')
    OR NOT (p_profile ? 'currentRank') OR NOT (p_profile ? 'province')
    OR NOT (p_profile ? 'cityOrRegency') OR NOT (p_profile ? 'alreadyJoinedCommunityGroup')
    OR NOT (p_profile ? 'reasonToJoin') OR NOT (p_profile ? 'cultureConsent')
    OR NOT (p_profile ? 'registrationMode')
    OR NOT (p_profile ? 'mlbbId' OR p_profile ? 'mobileLegendId')
  ) THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_required_field'; END IF;
  IF EXISTS (
    SELECT 1 FROM plp_app.clerk_admin_access access
    WHERE access.clerk_user_id=v_user_id AND access.status='active'
      AND access.role IN ('admin','superadmin')
  ) THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='admin_profile_not_allowed'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM plp_app.member_profile_runtime_controls
    WHERE control_key='member_profile_create' AND profile_update_enabled AND admin_map_verified
  ) THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_update_not_ready'; END IF;

  SELECT * INTO v_row FROM plp_domain.profiles WHERE clerk_user_id=v_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_not_found'; END IF;
  v_profile_id := v_row.convex_id;
  v_status := v_row.member_status;
  IF v_status IN ('rejected','banned') OR v_row.moderation_status='blocked' THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_status_cannot_update';
  END IF;
  IF p_mode='edit' AND v_status IS DISTINCT FROM 'verified_member' THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_edit_requires_verified_member';
  END IF;
  IF p_mode='onboarding' AND (p_profile ? 'maritalStatus' OR p_profile ? 'eligibilityAttested') THEN
    v_marital_status := plp_app.clean_member_profile_text(p_profile->>'maritalStatus',40,true);
    IF v_marital_status NOT IN ('married','divorced','widowed')
      OR p_profile->>'eligibilityAttested' IS DISTINCT FROM 'true' THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='eligibility_attestation_invalid';
    END IF;
    v_eligibility_attested_at := v_now;
    v_patch := v_patch || jsonb_build_object(
      'maritalStatus',v_marital_status,'eligibilityAttestedAt',v_eligibility_attested_at
    );
  ELSE
    v_marital_status := v_row.marital_status;
    v_eligibility_attested_at := v_row.eligibility_attested_at_ms;
  END IF;

  v_display_name := v_row.display_name;
  IF p_profile ? 'displayName' THEN
    v_display_name := plp_app.clean_member_profile_text(p_profile->>'displayName',80,true);
    v_patch := v_patch || jsonb_build_object('displayName',v_display_name);
  ELSIF p_mode='onboarding' THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_required_field';
  END IF;
  v_plp_username := v_row.plp_username;
  IF p_profile ? 'plpUsername' THEN
    v_plp_username := coalesce(plp_app.clean_member_profile_text(p_profile->>'plpUsername',24,false),v_row.plp_username);
    IF v_plp_username IS NOT NULL AND v_plp_username !~ '^[a-zA-Z0-9._-]{2,24}$' THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='plp_username_invalid';
    END IF;
  END IF;
  v_discord_username := v_row.discord_username;
  IF p_profile ? 'discordUsername' THEN
    v_discord_username := plp_app.clean_member_profile_text(p_profile->>'discordUsername',80,false);
    v_patch := v_patch || jsonb_build_object('discordUsername',v_discord_username);
  END IF;
  v_whatsapp_name := v_row.whatsapp_name;
  IF p_profile ? 'whatsappName' THEN
    v_whatsapp_digits := pg_catalog.normalize(pg_catalog.btrim(coalesce(p_profile->>'whatsappName','')),NFKC);
    v_whatsapp_digits := pg_catalog.regexp_replace(v_whatsapp_digits,'[[:space:]()+-]','','g');
    IF v_whatsapp_digits !~ '^[0-9]+$' OR pg_catalog.length(v_whatsapp_digits) NOT BETWEEN 10 AND 15
      OR v_whatsapp_digits !~ '^(08|62)' THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='whatsapp_invalid';
    END IF;
    v_whatsapp_name := v_whatsapp_digits;
    v_patch := v_patch || jsonb_build_object('whatsappName',v_whatsapp_name);
  ELSIF p_mode='onboarding' THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_required_field';
  END IF;
  v_nickname_display := v_row.ingame_nickname_display;
  IF p_profile ? 'ingameNickname' THEN
    v_nickname_display := plp_app.clean_member_profile_text(p_profile->>'ingameNickname',32,true);
    v_patch := v_patch || jsonb_build_object(
      'ingameNickname',pg_catalog.lower(v_nickname_display),
      'ingameNicknameDisplay',v_nickname_display
    );
  ELSIF p_mode='onboarding' THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_required_field';
  END IF;

  v_mlbb_id := coalesce(v_row.mlbb_id,v_row.mobile_legend_id);
  IF p_profile ? 'mlbbId' OR p_profile ? 'mobileLegendId' THEN
    IF p_profile ? 'mlbbId' THEN
      v_mlbb_id := plp_app.clean_member_profile_text(p_profile->>'mlbbId',32,true);
    ELSE
      v_mlbb_id := plp_app.clean_member_profile_text(p_profile->>'mobileLegendId',32,true);
    END IF;
    IF v_mlbb_id !~ '^[0-9]{4,16}$' THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='mlbb_id_invalid';
    END IF;
    v_patch := v_patch || jsonb_build_object('mobileLegendId',v_mlbb_id,'mlbbId',v_mlbb_id);
  ELSIF p_mode='onboarding' THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_required_field';
  END IF;
  v_mlbb_server := coalesce(v_row.mlbb_server_id,v_row.mlbb_server);
  IF p_profile ? 'mlbbServerId' OR p_profile ? 'mlbbServer' THEN
    IF p_profile ? 'mlbbServerId' THEN
      v_mlbb_server := plp_app.clean_member_profile_text(p_profile->>'mlbbServerId',8,false);
    ELSE
      v_mlbb_server := plp_app.clean_member_profile_text(p_profile->>'mlbbServer',8,false);
    END IF;
    IF v_mlbb_server IS NOT NULL AND v_mlbb_server !~ '^[0-9]{1,6}$' THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='mlbb_server_invalid';
    END IF;
    IF p_mode='onboarding' AND v_mlbb_server IS NULL THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='mlbb_server_required';
    END IF;
    v_patch := v_patch || jsonb_build_object('mlbbServer',v_mlbb_server,'mlbbServerId',v_mlbb_server);
  END IF;

  v_main_role := v_row.main_role;
  IF p_profile ? 'mainRole' THEN
    v_main_role := plp_app.clean_member_profile_text(p_profile->>'mainRole',32,true);
    IF v_main_role NOT IN ('EXP','Mid','Jungle','Gold','Roam') THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='main_role_invalid';
    END IF;
    v_patch := v_patch || jsonb_build_object('mainRole',v_main_role);
  ELSIF p_mode='onboarding' THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_required_field';
  END IF;
  v_secondary_role := v_row.secondary_role;
  IF p_profile ? 'secondaryRole' THEN
    v_secondary_role := plp_app.clean_member_profile_text(p_profile->>'secondaryRole',32,false);
    IF v_secondary_role IS NOT NULL AND v_secondary_role NOT IN ('EXP','Mid','Jungle','Gold','Roam') THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='secondary_role_invalid';
    END IF;
    v_patch := v_patch || jsonb_build_object('secondaryRole',v_secondary_role);
  END IF;
  IF v_main_role IS NOT NULL AND v_main_role=v_secondary_role THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='secondary_role_same_as_main';
  END IF;
  v_current_rank := v_row.current_rank;
  IF p_profile ? 'currentRank' THEN
    v_current_rank := plp_app.clean_member_profile_text(p_profile->>'currentRank',32,true);
    IF v_current_rank NOT IN ('Warrior','Elite','Master','Grandmaster','Epic','Legend','Mythic','Mythical Honor','Mythical Glory','Mythical Immortal') THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='rank_invalid';
    END IF;
    v_patch := v_patch || jsonb_build_object('currentRank',v_current_rank);
  ELSIF p_mode='onboarding' THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_required_field';
  END IF;
  v_rank_stars := v_row.current_rank_stars;
  IF p_profile ? 'currentRankStars' OR (p_profile ? 'currentRank' AND v_current_rank IS DISTINCT FROM v_row.current_rank) THEN
    IF v_current_rank IN ('Mythic','Mythical Honor','Mythical Glory','Mythical Immortal') THEN
      IF p_profile ? 'currentRankStars' THEN
        IF jsonb_typeof(p_profile->'currentRankStars') IS DISTINCT FROM 'number'
          OR p_profile->>'currentRankStars' !~ '^[0-9]{1,4}$' THEN
          RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='rank_stars_invalid';
        END IF;
        v_rank_stars := (p_profile->>'currentRankStars')::double precision;
      ELSE v_rank_stars := 0; END IF;
    ELSE v_rank_stars := NULL; END IF;
    v_patch := v_patch || jsonb_build_object('currentRankStars',v_rank_stars);
  END IF;

  v_usual_play_time := v_row.usual_play_time;
  IF p_profile ? 'usualPlayTime' THEN
    v_usual_play_time := plp_app.clean_member_profile_text(p_profile->>'usualPlayTime',80,false);
    v_patch := v_patch || jsonb_build_object('usualPlayTime',v_usual_play_time);
  END IF;
  v_province := v_row.province;
  v_province_normalized := v_row.province_normalized;
  IF p_profile ? 'province' THEN
    v_province := plp_app.clean_member_profile_text(p_profile->>'province',80,p_mode='onboarding');
    v_province_normalized := CASE WHEN v_province IS NULL THEN NULL ELSE pg_catalog.lower(pg_catalog.regexp_replace(v_province,'[[:space:]]+',' ','g')) END;
    v_patch := v_patch || jsonb_build_object('province',v_province,'provinceNormalized',v_province_normalized);
  ELSIF p_mode='onboarding' THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_required_field'; END IF;
  v_city := v_row.city_or_regency;
  v_city_normalized := v_row.city_or_regency_normalized;
  IF p_profile ? 'cityOrRegency' THEN
    v_city := plp_app.clean_member_profile_text(p_profile->>'cityOrRegency',80,p_mode='onboarding');
    v_city_normalized := CASE WHEN v_city IS NULL THEN NULL ELSE pg_catalog.lower(pg_catalog.regexp_replace(v_city,'[[:space:]]+',' ','g')) END;
    v_patch := v_patch || jsonb_build_object('cityOrRegency',v_city,'cityOrRegencyNormalized',v_city_normalized);
  ELSIF p_mode='onboarding' THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_required_field'; END IF;
  v_district := v_row.district;
  v_district_normalized := v_row.district_normalized;
  IF p_profile ? 'district' THEN
    v_district := plp_app.clean_member_profile_text(p_profile->>'district',80,false);
    v_district_normalized := CASE WHEN v_district IS NULL THEN NULL ELSE pg_catalog.lower(pg_catalog.regexp_replace(v_district,'[[:space:]]+',' ','g')) END;
    v_patch := v_patch || jsonb_build_object('district',v_district,'districtNormalized',v_district_normalized);
  END IF;
  v_group_status := v_row.already_joined_community_group;
  IF p_profile ? 'alreadyJoinedCommunityGroup' THEN
    v_group_status := plp_app.clean_member_profile_text(p_profile->>'alreadyJoinedCommunityGroup',3,p_mode='onboarding');
    IF v_group_status IS NOT NULL AND v_group_status NOT IN ('yes','no') THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='community_group_invalid';
    END IF;
    v_patch := v_patch || jsonb_build_object('alreadyJoinedCommunityGroup',v_group_status);
  ELSIF p_mode='onboarding' THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_required_field'; END IF;
  v_referral_name := v_row.referral_name;
  IF p_profile ? 'referralName' THEN
    v_referral_name := plp_app.clean_member_profile_text(p_profile->>'referralName',80,false);
    v_patch := v_patch || jsonb_build_object('referralName',v_referral_name);
  END IF;
  v_reason := v_row.reason_to_join;
  IF p_profile ? 'reasonToJoin' THEN
    v_reason := plp_app.clean_member_profile_text(p_profile->>'reasonToJoin',500,p_mode='onboarding',true);
    v_patch := v_patch || jsonb_build_object('reasonToJoin',v_reason);
  ELSIF p_mode='onboarding' THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_required_field'; END IF;
  v_culture_consent := v_row.culture_consent;
  IF p_profile ? 'cultureConsent' THEN
    IF jsonb_typeof(p_profile->'cultureConsent') IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='culture_consent_invalid';
    END IF;
    v_culture_consent := (p_profile->>'cultureConsent')::boolean;
    IF NOT v_culture_consent THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='culture_consent_required'; END IF;
    v_patch := v_patch || jsonb_build_object('cultureConsent',true);
  ELSIF p_mode='onboarding' THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='culture_consent_required'; END IF;
  v_registration_mode := v_row.registration_mode;
  IF p_profile ? 'registrationMode' THEN
    v_registration_mode := plp_app.clean_member_profile_text(p_profile->>'registrationMode',16,p_mode='onboarding');
    IF v_registration_mode IS NOT NULL AND v_registration_mode NOT IN ('solo','team') THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='registration_mode_invalid';
    END IF;
    v_patch := v_patch || jsonb_build_object('registrationMode',v_registration_mode);
  ELSIF p_mode='onboarding' THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_required_field'; END IF;
  v_avatar := v_row.avatar;
  IF p_profile ? 'avatar' THEN
    v_avatar := coalesce(plp_app.clean_member_profile_text(p_profile->>'avatar',2048,false),v_row.avatar);
    v_patch := v_patch || jsonb_build_object('avatar',v_avatar);
  END IF;
  v_allow_notifications := v_row.allow_notifications;
  IF p_profile ? 'allowNotifications' THEN
    IF jsonb_typeof(p_profile->'allowNotifications') IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='allow_notifications_invalid';
    END IF;
    v_allow_notifications := (p_profile->>'allowNotifications')::boolean;
    v_patch := v_patch || jsonb_build_object('allowNotifications',v_allow_notifications);
  END IF;
  v_calendar_connected := v_row.calendar_connected;
  IF p_profile ? 'calendarConnected' THEN
    IF jsonb_typeof(p_profile->'calendarConnected') IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='calendar_connected_invalid';
    END IF;
    v_calendar_connected := (p_profile->>'calendarConnected')::boolean;
  END IF;
  v_participation_status := v_row.participation_status;
  IF p_profile ? 'participationStatus' THEN
    v_participation_status := plp_app.clean_member_profile_text(p_profile->>'participationStatus',16,true);
    IF v_participation_status NOT IN ('active','paused') THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='participation_status_invalid';
    END IF;
  END IF;
  v_has_children := v_row.has_children;
  IF p_profile ? 'hasChildren' THEN
    IF jsonb_typeof(p_profile->'hasChildren') IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='has_children_invalid';
    END IF;
    v_has_children := (p_profile->>'hasChildren')::boolean;
    v_patch := v_patch || jsonb_build_object('hasChildren',v_has_children);
  END IF;
  v_discovery_source := v_row.discovery_source;
  IF p_profile ? 'discoverySource' THEN
    v_discovery_source := coalesce(plp_app.clean_member_profile_text(p_profile->>'discoverySource',80,false),v_row.discovery_source);
    IF v_discovery_source IS NOT NULL AND v_discovery_source NOT IN ('instagram','threads','tiktok','youtube','friend','whatsapp','event_tournament','other') THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='discovery_source_invalid';
    END IF;
    v_patch := v_patch || jsonb_build_object('discoverySource',v_discovery_source);
  END IF;

  v_candidate := plp_app.profile_update_snapshot_v1(v_row) || v_patch;
  v_snapshot := plp_app.profile_update_snapshot_v1(v_row);
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'profile-nickname:' || coalesce(v_candidate->>'ingameNickname',v_row.ingame_nickname),0
  ));
  IF EXISTS (
    SELECT 1 FROM plp_domain.profiles profile
    WHERE profile.ingame_nickname=coalesce(v_candidate->>'ingameNickname',v_row.ingame_nickname)
      AND profile.convex_id<>v_profile_id
  ) THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='nickname_taken'; END IF;

  IF v_status='verified_member' THEN
    FOREACH v_field IN ARRAY ARRAY[
      'displayName','discordUsername','whatsappName','ingameNickname','ingameNicknameDisplay',
      'mobileLegendId','mlbbId','mlbbServer','mlbbServerId','mainRole','secondaryRole',
      'currentRank','currentRankStars','usualPlayTime','province','provinceNormalized',
      'cityOrRegency','cityOrRegencyNormalized','district','districtNormalized',
      'alreadyJoinedCommunityGroup','referralName','reasonToJoin','cultureConsent',
      'maritalStatus','eligibilityAttestedAt','hasChildren','discoverySource',
      'registrationMode','allowNotifications','avatar'
    ] LOOP
      IF v_candidate->v_field IS DISTINCT FROM v_snapshot->v_field THEN
        v_changed_fields := pg_catalog.array_append(v_changed_fields,v_field);
        v_changes := v_changes || jsonb_build_object(v_field,v_candidate->v_field);
      END IF;
    END LOOP;
    IF pg_catalog.cardinality(v_changed_fields)=0 THEN
      RETURN jsonb_build_object('ok',true,'id',v_profile_id,'profileId',v_profile_id,
        'memberStatus','verified_member','profileUpdateStatus',NULL);
    END IF;
    SELECT convex_id INTO v_request_id
    FROM plp_domain.profile_update_requests
    WHERE profile_id=v_profile_id AND status='pending'
    FOR UPDATE;
    IF v_request_id IS NULL THEN
      v_request_id := 'profileUpdateRequests:' || pg_catalog.gen_random_uuid()::text;
      v_is_new_request := true;
      INSERT INTO plp_domain.profile_update_requests(
        convex_id,profile_id,requested_by_profile_id,current_snapshot,proposed_changes,
        changed_fields,status,submitted_at_ms,created_at_ms,updated_at_ms,source_payload
      ) VALUES (
        v_request_id,v_profile_id,v_profile_id,v_snapshot,v_changes,v_changed_fields,'pending',
        v_now,v_now,v_now,jsonb_build_object('_id',v_request_id,'profileId',v_profile_id,
          'requestedByProfileId',v_profile_id,'currentSnapshot',v_snapshot,
          'proposedChanges',v_changes,'changedFields',to_jsonb(v_changed_fields),
          'status','pending','submittedAt',v_now,'createdAt',v_now,'updatedAt',v_now)
      );
    ELSE
      UPDATE plp_domain.profile_update_requests SET
        current_snapshot=v_snapshot,proposed_changes=v_changes,changed_fields=v_changed_fields,
        submitted_at_ms=v_now,updated_at_ms=v_now,
        source_payload=source_payload || jsonb_build_object(
          'currentSnapshot',v_snapshot,'proposedChanges',v_changes,
          'changedFields',to_jsonb(v_changed_fields),'submittedAt',v_now,'updatedAt',v_now
        )
      WHERE convex_id=v_request_id;
    END IF;
    IF v_is_new_request THEN
      v_safe_name := coalesce(nullif(v_row.display_name,''),'Member');
      v_dedupe := 'profile-update:' || v_profile_id || ':' || v_request_id;
      INSERT INTO plp_app.member_review_notifications(
        id,recipient_admin_id,recipient_clerk_user_id,type,title,body,priority,action_type,
        action,source_type,source_reference,dedupe_key,created_at_ms,expires_at_ms
      )
      SELECT 'plp_member_review_notifications:' || pg_catalog.gen_random_uuid()::text,
        access.admin_id,'admin:' || access.admin_id,'verification',
        'Update profil menunggu review',
        v_safe_name || ' mengirim perubahan profil yang membutuhkan verifikasi admin.',
        'high','none',jsonb_build_object('kind','internal_route','label','Review Profile Update',
          'target','/admin/member-verification?section=updates'),
        'profile_update',v_request_id,v_dedupe,v_now,v_now+172800000
      FROM plp_app.clerk_admin_access access
      WHERE access.status='active'
        AND (access.role='superadmin' OR 'member_review'=ANY(access.permissions))
      ON CONFLICT (recipient_admin_id,dedupe_key) DO NOTHING;
      INSERT INTO plp_ops.hermes_worker_queue(
        agent_id,event_type,feature_key,dedupe_key,target,payload,status,available_at,
        attempt_count,max_attempts,created_at,updated_at
      ) VALUES ('plp-hermes','profile_update_pending','admin_bridge',v_dedupe,'admin_group',
        jsonb_build_object('displayName',v_safe_name,
          'deepLink','/admin/member-verification?section=updates'),
        'suppressed',pg_catalog.clock_timestamp(),0,6,pg_catalog.clock_timestamp(),pg_catalog.clock_timestamp())
      ON CONFLICT (agent_id,dedupe_key) DO NOTHING;
    END IF;
    RETURN jsonb_build_object('ok',true,'id',v_profile_id,'profileId',v_profile_id,
      'memberStatus','verified_member','profileUpdateStatus','pending',
      'profileUpdateRequestId',v_request_id);
  END IF;

  v_complete := nullif(pg_catalog.btrim(v_candidate->>'displayName'),'') IS NOT NULL
    AND nullif(pg_catalog.btrim(v_candidate->>'whatsappName'),'') IS NOT NULL
    AND (nullif(pg_catalog.btrim(v_candidate->>'ingameNicknameDisplay'),'') IS NOT NULL
      OR nullif(pg_catalog.btrim(v_candidate->>'ingameNickname'),'') IS NOT NULL)
    AND (nullif(pg_catalog.btrim(v_candidate->>'mobileLegendId'),'') IS NOT NULL
      OR nullif(pg_catalog.btrim(v_candidate->>'mlbbId'),'') IS NOT NULL)
    AND nullif(pg_catalog.btrim(v_candidate->>'mainRole'),'') IS NOT NULL
    AND nullif(pg_catalog.btrim(v_candidate->>'currentRank'),'') IS NOT NULL
    AND nullif(pg_catalog.btrim(v_candidate->>'province'),'') IS NOT NULL
    AND nullif(pg_catalog.btrim(v_candidate->>'cityOrRegency'),'') IS NOT NULL
    AND nullif(pg_catalog.btrim(v_candidate->>'reasonToJoin'),'') IS NOT NULL
    AND v_candidate->>'cultureConsent'='true';
  v_waiting_reason := 'profile_updated';
  v_submitted_at := v_row.submitted_at_ms;
  v_status := v_row.member_status;
  IF p_mode='onboarding' THEN
    v_status := 'pending_review';
    v_submitted_at := v_now;
    v_waiting_reason := 'profile_updated';
  ELSIF v_complete THEN
    v_status := 'pending_review';
    v_submitted_at := v_now;
    v_waiting_reason := 'profile_updated';
  ELSIF v_status='pending_review' THEN
    v_status := 'needs_update';
  END IF;

  UPDATE plp_domain.profiles SET
    display_name=v_display_name,plp_username=v_plp_username,discord_username=v_discord_username,
    whatsapp_name=v_whatsapp_name,ingame_nickname=v_candidate->>'ingameNickname',
    ingame_nickname_display=v_candidate->>'ingameNicknameDisplay',
    mobile_legend_id=v_candidate->>'mobileLegendId',mlbb_id=v_candidate->>'mlbbId',
    mlbb_server=v_candidate->>'mlbbServer',mlbb_server_id=v_candidate->>'mlbbServerId',
    main_role=v_candidate->>'mainRole',secondary_role=v_candidate->>'secondaryRole',
    current_rank=v_candidate->>'currentRank',current_rank_stars=nullif(v_candidate->>'currentRankStars','')::double precision,
    usual_play_time=v_candidate->>'usualPlayTime',province=v_candidate->>'province',
    province_normalized=v_candidate->>'provinceNormalized',city_or_regency=v_candidate->>'cityOrRegency',
    city_or_regency_normalized=v_candidate->>'cityOrRegencyNormalized',district=v_candidate->>'district',
    district_normalized=v_candidate->>'districtNormalized',
    already_joined_community_group=v_candidate->>'alreadyJoinedCommunityGroup',
    referral_name=v_candidate->>'referralName',reason_to_join=v_candidate->>'reasonToJoin',
    culture_consent=(v_candidate->>'cultureConsent')::boolean,
    community_rules_accepted_at_ms=CASE WHEN p_mode='onboarding' THEN v_now ELSE community_rules_accepted_at_ms END,
    notification_consent_at_ms=CASE WHEN p_mode='onboarding' THEN v_now ELSE notification_consent_at_ms END,
    marital_status=v_marital_status,eligibility_attested_at_ms=v_eligibility_attested_at,
    has_children=v_has_children,discovery_source=v_discovery_source,
    member_status=v_status,submitted_at_ms=v_submitted_at,
    whatsapp_reconciliation_state=CASE WHEN v_status='pending_review' THEN 'WAITING_WHATSAPP_RECONCILIATION' ELSE whatsapp_reconciliation_state END,
    whatsapp_reconciliation_requested_at_ms=CASE WHEN v_status='pending_review' THEN v_now ELSE whatsapp_reconciliation_requested_at_ms END,
    whatsapp_reconciliation_last_checked_at_ms=CASE WHEN v_status='pending_review' THEN NULL ELSE whatsapp_reconciliation_last_checked_at_ms END,
    whatsapp_reconciliation_reason=CASE WHEN v_status='pending_review' THEN v_waiting_reason ELSE whatsapp_reconciliation_reason END,
    whatsapp_membership_proof_at_ms=CASE WHEN v_status='pending_review' THEN NULL ELSE whatsapp_membership_proof_at_ms END,
    whatsapp_membership_proof_source=CASE WHEN v_status='pending_review' THEN NULL ELSE whatsapp_membership_proof_source END,
    needs_review_reason=CASE WHEN v_status='pending_review' THEN NULL ELSE needs_review_reason END,
    rejected_reason=CASE WHEN v_status='pending_review' THEN NULL ELSE rejected_reason END,
    banned_reason=CASE WHEN v_status='pending_review' THEN NULL ELSE banned_reason END,
    participation_status=v_participation_status,allow_notifications=v_allow_notifications,
    calendar_connected=v_calendar_connected,registration_mode=v_registration_mode,avatar=v_avatar,
    updated_at_ms=v_now
  WHERE convex_id=v_profile_id;

  UPDATE public.plp_member_self_v1 SET
    display_name=v_display_name,plp_username=v_plp_username,discord_username=v_discord_username,
    whatsapp_name=v_whatsapp_name,ingame_nickname=v_candidate->>'ingameNickname',
    ingame_nickname_display=v_candidate->>'ingameNicknameDisplay',
    mobile_legend_id=v_candidate->>'mobileLegendId',mlbb_id=v_candidate->>'mlbbId',
    mlbb_server=v_candidate->>'mlbbServer',mlbb_server_id=v_candidate->>'mlbbServerId',
    main_role=v_candidate->>'mainRole',secondary_role=v_candidate->>'secondaryRole',
    current_rank=v_candidate->>'currentRank',current_rank_stars=nullif(v_candidate->>'currentRankStars','')::double precision,
    usual_play_time=v_candidate->>'usualPlayTime',registration_mode=v_registration_mode,
    participation_status=v_participation_status,member_status=v_status,
    moderation_status=v_row.moderation_status,membership_deactivated_at_ms=v_row.membership_deactivated_at_ms,
    membership_deleted_at_ms=v_row.membership_deleted_at_ms,needs_review_reason=NULL,
    rejected_reason=CASE WHEN v_status='pending_review' THEN NULL ELSE v_row.rejected_reason END,
    banned_reason=CASE WHEN v_status='pending_review' THEN NULL ELSE v_row.banned_reason END,
    submitted_at_ms=v_submitted_at,province=v_candidate->>'province',city_or_regency=v_candidate->>'cityOrRegency',
    district=v_candidate->>'district',already_joined_community_group=v_candidate->>'alreadyJoinedCommunityGroup',
    referral_name=v_candidate->>'referralName',reason_to_join=v_candidate->>'reasonToJoin',
    culture_consent=(v_candidate->>'cultureConsent')::boolean,allow_notifications=v_allow_notifications,
    calendar_connected=v_calendar_connected,notification_consent_at_ms=
      CASE WHEN p_mode='onboarding' THEN v_now ELSE v_row.notification_consent_at_ms END,
    updated_at_ms=v_now,record_origin='supabase_write'
  WHERE convex_id=v_profile_id AND clerk_user_id=v_user_id;
  GET DIAGNOSTICS v_rows=ROW_COUNT;
  IF v_rows<>1 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_self_projection_missing'; END IF;

  IF v_status='pending_review' AND v_row.member_status IS DISTINCT FROM 'pending_review' THEN
    v_audit_id := 'profileVerificationAuditLogs:' || pg_catalog.gen_random_uuid()::text;
    INSERT INTO plp_domain.profile_verification_audit_logs(
      convex_id,profile_id,action,actor_label,before_status,after_status,created_at_ms
    ) VALUES (v_audit_id,v_profile_id,'member_status_changed','Member',v_row.member_status,'pending_review',v_now);
    v_dedupe := 'member-pending-review:' || v_profile_id || ':' || v_audit_id;
    v_safe_name := coalesce(nullif(v_display_name,''),'Member');
    INSERT INTO plp_app.member_review_notifications(
      id,recipient_admin_id,recipient_clerk_user_id,type,title,body,priority,action_type,
      action,source_type,source_reference,dedupe_key,created_at_ms,expires_at_ms
    )
    SELECT 'plp_member_review_notifications:' || pg_catalog.gen_random_uuid()::text,
      access.admin_id,'admin:' || access.admin_id,'verification',
      'Member baru menunggu verifikasi',
      v_safe_name || ' masuk ke Pending Review dan menunggu pemeriksaan admin.',
      'high','none',jsonb_build_object('kind','internal_route','label','Review Member',
        'target','/admin/member-verification?section=pending'),
      'member_verification',v_profile_id,v_dedupe,v_now,v_now+172800000
    FROM plp_app.clerk_admin_access access
    WHERE access.status='active'
      AND (access.role='superadmin' OR 'member_review'=ANY(access.permissions))
    ON CONFLICT (recipient_admin_id,dedupe_key) DO NOTHING;
    INSERT INTO plp_ops.hermes_worker_queue(
      agent_id,event_type,feature_key,dedupe_key,target,payload,status,available_at,
      attempt_count,max_attempts,created_at,updated_at
    ) VALUES ('plp-hermes','member_pending_review','admin_bridge',v_dedupe,'admin_group',
      jsonb_build_object('displayName',v_safe_name,
        'deepLink','/admin/member-verification?section=pending'),
      'suppressed',pg_catalog.clock_timestamp(),0,6,pg_catalog.clock_timestamp(),pg_catalog.clock_timestamp())
    ON CONFLICT (agent_id,dedupe_key) DO NOTHING;
  END IF;
  RETURN jsonb_build_object('ok',true,'id',v_profile_id,'profileId',v_profile_id,'memberStatus',v_status);
END
$function$;

CREATE OR REPLACE FUNCTION public.plp_update_member_profile_v1(p_profile jsonb,p_mode text)
RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $function$
  SELECT plp_app.member_profile_update_internal_v1(p_profile,p_mode)
$function$;
GRANT USAGE ON SCHEMA plp_app TO authenticated;
REVOKE ALL ON FUNCTION plp_app.member_profile_update_internal_v1(jsonb,text)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION plp_app.member_profile_update_internal_v1(jsonb,text) TO authenticated;
REVOKE ALL ON FUNCTION public.plp_update_member_profile_v1(jsonb,text)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.plp_update_member_profile_v1(jsonb,text) TO authenticated;

DO $verify$
BEGIN
  IF (SELECT prosecdef FROM pg_proc WHERE oid='public.plp_update_member_profile_v1(jsonb,text)'::regprocedure)
     OR NOT (SELECT prosecdef FROM pg_proc WHERE oid='plp_app.member_profile_update_internal_v1(jsonb,text)'::regprocedure)
     OR NOT (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='plp_app.member_profile_update_internal_v1(jsonb,text)'::regprocedure)
     OR has_function_privilege('anon','public.plp_update_member_profile_v1(jsonb,text)','EXECUTE')
     OR has_function_privilege('service_role','public.plp_update_member_profile_v1(jsonb,text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.plp_update_member_profile_v1(jsonb,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Unsafe member profile update RPC boundary';
  END IF;
END $verify$;

NOTIFY pgrst,'reload schema';
COMMIT;
