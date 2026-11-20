BEGIN;

DO $preflight$
DECLARE profile_rows integer; distinct_subjects integer;
BEGIN
  SELECT count(*), count(DISTINCT clerk_user_id)
  INTO profile_rows, distinct_subjects
  FROM plp_domain.profiles;
  IF profile_rows <> distinct_subjects THEN
    RAISE EXCEPTION 'profile Clerk identity duplicates prevent unique ownership';
  END IF;
END $preflight$;

ALTER TABLE plp_domain.profiles
  ADD COLUMN IF NOT EXISTS discord_username text,
  ADD COLUMN IF NOT EXISTS whatsapp_name text,
  ADD COLUMN IF NOT EXISTS mlbb_server text,
  ADD COLUMN IF NOT EXISTS mlbb_id text,
  ADD COLUMN IF NOT EXISTS province_normalized text,
  ADD COLUMN IF NOT EXISTS city_or_regency_normalized text,
  ADD COLUMN IF NOT EXISTS district_normalized text,
  ADD COLUMN IF NOT EXISTS already_joined_community_group text,
  ADD COLUMN IF NOT EXISTS referral_name text,
  ADD COLUMN IF NOT EXISTS reason_to_join text,
  ADD COLUMN IF NOT EXISTS culture_consent boolean,
  ADD COLUMN IF NOT EXISTS community_rules_accepted_at_ms double precision,
  ADD COLUMN IF NOT EXISTS notification_consent_at_ms double precision,
  ADD COLUMN IF NOT EXISTS marital_status text,
  ADD COLUMN IF NOT EXISTS eligibility_attested_at_ms double precision,
  ADD COLUMN IF NOT EXISTS has_children boolean,
  ADD COLUMN IF NOT EXISTS discovery_source text,
  ADD COLUMN IF NOT EXISTS submitted_at_ms double precision,
  ADD COLUMN IF NOT EXISTS whatsapp_reconciliation_state text,
  ADD COLUMN IF NOT EXISTS whatsapp_reconciliation_requested_at_ms double precision,
  ADD COLUMN IF NOT EXISTS whatsapp_reconciliation_last_checked_at_ms double precision,
  ADD COLUMN IF NOT EXISTS whatsapp_reconciliation_reason text,
  ADD COLUMN IF NOT EXISTS whatsapp_membership_proof_at_ms double precision,
  ADD COLUMN IF NOT EXISTS whatsapp_membership_proof_source text,
  ADD COLUMN IF NOT EXISTS whatsapp_membership_proof_group_id text,
  ADD COLUMN IF NOT EXISTS needs_review_reason text,
  ADD COLUMN IF NOT EXISTS rejected_reason text,
  ADD COLUMN IF NOT EXISTS banned_reason text,
  ADD COLUMN IF NOT EXISTS approved_at_ms double precision,
  ADD COLUMN IF NOT EXISTS approved_by text,
  ADD COLUMN IF NOT EXISTS rejected_at_ms double precision,
  ADD COLUMN IF NOT EXISTS banned_at_ms double precision,
  ADD COLUMN IF NOT EXISTS moderation_status text,
  ADD COLUMN IF NOT EXISTS security_flag_count double precision,
  ADD COLUMN IF NOT EXISTS last_security_flag_at_ms double precision;

CREATE UNIQUE INDEX IF NOT EXISTS plp_profiles_clerk_user_unique_idx
  ON plp_domain.profiles(clerk_user_id);

ALTER TABLE public.plp_member_self_v1
  ALTER COLUMN source_run_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS record_origin text NOT NULL DEFAULT 'snapshot'
    CHECK (record_origin IN ('snapshot', 'supabase_write'));

CREATE TABLE IF NOT EXISTS plp_app.clerk_admin_access (
  clerk_user_id text NOT NULL,
  admin_id text NOT NULL REFERENCES plp_app.admins(id),
  role text NOT NULL,
  status text NOT NULL,
  permissions text[] NOT NULL DEFAULT '{}',
  source_run_id uuid,
  refreshed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(clerk_user_id, admin_id)
);
CREATE INDEX IF NOT EXISTS clerk_admin_access_subject_idx
  ON plp_app.clerk_admin_access(clerk_user_id, status);
