
-- Add only the authenticated member's own fields needed to resolve the shell gate.
-- DEV snapshot pilot: all reads remain owner-bound and client writes stay denied.
BEGIN;

ALTER TABLE public.plp_member_self_v1
  ADD COLUMN IF NOT EXISTS ingame_nickname_display text,
  ADD COLUMN IF NOT EXISTS whatsapp_name text,
  ADD COLUMN IF NOT EXISTS mobile_legend_id text,
  ADD COLUMN IF NOT EXISTS registration_mode text,
  ADD COLUMN IF NOT EXISTS member_status text,
  ADD COLUMN IF NOT EXISTS moderation_status text,
  ADD COLUMN IF NOT EXISTS membership_deactivated_at_ms double precision,
  ADD COLUMN IF NOT EXISTS membership_deleted_at_ms double precision,
  ADD COLUMN IF NOT EXISTS needs_review_reason text,
  ADD COLUMN IF NOT EXISTS rejected_reason text,
  ADD COLUMN IF NOT EXISTS banned_reason text,
  ADD COLUMN IF NOT EXISTS submitted_at_ms double precision,
  ADD COLUMN IF NOT EXISTS province text,
  ADD COLUMN IF NOT EXISTS city_or_regency text,
  ADD COLUMN IF NOT EXISTS reason_to_join text,
  ADD COLUMN IF NOT EXISTS culture_consent boolean;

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
  ingame_nickname_display = profile.ingame_nickname_display,
  whatsapp_name = source.payload->>'whatsappName',
  mobile_legend_id = profile.mobile_legend_id,
  registration_mode = source.payload->>'registrationMode',
  member_status = profile.member_status,
  moderation_status = source.payload->>'moderationStatus',
  membership_deactivated_at_ms = profile.membership_deactivated_at_ms,
  membership_deleted_at_ms = profile.membership_deleted_at_ms,
  needs_review_reason = source.payload->>'needsReviewReason',
  rejected_reason = source.payload->>'rejectedReason',
  banned_reason = source.payload->>'bannedReason',
  submitted_at_ms = NULLIF(source.payload->>'submittedAt', '')::double precision,
  province = profile.province,
  city_or_regency = profile.city_or_regency,
  reason_to_join = source.payload->>'reasonToJoin',
  culture_consent = CASE
    WHEN jsonb_typeof(source.payload->'cultureConsent') = 'boolean'
      THEN (source.payload->>'cultureConsent')::boolean
    ELSE NULL
  END
FROM plp_domain.profiles profile
JOIN plp_runtime.compat_documents source
  ON source.collection_name = 'profiles'
  AND source.convex_id = profile.convex_id
WHERE self.convex_id = profile.convex_id
  AND source.source_run_id = self.source_run_id;

ALTER TABLE public.plp_member_self_v1
  ALTER COLUMN whatsapp_name SET NOT NULL,
  ALTER COLUMN mobile_legend_id SET NOT NULL,
  ALTER COLUMN registration_mode SET NOT NULL;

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
    WHERE self.ingame_nickname_display IS DISTINCT FROM profile.ingame_nickname_display
      OR self.whatsapp_name IS DISTINCT FROM source.payload->>'whatsappName'
      OR self.mobile_legend_id IS DISTINCT FROM profile.mobile_legend_id
      OR self.registration_mode IS DISTINCT FROM source.payload->>'registrationMode'
      OR self.member_status IS DISTINCT FROM profile.member_status
      OR self.moderation_status IS DISTINCT FROM source.payload->>'moderationStatus'
      OR self.membership_deactivated_at_ms IS DISTINCT FROM profile.membership_deactivated_at_ms
      OR self.membership_deleted_at_ms IS DISTINCT FROM profile.membership_deleted_at_ms
      OR self.needs_review_reason IS DISTINCT FROM source.payload->>'needsReviewReason'
      OR self.rejected_reason IS DISTINCT FROM source.payload->>'rejectedReason'
      OR self.banned_reason IS DISTINCT FROM source.payload->>'bannedReason'
      OR self.submitted_at_ms IS DISTINCT FROM NULLIF(source.payload->>'submittedAt', '')::double precision
      OR self.province IS DISTINCT FROM profile.province
      OR self.city_or_regency IS DISTINCT FROM profile.city_or_regency
      OR self.reason_to_join IS DISTINCT FROM source.payload->>'reasonToJoin'
      OR self.culture_consent IS DISTINCT FROM CASE
        WHEN jsonb_typeof(source.payload->'cultureConsent') = 'boolean'
          THEN (source.payload->>'cultureConsent')::boolean
        ELSE NULL
      END
  ) THEN
    RAISE EXCEPTION 'PLP DEV member-self projection semantic parity failure';
  END IF;

  IF has_table_privilege('anon', 'public.plp_member_self_v1', 'SELECT')
    OR has_table_privilege('authenticated', 'public.plp_member_self_v1', 'INSERT')
    OR has_table_privilege('authenticated', 'public.plp_member_self_v1', 'UPDATE')
    OR has_table_privilege('authenticated', 'public.plp_member_self_v1', 'DELETE')
  THEN
    RAISE EXCEPTION 'Unsafe PLP DEV member-self grants';
  END IF;
END $verify$;

COMMIT;
