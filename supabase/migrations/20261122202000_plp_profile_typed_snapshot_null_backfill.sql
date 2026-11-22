BEGIN;
-- Add-only semantic parity backfill for original 873 Convex profile snapshots.
-- Existing non-NULL live columns always take precedence over immutable source.
DO $preflight$
DECLARE source_rows bigint;typed_rows bigint;bad numeric;bad_bool bigint;
BEGIN
 SELECT count(*) INTO source_rows FROM plp_runtime.compat_documents WHERE collection_name='profiles';
 SELECT count(*) INTO typed_rows FROM plp_domain.profiles;
 IF source_rows<>873 OR typed_rows<>source_rows THEN RAISE EXCEPTION 'Snapshot profile inventory mismatch'; END IF;
 SELECT count(*) INTO bad FROM plp_runtime.compat_documents d
 CROSS JOIN LATERAL unnest(ARRAY['communityRulesAcceptedAt','notificationConsentAt','eligibilityAttestedAt','submittedAt','whatsappReconciliationRequestedAt','whatsappReconciliationLastCheckedAt','whatsappMembershipProofAt','approvedAt','rejectedAt','bannedAt','securityFlagCount','lastSecurityFlagAt']::text[]) k
 WHERE d.collection_name='profiles' AND d.payload ? k AND nullif(d.payload->>k,'') IS NOT NULL
 AND d.payload->>k !~ '^[0-9]+([.][0-9]+)?$';
 IF bad<>0 THEN RAISE EXCEPTION 'Invalid snapshot numeric fields (%)',bad; END IF;
 SELECT count(*) INTO bad_bool FROM plp_runtime.compat_documents d
 CROSS JOIN LATERAL unnest(ARRAY['cultureConsent','hasChildren']::text[]) k
 WHERE d.collection_name='profiles' AND d.payload ? k AND jsonb_typeof(d.payload->k) NOT IN ('null','boolean');
 IF bad_bool<>0 THEN RAISE EXCEPTION 'Invalid snapshot boolean fields (%)',bad_bool; END IF;
 IF EXISTS(SELECT 1 FROM plp_domain.profiles p LEFT JOIN plp_runtime.compat_documents d
 ON d.collection_name='profiles' AND d.convex_id=p.convex_id WHERE d.convex_id IS NULL)
 THEN RAISE EXCEPTION 'Typed profile without original source'; END IF;