ALTER TABLE plp_app.clerk_admin_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_app.clerk_admin_access FORCE ROW LEVEL SECURITY;
REVOKE ALL ON plp_app.clerk_admin_access FROM PUBLIC, anon, authenticated, service_role;

INSERT INTO plp_app.clerk_admin_access(
  clerk_user_id, admin_id, role, status, permissions, source_run_id, refreshed_at
)
SELECT
  source.payload->>'clerkUserId', source.payload->>'adminId',
  source.payload->>'role', source.payload->>'status',
  CASE WHEN jsonb_typeof(source.payload->'permissions') = 'array'
    THEN ARRAY(SELECT jsonb_array_elements_text(source.payload->'permissions'))
    ELSE '{}'::text[]
  END,
  source.source_run_id, now()
FROM plp_runtime.compat_documents source
JOIN plp_app.admins admin_account ON admin_account.id = source.payload->>'adminId'
WHERE source.collection_name = 'adminAccess'
  AND nullif(source.payload->>'clerkUserId', '') IS NOT NULL
  AND nullif(source.payload->>'role', '') IS NOT NULL
  AND nullif(source.payload->>'status', '') IS NOT NULL
ON CONFLICT (clerk_user_id, admin_id) DO UPDATE
SET role=excluded.role, status=excluded.status, permissions=excluded.permissions,
    source_run_id=excluded.source_run_id, refreshed_at=excluded.refreshed_at;

CREATE TABLE IF NOT EXISTS plp_domain.profile_verification_audit_logs (
  convex_id text PRIMARY KEY,
  profile_id text NOT NULL REFERENCES plp_domain.profiles(convex_id) ON DELETE CASCADE,
  action text NOT NULL,
  actor_label text,
  actor_admin_id text,
  before_status text,
  after_status text,
  reason text,
  idempotency_key text,
  created_at_ms double precision NOT NULL
);
CREATE INDEX IF NOT EXISTS profile_verification_audit_profile_created_idx
  ON plp_domain.profile_verification_audit_logs(profile_id, created_at_ms);
ALTER TABLE plp_domain.profile_verification_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.profile_verification_audit_logs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON plp_domain.profile_verification_audit_logs FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS plp_app.member_review_notifications (
  id text PRIMARY KEY,
  recipient_admin_id text NOT NULL REFERENCES plp_app.admins(id),
  recipient_clerk_user_id text NOT NULL,
  type text NOT NULL CHECK (type = 'verification'),
  title text NOT NULL,
  body text NOT NULL,
  priority text NOT NULL CHECK (priority IN ('normal', 'high')),
  action_type text NOT NULL DEFAULT 'none',
  action jsonb,
  source_type text NOT NULL,
  source_reference text NOT NULL,
  dedupe_key text NOT NULL,
  created_at_ms double precision NOT NULL,
  expires_at_ms double precision NOT NULL,
  read_at_ms double precision,
  resolved_at_ms double precision,
  UNIQUE(recipient_admin_id, dedupe_key)
);
CREATE INDEX IF NOT EXISTS member_review_notifications_recipient_created_idx
  ON plp_app.member_review_notifications(recipient_admin_id, created_at_ms DESC);
ALTER TABLE plp_app.member_review_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_app.member_review_notifications FORCE ROW LEVEL SECURITY;
REVOKE ALL ON plp_app.member_review_notifications FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION plp_app.clean_member_profile_text(
  p_value text,
  p_max_length integer,
  p_required boolean,
  p_allow_newline boolean DEFAULT false
) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $function$
DECLARE
  v_value text := pg_catalog.normalize(pg_catalog.btrim(coalesce(p_value, '')), NFKC);
  v_controls text;
