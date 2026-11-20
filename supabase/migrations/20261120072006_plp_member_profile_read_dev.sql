-- Complete the owner-only DEV profile read contract shared by member routes.
-- This remains a snapshot projection until profile writes and source deltas move.
BEGIN;

ALTER TABLE public.plp_member_self_v1
  ADD COLUMN IF NOT EXISTS discord_username text,
  ADD COLUMN IF NOT EXISTS mlbb_server text,
  ADD COLUMN IF NOT EXISTS mlbb_id text,
  ADD COLUMN IF NOT EXISTS mlbb_server_id text,
  ADD COLUMN IF NOT EXISTS secondary_role text,
  ADD COLUMN IF NOT EXISTS current_rank_stars double precision,
  ADD COLUMN IF NOT EXISTS usual_play_time text,
  ADD COLUMN IF NOT EXISTS district text,
  ADD COLUMN IF NOT EXISTS already_joined_community_group text,
  ADD COLUMN IF NOT EXISTS referral_name text,
  ADD COLUMN IF NOT EXISTS allow_notifications boolean,
  ADD COLUMN IF NOT EXISTS calendar_connected boolean,
  ADD COLUMN IF NOT EXISTS notification_consent_at_ms double precision;

DO $preflight$
DECLARE
  projected_rows integer;
BEGIN
  SELECT count(*) INTO projected_rows FROM public.plp_member_self_v1;
  IF projected_rows <> 873 THEN
    RAISE EXCEPTION 'PLP DEV member-self projection count changed';
  END IF;
END $preflight$;

UPDATE public.plp_member_self_v1 self
SET
  discord_username = source.payload->>'discordUsername',
  mlbb_server = source.payload->>'mlbbServer',
  mlbb_id = source.payload->>'mlbbId',
  mlbb_server_id = profile.mlbb_server_id,
  secondary_role = profile.secondary_role,
  current_rank_stars = profile.current_rank_stars,
  usual_play_time = source.payload->>'usualPlayTime',
  district = profile.district,
  already_joined_community_group = source.payload->>'alreadyJoinedCommunityGroup',
  referral_name = source.payload->>'referralName',
  allow_notifications = profile.allow_notifications,
  calendar_connected = profile.calendar_connected,
  notification_consent_at_ms = NULLIF(source.payload->>'notificationConsentAt', '')::double precision
FROM plp_domain.profiles profile
JOIN plp_runtime.compat_documents source
  ON source.collection_name = 'profiles'
  AND source.convex_id = profile.convex_id
WHERE self.convex_id = profile.convex_id
  AND source.source_run_id = self.source_run_id;

ALTER TABLE public.plp_member_self_v1
  ALTER COLUMN allow_notifications SET NOT NULL,
  ALTER COLUMN calendar_connected SET NOT NULL;

DO $verify$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.plp_member_self_v1 self
    JOIN plp_domain.profiles profile USING (convex_id)
    JOIN plp_runtime.compat_documents source
      ON source.collection_name = 'profiles'
      AND source.convex_id = profile.convex_id
      AND source.source_run_id = self.source_run_id
    WHERE self.discord_username IS DISTINCT FROM source.payload->>'discordUsername'
      OR self.mlbb_server IS DISTINCT FROM source.payload->>'mlbbServer'
      OR self.mlbb_id IS DISTINCT FROM source.payload->>'mlbbId'
      OR self.mlbb_server_id IS DISTINCT FROM profile.mlbb_server_id
      OR self.secondary_role IS DISTINCT FROM profile.secondary_role
      OR self.current_rank_stars IS DISTINCT FROM profile.current_rank_stars
      OR self.usual_play_time IS DISTINCT FROM source.payload->>'usualPlayTime'
      OR self.district IS DISTINCT FROM profile.district
      OR self.already_joined_community_group IS DISTINCT FROM source.payload->>'alreadyJoinedCommunityGroup'
      OR self.referral_name IS DISTINCT FROM source.payload->>'referralName'
      OR self.allow_notifications IS DISTINCT FROM profile.allow_notifications
      OR self.calendar_connected IS DISTINCT FROM profile.calendar_connected
      OR self.notification_consent_at_ms IS DISTINCT FROM NULLIF(source.payload->>'notificationConsentAt', '')::double precision
  ) THEN
    RAISE EXCEPTION 'PLP DEV member profile read semantic parity failure';
  END IF;

  IF has_table_privilege('anon', 'public.plp_member_self_v1', 'SELECT')
    OR has_table_privilege('authenticated', 'public.plp_member_self_v1', 'INSERT')
    OR has_table_privilege('authenticated', 'public.plp_member_self_v1', 'UPDATE')
    OR has_table_privilege('authenticated', 'public.plp_member_self_v1', 'DELETE')
  THEN
    RAISE EXCEPTION 'Unsafe PLP DEV member profile read grants';
  END IF;