END $preflight$;
UPDATE plp_domain.profiles p SET discord_username=coalesce(p.discord_username,nullif(src.payload->>'discordUsername','')),
  whatsapp_name=coalesce(p.whatsapp_name,nullif(src.payload->>'whatsappName','')),
  mlbb_server=coalesce(p.mlbb_server,nullif(src.payload->>'mlbbServer','')),
  mlbb_id=coalesce(p.mlbb_id,nullif(src.payload->>'mlbbId','')),
  province_normalized=coalesce(p.province_normalized,nullif(src.payload->>'provinceNormalized','')),
  city_or_regency_normalized=coalesce(p.city_or_regency_normalized,nullif(src.payload->>'cityOrRegencyNormalized','')),
  district_normalized=coalesce(p.district_normalized,nullif(src.payload->>'districtNormalized','')),
  already_joined_community_group=coalesce(p.already_joined_community_group,nullif(src.payload->>'alreadyJoinedCommunityGroup','')),
  referral_name=coalesce(p.referral_name,nullif(src.payload->>'referralName','')),
  reason_to_join=coalesce(p.reason_to_join,nullif(src.payload->>'reasonToJoin','')),
  marital_status=coalesce(p.marital_status,nullif(src.payload->>'maritalStatus','')),
  discovery_source=coalesce(p.discovery_source,nullif(src.payload->>'discoverySource','')),
  whatsapp_reconciliation_state=coalesce(p.whatsapp_reconciliation_state,nullif(src.payload->>'whatsappReconciliationState','')),
  whatsapp_reconciliation_reason=coalesce(p.whatsapp_reconciliation_reason,nullif(src.payload->>'whatsappReconciliationReason','')),
  whatsapp_membership_proof_source=coalesce(p.whatsapp_membership_proof_source,nullif(src.payload->>'whatsappMembershipProofSource','')),
  whatsapp_membership_proof_group_id=coalesce(p.whatsapp_membership_proof_group_id,nullif(src.payload->>'whatsappMembershipProofGroupId','')),
  needs_review_reason=coalesce(p.needs_review_reason,nullif(src.payload->>'needsReviewReason','')),
  rejected_reason=coalesce(p.rejected_reason,nullif(src.payload->>'rejectedReason','')),
  banned_reason=coalesce(p.banned_reason,nullif(src.payload->>'bannedReason','')),
  approved_by=coalesce(p.approved_by,nullif(src.payload->>'approvedBy','')),
  usual_play_time=coalesce(p.usual_play_time,nullif(src.payload->>'usualPlayTime','')),
  community_rules_accepted_at_ms=coalesce(p.community_rules_accepted_at_ms,nullif(src.payload->>'communityRulesAcceptedAt','')::double precision),
  notification_consent_at_ms=coalesce(p.notification_consent_at_ms,nullif(src.payload->>'notificationConsentAt','')::double precision),
  eligibility_attested_at_ms=coalesce(p.eligibility_attested_at_ms,nullif(src.payload->>'eligibilityAttestedAt','')::double precision),
  submitted_at_ms=coalesce(p.submitted_at_ms,nullif(src.payload->>'submittedAt','')::double precision),
  whatsapp_reconciliation_requested_at_ms=coalesce(p.whatsapp_reconciliation_requested_at_ms,nullif(src.payload->>'whatsappReconciliationRequestedAt','')::double precision),
  whatsapp_reconciliation_last_checked_at_ms=coalesce(p.whatsapp_reconciliation_last_checked_at_ms,nullif(src.payload->>'whatsappReconciliationLastCheckedAt','')::double precision),
  whatsapp_membership_proof_at_ms=coalesce(p.whatsapp_membership_proof_at_ms,nullif(src.payload->>'whatsappMembershipProofAt','')::double precision),
  approved_at_ms=coalesce(p.approved_at_ms,nullif(src.payload->>'approvedAt','')::double precision),
  rejected_at_ms=coalesce(p.rejected_at_ms,nullif(src.payload->>'rejectedAt','')::double precision),
  banned_at_ms=coalesce(p.banned_at_ms,nullif(src.payload->>'bannedAt','')::double precision),
  security_flag_count=coalesce(p.security_flag_count,nullif(src.payload->>'securityFlagCount','')::double precision),
  last_security_flag_at_ms=coalesce(p.last_security_flag_at_ms,nullif(src.payload->>'lastSecurityFlagAt','')::double precision),
  culture_consent=coalesce(p.culture_consent,case when jsonb_typeof(src.payload->'cultureConsent')='boolean' then (src.payload->>'cultureConsent')::boolean else null end),
  has_children=coalesce(p.has_children,case when jsonb_typeof(src.payload->'hasChildren')='boolean' then (src.payload->>'hasChildren')::boolean else null end)
FROM plp_runtime.compat_documents src
WHERE src.collection_name='profiles' AND src.convex_id=p.convex_id;
DO $verify$
DECLARE bad integer;
BEGIN
 SELECT count(*) INTO bad FROM plp_domain.profiles p JOIN plp_runtime.compat_documents d
 ON d.collection_name='profiles' AND d.convex_id=p.convex_id
 WHERE (nullif(d.payload->>'whatsappName','') IS NOT NULL AND p.whatsapp_name IS NULL)
    OR (nullif(d.payload->>'reasonToJoin','') IS NOT NULL AND p.reason_to_join IS NULL)
    OR (nullif(d.payload->>'maritalStatus','') IS NOT NULL AND p.marital_status IS NULL)
    OR (nullif(d.payload->>'eligibilityAttestedAt','') IS NOT NULL AND p.eligibility_attested_at_ms IS NULL)
    OR (jsonb_typeof(d.payload->'cultureConsent')='boolean' AND p.culture_consent IS NULL);
 IF bad<>0 THEN RAISE EXCEPTION 'Profile parity backfill incomplete (%)',bad; END IF;
 IF (SELECT count(*) FROM plp_domain.profiles)<>873 THEN RAISE EXCEPTION 'Profile cardinality changed'; END IF;
END $verify$;
COMMIT;