BEGIN
  IF p_allow_newline THEN
    SELECT pg_catalog.string_agg(pg_catalog.chr(code), '' ORDER BY code)
    INTO v_controls
    FROM (
      SELECT code FROM pg_catalog.generate_series(1, 31) AS codes(code) WHERE code <> 10
      UNION ALL SELECT 127
    ) controls;
  ELSE
    SELECT pg_catalog.string_agg(pg_catalog.chr(code), '' ORDER BY code)
    INTO v_controls
    FROM (
      SELECT code FROM pg_catalog.generate_series(1, 31) AS codes(code)
      UNION ALL SELECT 127
    ) controls;
  END IF;
  v_value := pg_catalog.translate(v_value, coalesce(v_controls, ''), '');
  IF p_allow_newline THEN
    v_value := pg_catalog.regexp_replace(v_value, ' {2,}', ' ', 'g');
    v_value := pg_catalog.regexp_replace(v_value, E'\n{3,}', E'\n\n', 'g');
  ELSE
    v_value := pg_catalog.regexp_replace(v_value, '[[:space:]]+', ' ', 'g');
  END IF;
  v_value := pg_catalog.btrim(v_value);
  IF v_value = '' THEN
    IF p_required THEN RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='profile_required_field'; END IF;
    RETURN NULL;
  END IF;
  IF pg_catalog.length(v_value) > p_max_length THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='profile_text_too_long';
  END IF;
  IF v_value ~* $pattern$<[[:space:]]*/?[[:space:]]*(script|iframe|svg|img|object|embed|link|meta)([[:space:]>]|$)|\m(javascript|vbscript)[[:space:]]*:|\mdata[[:space:]]*:[[:space:]]*text/html|\mon(error|load|click|mouseover)[[:space:]]*=|\m(src|href)[[:space:]]*=[[:space:]]*//|<[[:space:]]*/[[:space:]]*[a-z][^>]*>|<[[:space:]]*[a-z][a-z0-9-]*([[:space:]]+[^>]*)?>|%3c[[:space:]]*/?[[:space:]]*script|&lt;[[:space:]]*/?[[:space:]]*script|\\u0*03c[[:space:]]*/?[[:space:]]*script$pattern$ THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='profile_text_invalid';
  END IF;
  RETURN v_value;