END $verify$;

COMMIT;
-- Complete the owner-only DEV profile read contract shared by member routes.
-- This remains a snapshot projection until profile writes and source deltas move.
BEGIN;

ALTER TABLE public.plp_member_self_v1
  ADD COLUMN IF NOT EXISTS discord_username text,
  ADD COLUMN IF NOT EXISTS mlbb_server text,
  ADD COLUMN IF NOT EXISTS mlbb_id text,
  ADD COLUMN IF NOT EXISTS mlbb_server_id text,
  ADD COLUMN IF NOT EXISTS secondary_role text,
  ADD COLUMN IF NOT EXISTS current_rank_stars double precision,
  ADD COLUMN IF NOT EXISTS usual_play_time text,
  ADD COLUMN IF NOT EXISTS district text,
  ADD COLUMN IF NOT EXISTS already_joined_community_group text,
  ADD COLUMN IF NOT EXISTS referral_name text,
  ADD COLUMN IF NOT EXISTS allow_notifications boolean,
  ADD COLUMN IF NOT EXISTS calendar_connected boolean,
  ADD COLUMN IF NOT EXISTS notification_consent_at_ms double precision;

DO $preflight$
DECLARE projected_rows integer;
BEGIN
  SELECT count(*) INTO projected_rows FROM public.plp_member_self_v1;
  IF projected_rows <> 873 THEN
    RAISE EXCEPTION 'PLP DEV member-self projection count changed';
  END IF;
END $preflight$;

UPDATE public.plp_member_self_v1 self
SET
  discord_username = source.payload->>'discordUsername',
  mlbb_server = source.payload->>'mlbbServer',
  mlbb_id = source.payload->>'mlbbId',
  mlbb_server_id = profile.mlbb_server_id,
  secondary_role = profile.secondary_role,
  current_rank_stars = profile.current_rank_stars,
  usual_play_time = source.payload->>'usualPlayTime',
  district = profile.district,
  already_joined_community_group = source.payload->>'alreadyJoinedCommunityGroup',
  referral_name = source.payload->>'referralName',
  allow_notifications = profile.allow_notifications,
  calendar_connected = profile.calendar_connected,
  notification_consent_at_ms = NULLIF(source.payload->>'notificationConsentAt', '')::double precision
FROM plp_domain.profiles profile
JOIN plp_runtime.compat_documents source
  ON source.collection_name = 'profiles'
  AND source.convex_id = profile.convex_id
WHERE self.convex_id = profile.convex_id
  AND source.source_run_id = self.source_run_id;

ALTER TABLE public.plp_member_self_v1
  ALTER COLUMN allow_notifications SET NOT NULL,
  ALTER COLUMN calendar_connected SET NOT NULL;

DO $verify$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.plp_member_self_v1 self
    JOIN plp_domain.profiles profile USING (convex_id)
    JOIN plp_runtime.compat_documents source
      ON source.collection_name = 'profiles'
      AND source.convex_id = profile.convex_id
      AND source.source_run_id = self.source_run_id
    WHERE self.discord_username IS DISTINCT FROM source.payload->>'discordUsername'
      OR self.mlbb_server IS DISTINCT FROM source.payload->>'mlbbServer'
      OR self.mlbb_id IS DISTINCT FROM source.payload->>'mlbbId'
      OR self.mlbb_server_id IS DISTINCT FROM profile.mlbb_server_id
      OR self.secondary_role IS DISTINCT FROM profile.secondary_role
      OR self.current_rank_stars IS DISTINCT FROM profile.current_rank_stars
      OR self.usual_play_time IS DISTINCT FROM source.payload->>'usualPlayTime'
      OR self.district IS DISTINCT FROM profile.district
      OR self.already_joined_community_group IS DISTINCT FROM source.payload->>'alreadyJoinedCommunityGroup'
      OR self.referral_name IS DISTINCT FROM source.payload->>'referralName'
      OR self.allow_notifications IS DISTINCT FROM profile.allow_notifications
      OR self.calendar_connected IS DISTINCT FROM profile.calendar_connected
      OR self.notification_consent_at_ms IS DISTINCT FROM NULLIF(source.payload->>'notificationConsentAt', '')::double precision
  ) THEN
    RAISE EXCEPTION 'PLP DEV member profile read semantic parity failure';
  END IF;

  IF has_table_privilege('anon', 'public.plp_member_self_v1', 'SELECT')
    OR has_table_privilege('authenticated', 'public.plp_member_self_v1', 'INSERT')
    OR has_table_privilege('authenticated', 'public.plp_member_self_v1', 'UPDATE')
    OR has_table_privilege('authenticated', 'public.plp_member_self_v1', 'DELETE')
  THEN
    RAISE EXCEPTION 'Unsafe PLP DEV member profile read grants';
  END IF;
END $verify$;

COMMIT;
