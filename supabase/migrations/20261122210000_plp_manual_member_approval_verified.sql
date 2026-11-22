-- Explicit human-reviewed approval only; no bulk grant, no source deletion.
-- Protected by existing opaque admin-session lookup and member_review capability.
BEGIN;
CREATE OR REPLACE FUNCTION plp_app.manual_approve_member_internal_v1(
  p_admin_token text,p_profile_id text,p_expected_updated_at double precision,p_reason text
) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=''
AS $body$
DECLARE
  v_session jsonb;
  v_actor_id text;
  v_actor_label text;
  v_profile plp_domain.profiles%ROWTYPE;
  v_now double precision := (extract(epoch from pg_catalog.clock_timestamp())*1000)::double precision;
  v_audit_id text := pg_catalog.gen_random_uuid()::text;
  v_reason text := pg_catalog.btrim(coalesce(p_reason,''));
  v_before_status text;
BEGIN
  v_session := public.plp_admin_session_v1(p_admin_token);
  IF v_session IS NULL THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='ADMIN_SESSION_INVALID';
  END IF;
  IF v_session->'access'->>'role'<>'superadmin'
    AND NOT ('member_review'=ANY(ARRAY(
      SELECT pg_catalog.jsonb_array_elements_text(coalesce(v_session->'access'->'permissions','[]'::jsonb))
    ))) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='ADMIN_RBAC_FORBIDDEN';
  END IF;
  v_actor_id := v_session->'admin'->>'_id';
  v_actor_label := coalesce(nullif(v_session->'admin'->>'label',''),'Admin PLP');
  IF v_actor_id IS NULL OR p_profile_id IS NULL OR pg_catalog.length(p_profile_id)>160
      OR p_expected_updated_at IS NULL OR p_expected_updated_at<0
      OR v_reason='' OR pg_catalog.length(v_reason)>500
      OR v_reason ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='approval_input_invalid';
  END IF;
  SELECT * INTO v_profile FROM plp_domain.profiles
    WHERE convex_id=p_profile_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_not_found';
  END IF;
  v_before_status := v_profile.member_status;
  IF v_before_status NOT IN ('needs_review','pending_review') THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_not_pending_review';
  END IF;
  IF v_profile.updated_at_ms IS DISTINCT FROM p_expected_updated_at THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_changed_refresh_required';
  END IF;
  IF v_profile.participation_status IS DISTINCT FROM 'active'
     OR v_profile.membership_deactivated_at_ms IS NOT NULL
     OR v_profile.membership_deleted_at_ms IS NOT NULL
     OR v_profile.moderation_status IN ('blocked','security_review') THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_blocked';
  END IF;
  IF nullif(pg_catalog.btrim(coalesce(v_profile.display_name,'')),'') IS NULL
     OR nullif(pg_catalog.btrim(coalesce(v_profile.whatsapp_name,'')),'') IS NULL
     OR nullif(pg_catalog.btrim(coalesce(
       v_profile.ingame_nickname_display,v_profile.ingame_nickname,'')),'') IS NULL
     OR nullif(pg_catalog.btrim(coalesce(v_profile.mobile_legend_id,v_profile.mlbb_id,'')),'') IS NULL
     OR nullif(pg_catalog.btrim(coalesce(v_profile.main_role,'')),'') IS NULL
     OR nullif(pg_catalog.btrim(coalesce(v_profile.current_rank,'')),'') IS NULL
     OR nullif(pg_catalog.btrim(coalesce(v_profile.province,'')),'') IS NULL
     OR nullif(pg_catalog.btrim(coalesce(v_profile.city_or_regency,'')),'') IS NULL
     OR nullif(pg_catalog.btrim(coalesce(v_profile.reason_to_join,'')),'') IS NULL
     OR v_profile.culture_consent IS DISTINCT FROM true
  THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_incomplete';
  END IF;
  IF v_profile.marital_status NOT IN ('married','divorced','widowed')
     OR v_profile.eligibility_attested_at_ms IS NULL
     OR v_profile.eligibility_attested_at_ms<=0 THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='eligibility_attestation_required';
  END IF;

  UPDATE plp_domain.profiles SET
    member_status='verified_member',
    approved_at_ms=v_now,
    approved_by=v_actor_id,
    needs_review_reason=NULL,
    rejected_reason=NULL,
    banned_reason=NULL,
    updated_at_ms=v_now
  WHERE convex_id=v_profile.convex_id AND updated_at_ms=p_expected_updated_at;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='profile_changed_refresh_required';
  END IF;

  UPDATE public.plp_member_self_v1 SET
    member_status='verified_member',
    needs_review_reason=NULL,
    rejected_reason=NULL,
    banned_reason=NULL,
    updated_at_ms=v_now,
    record_origin='supabase_write'
  WHERE convex_id=v_profile.convex_id AND clerk_user_id=v_profile.clerk_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='member_self_projection_missing';
  END IF;

  INSERT INTO plp_domain.profile_verification_audit_logs(
    convex_id,profile_id,action,actor_label,actor_admin_id,
    before_status,after_status,reason,idempotency_key,created_at_ms
  ) VALUES (
    v_audit_id,v_profile.convex_id,'member_status_changed',
    v_actor_label,v_actor_id,v_before_status,'verified_member',
    v_reason,'MANUAL_ADMIN_APPROVAL:'||v_profile.convex_id||':'||p_expected_updated_at,
    v_now
  );
  RETURN jsonb_build_object(
    'ok',true,'profileId',v_profile.convex_id,
    'previousStatus',v_before_status,'memberStatus','verified_member',
    'auditId',v_audit_id,'updatedAt',v_now
  );
END;
$body$;

REVOKE ALL ON FUNCTION plp_app.manual_approve_member_internal_v1(text,text,double precision,text)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION plp_app.manual_approve_member_internal_v1(text,text,double precision,text)
 TO service_role;

CREATE OR REPLACE FUNCTION public.plp_admin_manual_approve_member_v1(
  p_admin_token text,p_profile_id text,p_expected_updated_at double precision,p_reason text
) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path=''
AS $wrapper$
  SELECT plp_app.manual_approve_member_internal_v1(
    p_admin_token,p_profile_id,p_expected_updated_at,p_reason);
$wrapper$;
REVOKE ALL ON FUNCTION public.plp_admin_manual_approve_member_v1(text,text,double precision,text)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.plp_admin_manual_approve_member_v1(text,text,double precision,text)
 TO service_role;
COMMIT;