END
$function$;
REVOKE ALL ON FUNCTION plp_app.clean_member_profile_text(text, integer, boolean, boolean)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.plp_create_member_profile_v1(p_profile jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  v_clerk_user_id text := nullif(auth.jwt()->>'sub', '');
  v_profile_id text := 'plp_profiles:' || pg_catalog.gen_random_uuid()::text;
  v_audit_id text := 'plp_profile_verification_audits:' || pg_catalog.gen_random_uuid()::text;
  v_now_ms double precision := pg_catalog.date_part('epoch', pg_catalog.clock_timestamp()) * 1000;
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_display_name text;
  v_plp_username text;
  v_discord_username text;
  v_whatsapp_input text;
  v_whatsapp_name text;
  v_nickname_display text;
  v_ingame_nickname text;
  v_mlbb_id text;
  v_mlbb_server_id text;
  v_main_role text;
  v_secondary_role text;
  v_current_rank text;
  v_current_rank_stars double precision;
  v_usual_play_time text;
  v_province text;
  v_province_normalized text;
  v_city text;
  v_city_normalized text;
  v_district text;
  v_district_normalized text;
  v_group_status text;
  v_referral_name text;
  v_reason_to_join text;
  v_registration_mode text;
  v_marital_status text;
  v_discovery_source text;
  v_avatar text;
  v_culture_consent boolean;
  v_allow_notifications boolean;
  v_has_children boolean;
  v_outbox_dedupe text;
  v_admin record;
BEGIN
  IF v_clerk_user_id IS NULL OR (auth.jwt()->>'role') IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='authenticated Clerk session required';
  END IF;
  IF p_profile IS NULL OR jsonb_typeof(p_profile) IS DISTINCT FROM 'object'
     OR pg_catalog.octet_length(p_profile::text) > 65536 THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='profile_payload_invalid';
  END IF;
  IF EXISTS (
    SELECT 1 FROM plp_app.clerk_admin_access access
    WHERE access.clerk_user_id=v_clerk_user_id
      AND access.status='active'
      AND access.role IN ('admin','superadmin')
  ) THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='admin_profile_not_allowed';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('profile-owner:' || v_clerk_user_id, 0));
  IF EXISTS (SELECT 1 FROM plp_domain.profiles p WHERE p.clerk_user_id=v_clerk_user_id) THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='profile_exists';
  END IF;

  IF p_profile->>'notificationConsent' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='notification_consent_required';
  END IF;
  v_marital_status := plp_app.clean_member_profile_text(p_profile->>'maritalStatus', 40, true);
  IF v_marital_status NOT IN ('married','divorced','widowed','never_married') THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='marital_status_invalid';
  END IF;
  IF v_marital_status='never_married' THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='marital_status_ineligible';
  END IF;
  IF p_profile->>'eligibilityAttested' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='eligibility_attestation_required';
  END IF;
  IF p_profile->>'cultureConsent' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='culture_consent_required';
  END IF;

  v_display_name := plp_app.clean_member_profile_text(p_profile->>'displayName', 80, true);
  v_plp_username := plp_app.clean_member_profile_text(p_profile->>'plpUsername', 24, false);
  IF v_plp_username IS NOT NULL AND v_plp_username !~ '^[a-zA-Z0-9._-]{2,24}$' THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='plp_username_invalid';
  END IF;
  v_discord_username := plp_app.clean_member_profile_text(p_profile->>'discordUsername', 80, false);
  v_whatsapp_input := pg_catalog.normalize(pg_catalog.btrim(coalesce(p_profile->>'whatsappName','')), NFKC);
  v_whatsapp_name := pg_catalog.regexp_replace(v_whatsapp_input, '[[:space:]()+-]', '', 'g');
  IF v_whatsapp_name !~ '^[0-9]+$' OR pg_catalog.length(v_whatsapp_name) NOT BETWEEN 10 AND 15
     OR v_whatsapp_name !~ '^(08|62)' THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='whatsapp_invalid';
  END IF;

  v_nickname_display := plp_app.clean_member_profile_text(p_profile->>'ingameNickname', 32, true);
  v_ingame_nickname := pg_catalog.lower(v_nickname_display);
  IF p_profile ? 'mlbbId' THEN
    v_mlbb_id := plp_app.clean_member_profile_text(p_profile->>'mlbbId', 32, true);
  ELSE
    v_mlbb_id := plp_app.clean_member_profile_text(p_profile->>'mobileLegendId', 32, true);
  END IF;
  IF v_mlbb_id !~ '^[0-9]{4,16}$' THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='mlbb_id_invalid';
  END IF;
  IF p_profile ? 'mlbbServerId' THEN
    v_mlbb_server_id := plp_app.clean_member_profile_text(p_profile->>'mlbbServerId', 8, false);
  ELSE
    v_mlbb_server_id := plp_app.clean_member_profile_text(p_profile->>'mlbbServer', 8, false);
  END IF;
  IF v_mlbb_server_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='mlbb_server_required';
  END IF;
  IF v_mlbb_server_id !~ '^[0-9]{1,6}$' THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='mlbb_server_invalid';
  END IF;

  v_main_role := plp_app.clean_member_profile_text(p_profile->>'mainRole', 32, true);
  IF v_main_role NOT IN ('EXP','Mid','Jungle','Gold','Roam') THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='main_role_invalid';
  END IF;
  v_secondary_role := plp_app.clean_member_profile_text(p_profile->>'secondaryRole', 32, false);
  IF v_secondary_role IS NOT NULL AND v_secondary_role NOT IN ('EXP','Mid','Jungle','Gold','Roam') THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='secondary_role_invalid';
  END IF;
  IF v_secondary_role=v_main_role THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='secondary_role_same_as_main';
  END IF;
  v_current_rank := plp_app.clean_member_profile_text(p_profile->>'currentRank', 32, true);
  IF v_current_rank NOT IN ('Warrior','Elite','Master','Grandmaster','Epic','Legend','Mythic','Mythical Honor','Mythical Glory','Mythical Immortal') THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='rank_invalid';
  END IF;
  v_current_rank_stars := NULL;
  IF v_current_rank IN ('Mythic','Mythical Honor','Mythical Glory','Mythical Immortal') THEN
    IF p_profile ? 'currentRankStars' AND p_profile->>'currentRankStars' IS NOT NULL THEN
      IF p_profile->>'currentRankStars' !~ '^[0-9]{1,4}$' THEN
        RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='rank_stars_invalid';
      END IF;
      v_current_rank_stars := (p_profile->>'currentRankStars')::double precision;
    ELSE
      v_current_rank_stars := 0;
    END IF;
  END IF;
  v_usual_play_time := plp_app.clean_member_profile_text(p_profile->>'usualPlayTime', 80, false);

  v_province := plp_app.clean_member_profile_text(p_profile->>'province', 80, true);
  v_province_normalized := pg_catalog.lower(pg_catalog.regexp_replace(v_province, '[[:space:]]+', ' ', 'g'));
  v_city := plp_app.clean_member_profile_text(p_profile->>'cityOrRegency', 80, true);
  v_city_normalized := pg_catalog.lower(pg_catalog.regexp_replace(v_city, '[[:space:]]+', ' ', 'g'));
  v_district := plp_app.clean_member_profile_text(p_profile->>'district', 80, false);
  v_district_normalized := CASE WHEN v_district IS NULL THEN NULL
    ELSE pg_catalog.lower(pg_catalog.regexp_replace(v_district, '[[:space:]]+', ' ', 'g')) END;
  v_group_status := plp_app.clean_member_profile_text(p_profile->>'alreadyJoinedCommunityGroup', 3, true);
  IF v_group_status NOT IN ('yes','no') THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='community_group_invalid';
  END IF;
  v_referral_name := plp_app.clean_member_profile_text(p_profile->>'referralName', 80, false);
  v_reason_to_join := plp_app.clean_member_profile_text(p_profile->>'reasonToJoin', 500, true, true);
  v_culture_consent := true;
  v_registration_mode := plp_app.clean_member_profile_text(p_profile->>'registrationMode', 16, true);
  IF v_registration_mode NOT IN ('solo','team') THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='registration_mode_invalid';
  END IF;
  v_avatar := plp_app.clean_member_profile_text(p_profile->>'avatar', 2048, false);
  v_allow_notifications := true;
  IF p_profile ? 'allowNotifications' THEN
    IF jsonb_typeof(p_profile->'allowNotifications') IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='allow_notifications_invalid';
    END IF;
    v_allow_notifications := (p_profile->>'allowNotifications')::boolean;
  END IF;
  v_has_children := NULL;
  IF p_profile ? 'hasChildren' THEN
    IF jsonb_typeof(p_profile->'hasChildren') IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='has_children_invalid';
    END IF;
    v_has_children := (p_profile->>'hasChildren')::boolean;
  END IF;
  v_discovery_source := plp_app.clean_member_profile_text(p_profile->>'discoverySource', 80, false);
  IF v_discovery_source IS NOT NULL AND v_discovery_source NOT IN ('instagram','threads','tiktok','youtube','friend','whatsapp','event_tournament','other') THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='discovery_source_invalid';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('profile-nickname:' || v_ingame_nickname, 0));
  IF EXISTS (SELECT 1 FROM plp_domain.profiles p WHERE p.ingame_nickname=v_ingame_nickname) THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='nickname_taken';
  END IF;

  INSERT INTO plp_domain.profiles(
    convex_id,clerk_user_id,display_name,plp_username,discord_username,whatsapp_name,
    ingame_nickname,ingame_nickname_display,mobile_legend_id,mlbb_id,mlbb_server,mlbb_server_id,
    main_role,secondary_role,current_rank,current_rank_stars,usual_play_time,province,
    province_normalized,city_or_regency,city_or_regency_normalized,district,district_normalized,
    already_joined_community_group,referral_name,reason_to_join,culture_consent,
    community_rules_accepted_at_ms,notification_consent_at_ms,marital_status,
    eligibility_attested_at_ms,has_children,discovery_source,member_status,submitted_at_ms,
    whatsapp_reconciliation_state,whatsapp_reconciliation_requested_at_ms,
    whatsapp_reconciliation_reason,participation_status,allow_notifications,calendar_connected,
    registration_mode,avatar,created_at_ms,updated_at_ms
  ) VALUES (
    v_profile_id,v_clerk_user_id,v_display_name,v_plp_username,v_discord_username,v_whatsapp_name,
    v_ingame_nickname,v_nickname_display,v_mlbb_id,v_mlbb_id,v_mlbb_server_id,v_mlbb_server_id,
    v_main_role,v_secondary_role,v_current_rank,v_current_rank_stars,v_usual_play_time,v_province,
    v_province_normalized,v_city,v_city_normalized,v_district,v_district_normalized,
    v_group_status,v_referral_name,v_reason_to_join,v_culture_consent,v_now_ms,v_now_ms,
    v_marital_status,v_now_ms,v_has_children,v_discovery_source,'pending_review',v_now_ms,
    'WAITING_WHATSAPP_RECONCILIATION',v_now_ms,'profile_completed','active',v_allow_notifications,
    false,v_registration_mode,v_avatar,v_now_ms,v_now_ms
  );

  INSERT INTO public.plp_member_self_v1(
    convex_id,clerk_user_id,display_name,plp_username,discord_username,ingame_nickname,
    ingame_nickname_display,whatsapp_name,mobile_legend_id,mlbb_server,mlbb_id,mlbb_server_id,
    main_role,secondary_role,current_rank,current_rank_stars,usual_play_time,registration_mode,
    participation_status,member_status,moderation_status,membership_deactivated_at_ms,
    membership_deleted_at_ms,needs_review_reason,rejected_reason,banned_reason,submitted_at_ms,
    province,city_or_regency,district,already_joined_community_group,referral_name,reason_to_join,
    culture_consent,allow_notifications,calendar_connected,notification_consent_at_ms,
    created_at_ms,updated_at_ms,source_run_id,record_origin
  ) VALUES (
    v_profile_id,v_clerk_user_id,v_display_name,v_plp_username,v_discord_username,v_ingame_nickname,
    v_nickname_display,v_whatsapp_name,v_mlbb_id,v_mlbb_server_id,v_mlbb_id,v_mlbb_server_id,
    v_main_role,v_secondary_role,v_current_rank,v_current_rank_stars,v_usual_play_time,
    v_registration_mode,'active','pending_review',NULL,NULL,NULL,NULL,NULL,v_now_ms,
    v_province,v_city,v_district,v_group_status,v_referral_name,v_reason_to_join,v_culture_consent,
    v_allow_notifications,false,v_now_ms,v_now_ms,v_now_ms,NULL,'supabase_write'
  );

  INSERT INTO plp_domain.profile_verification_audit_logs(
    convex_id,profile_id,action,actor_label,after_status,created_at_ms
  ) VALUES (
    v_audit_id,v_profile_id,'member_status_changed','Member','pending_review',v_now_ms
  );

  v_outbox_dedupe := 'member-pending-review:' || v_profile_id || ':' || v_audit_id;
  INSERT INTO plp_app.member_review_notifications(
    id,recipient_admin_id,recipient_clerk_user_id,type,title,body,priority,action_type,action,
    source_type,source_reference,dedupe_key,created_at_ms,expires_at_ms
  )
  SELECT
    'plp_member_review_notifications:' || pg_catalog.gen_random_uuid()::text,
    access.admin_id,
    'admin:' || access.admin_id,
    'verification',
    'Member baru menunggu verifikasi',
    v_display_name || ' masuk ke Pending Review dan menunggu pemeriksaan admin.',
    'high','none',
    jsonb_build_object('kind','internal_route','label','Review Member','target','/admin/member-verification?section=pending'),
    'member_verification',v_profile_id,v_outbox_dedupe,v_now_ms,v_now_ms + 172800000
  FROM plp_app.clerk_admin_access access
  JOIN plp_app.admins admin_account ON admin_account.id=access.admin_id
  WHERE access.status='active'
    AND (access.role='superadmin' OR 'member_review'=ANY(access.permissions))
  ON CONFLICT (recipient_admin_id,dedupe_key) DO NOTHING;

  INSERT INTO plp_ops.hermes_worker_queue(
    agent_id,event_type,feature_key,dedupe_key,target,payload,status,
    available_at,attempt_count,max_attempts,created_at,updated_at
  ) VALUES (
    'plp-hermes','member_pending_review','admin_bridge',v_outbox_dedupe,'admin_group',
    jsonb_build_object('displayName',v_display_name,'deepLink','/admin/member-verification?section=pending'),
    'suppressed',v_now,0,6,v_now,v_now
  ) ON CONFLICT (agent_id,dedupe_key) DO NOTHING;

  RETURN jsonb_build_object('ok',true,'memberStatus','pending_review','profileId',v_profile_id);
END
$function$;

REVOKE ALL ON FUNCTION public.plp_create_member_profile_v1(jsonb) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.plp_create_member_profile_v1(jsonb) TO authenticated;

COMMIT;
