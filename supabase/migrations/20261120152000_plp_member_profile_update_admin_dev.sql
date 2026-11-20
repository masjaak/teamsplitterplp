BEGIN;

CREATE OR REPLACE FUNCTION plp_app.member_profile_updates_admin_internal_v1(
  p_admin_token text,p_operation text,p_args jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  v_session jsonb;
  v_admin_label text;
  v_request plp_domain.profile_update_requests%ROWTYPE;
  v_profile plp_domain.profiles%ROWTYPE;
  v_limit integer;
  v_cursor text;
  v_search text;
  v_total bigint;
  v_rows jsonb;
  v_next_cursor text;
  v_has_more boolean;
  v_decision text;
  v_reason text;
  v_now double precision := pg_catalog.date_part('epoch',pg_catalog.clock_timestamp())*1000;
  v_audit_id text;
BEGIN
  IF p_operation NOT IN ('listPendingProfileUpdateRequests','reviewProfileUpdateRequest')
    OR p_args IS NULL OR jsonb_typeof(p_args) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Invalid profile update admin operation';
  END IF;
  v_session := public.plp_admin_session_v1(p_admin_token);
  IF v_session IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='ADMIN_SESSION_INVALID'; END IF;
  IF v_session->'access'->>'role'<>'superadmin'
    AND NOT ('member_review'=ANY(ARRAY(
      SELECT jsonb_array_elements_text(coalesce(v_session->'access'->'permissions','[]'::jsonb))
    ))) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='ADMIN_RBAC_FORBIDDEN';
  END IF;
  v_admin_label := coalesce(nullif(v_session->'admin'->>'label',''),'Admin PLP');

  IF p_operation='listPendingProfileUpdateRequests' THEN
    v_limit := CASE WHEN coalesce(p_args->>'limit','') ~ '^[0-9]+$'
      THEN greatest(1,least((p_args->>'limit')::integer,100)) ELSE 25 END;
    v_cursor := nullif(p_args->>'cursor','');
    v_search := pg_catalog.lower(pg_catalog.btrim(coalesce(p_args->>'search','')));
    IF pg_catalog.length(v_search)>100 THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Invalid profile update search';
    END IF;
    SELECT count(*) INTO v_total
    FROM plp_domain.profile_update_requests request
    JOIN plp_domain.profiles profile ON profile.convex_id=request.profile_id
    WHERE request.status='pending'
      AND (v_search='' OR pg_catalog.lower(pg_catalog.concat_ws(' ',profile.display_name,
        profile.plp_username,profile.discord_username,profile.whatsapp_name,
        profile.ingame_nickname_display,profile.ingame_nickname,request.changed_fields::text))
        LIKE '%'||v_search||'%');
    IF v_cursor IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM plp_domain.profile_update_requests
      WHERE convex_id=v_cursor AND status='pending'
    ) THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Invalid profile update cursor'; END IF;

    WITH cursor_row AS (
      SELECT submitted_at_ms,convex_id FROM plp_domain.profile_update_requests
      WHERE convex_id=v_cursor AND status='pending'
    ), page AS (
      SELECT request.*,profile.display_name,profile.plp_username,profile.discord_username,
        profile.whatsapp_name,profile.ingame_nickname,profile.ingame_nickname_display,
        profile.mlbb_id,profile.mobile_legend_id,profile.mlbb_server_id,profile.mlbb_server,
        profile.member_status,profile.updated_at_ms,
        row_number() OVER (ORDER BY request.submitted_at_ms DESC,request.convex_id DESC) AS row_number
      FROM plp_domain.profile_update_requests request
      JOIN plp_domain.profiles profile ON profile.convex_id=request.profile_id
      WHERE request.status='pending'
        AND (v_search='' OR pg_catalog.lower(pg_catalog.concat_ws(' ',profile.display_name,
          profile.plp_username,profile.discord_username,profile.whatsapp_name,
          profile.ingame_nickname_display,profile.ingame_nickname,request.changed_fields::text))
          LIKE '%'||v_search||'%')
        AND (v_cursor IS NULL OR (request.submitted_at_ms,request.convex_id)<
          (SELECT submitted_at_ms,convex_id FROM cursor_row))
      ORDER BY request.submitted_at_ms DESC,request.convex_id DESC
      LIMIT v_limit+1
    ), projected AS (
      SELECT row_number,jsonb_build_object(
        'requestId',convex_id,'profileId',profile_id,
        'profile',jsonb_build_object(
          'profileId',profile_id,'bucket','verified_member',
          'displayName',coalesce(display_name,ingame_nickname_display,ingame_nickname),
          'plpUsername',plp_username,'discordUsername',discord_username,
          'whatsappDisplayName',whatsapp_name,
          'mlbbNickname',coalesce(ingame_nickname_display,ingame_nickname),
          'mlbbIdMasked',coalesce(mlbb_id,mobile_legend_id,'-'),
          'mlbbServerId',coalesce(mlbb_server_id,mlbb_server),
          'memberStatus',member_status,'updatedAt',updated_at_ms
        ),
        'currentSnapshot',current_snapshot,'proposedChanges',proposed_changes,
        'changedFields',to_jsonb(changed_fields),'status',status,
        'submittedAt',submitted_at_ms,'reviewedAt',reviewed_at_ms,
        'reviewedBy',reviewed_by,'rejectionReason',rejection_reason
      ) AS item,convex_id
      FROM page
    )
    SELECT coalesce(jsonb_agg(item ORDER BY row_number) FILTER (WHERE row_number<=v_limit),'[]'::jsonb),
      bool_or(row_number>v_limit),max(convex_id) FILTER (WHERE row_number=v_limit)
    INTO v_rows,v_has_more,v_next_cursor
    FROM projected;
    RETURN jsonb_build_object('rows',v_rows,'totalMatched',v_total,
      'hasMore',coalesce(v_has_more,false),'nextCursor',CASE WHEN v_has_more THEN v_next_cursor ELSE NULL END);
  END IF;

  v_decision := p_args->>'decision';
  v_reason := plp_app.clean_member_profile_text(p_args->>'reason',500,false,true);
  IF p_args->>'requestId' IS NULL OR v_decision NOT IN ('approved','rejected') THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Invalid profile update review';
  END IF;
  SELECT * INTO v_request FROM plp_domain.profile_update_requests
  WHERE convex_id=p_args->>'requestId' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Profile update request not found'; END IF;
  IF v_request.status<>'pending' THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Profile update request already processed';
  END IF;
  SELECT * INTO v_profile FROM plp_domain.profiles
  WHERE convex_id=v_request.profile_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Profile not found'; END IF;

  IF v_decision='approved' THEN
    IF v_profile.member_status IS DISTINCT FROM 'verified_member'
      OR v_profile.moderation_status='blocked' THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Only active verified members can approve profile updates';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_object_keys(v_request.proposed_changes) AS proposed(key)
      WHERE proposed.key NOT IN (
        'displayName','discordUsername','whatsappName','ingameNickname','ingameNicknameDisplay',
        'mobileLegendId','mlbbId','mlbbServer','mlbbServerId','mainRole','secondaryRole',
        'currentRank','currentRankStars','usualPlayTime','province','provinceNormalized',
        'cityOrRegency','cityOrRegencyNormalized','district','districtNormalized',
        'alreadyJoinedCommunityGroup','referralName','reasonToJoin','cultureConsent',
        'maritalStatus','eligibilityAttestedAt','hasChildren','discoverySource',
        'registrationMode','allowNotifications','avatar'
      )
    ) THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Profile update contains unsupported fields'; END IF;

    UPDATE plp_domain.profiles SET
      display_name=CASE WHEN v_request.proposed_changes ? 'displayName' THEN v_request.proposed_changes->>'displayName' ELSE display_name END,
      discord_username=CASE WHEN v_request.proposed_changes ? 'discordUsername' THEN v_request.proposed_changes->>'discordUsername' ELSE discord_username END,
      whatsapp_name=CASE WHEN v_request.proposed_changes ? 'whatsappName' THEN v_request.proposed_changes->>'whatsappName' ELSE whatsapp_name END,
      ingame_nickname=CASE WHEN v_request.proposed_changes ? 'ingameNickname' THEN v_request.proposed_changes->>'ingameNickname' ELSE ingame_nickname END,
      ingame_nickname_display=CASE WHEN v_request.proposed_changes ? 'ingameNicknameDisplay' THEN v_request.proposed_changes->>'ingameNicknameDisplay' ELSE ingame_nickname_display END,
      mobile_legend_id=CASE WHEN v_request.proposed_changes ? 'mobileLegendId' THEN v_request.proposed_changes->>'mobileLegendId' ELSE mobile_legend_id END,
      mlbb_id=CASE WHEN v_request.proposed_changes ? 'mlbbId' THEN v_request.proposed_changes->>'mlbbId' ELSE mlbb_id END,
      mlbb_server=CASE WHEN v_request.proposed_changes ? 'mlbbServer' THEN v_request.proposed_changes->>'mlbbServer' ELSE mlbb_server END,
      mlbb_server_id=CASE WHEN v_request.proposed_changes ? 'mlbbServerId' THEN v_request.proposed_changes->>'mlbbServerId' ELSE mlbb_server_id END,
      main_role=CASE WHEN v_request.proposed_changes ? 'mainRole' THEN v_request.proposed_changes->>'mainRole' ELSE main_role END,
      secondary_role=CASE WHEN v_request.proposed_changes ? 'secondaryRole' THEN v_request.proposed_changes->>'secondaryRole' ELSE secondary_role END,
      current_rank=CASE WHEN v_request.proposed_changes ? 'currentRank' THEN v_request.proposed_changes->>'currentRank' ELSE current_rank END,
      current_rank_stars=CASE WHEN v_request.proposed_changes ? 'currentRankStars' THEN nullif(v_request.proposed_changes->>'currentRankStars','')::double precision ELSE current_rank_stars END,
      usual_play_time=CASE WHEN v_request.proposed_changes ? 'usualPlayTime' THEN v_request.proposed_changes->>'usualPlayTime' ELSE usual_play_time END,
      province=CASE WHEN v_request.proposed_changes ? 'province' THEN v_request.proposed_changes->>'province' ELSE province END,
      province_normalized=CASE WHEN v_request.proposed_changes ? 'provinceNormalized' THEN v_request.proposed_changes->>'provinceNormalized' ELSE province_normalized END,
      city_or_regency=CASE WHEN v_request.proposed_changes ? 'cityOrRegency' THEN v_request.proposed_changes->>'cityOrRegency' ELSE city_or_regency END,
      city_or_regency_normalized=CASE WHEN v_request.proposed_changes ? 'cityOrRegencyNormalized' THEN v_request.proposed_changes->>'cityOrRegencyNormalized' ELSE city_or_regency_normalized END,
      district=CASE WHEN v_request.proposed_changes ? 'district' THEN v_request.proposed_changes->>'district' ELSE district END,
      district_normalized=CASE WHEN v_request.proposed_changes ? 'districtNormalized' THEN v_request.proposed_changes->>'districtNormalized' ELSE district_normalized END,
      already_joined_community_group=CASE WHEN v_request.proposed_changes ? 'alreadyJoinedCommunityGroup' THEN v_request.proposed_changes->>'alreadyJoinedCommunityGroup' ELSE already_joined_community_group END,
      referral_name=CASE WHEN v_request.proposed_changes ? 'referralName' THEN v_request.proposed_changes->>'referralName' ELSE referral_name END,
      reason_to_join=CASE WHEN v_request.proposed_changes ? 'reasonToJoin' THEN v_request.proposed_changes->>'reasonToJoin' ELSE reason_to_join END,
      culture_consent=CASE WHEN v_request.proposed_changes ? 'cultureConsent' THEN (v_request.proposed_changes->>'cultureConsent')::boolean ELSE culture_consent END,
      marital_status=CASE WHEN v_request.proposed_changes ? 'maritalStatus' THEN v_request.proposed_changes->>'maritalStatus' ELSE marital_status END,
      eligibility_attested_at_ms=CASE WHEN v_request.proposed_changes ? 'eligibilityAttestedAt' THEN nullif(v_request.proposed_changes->>'eligibilityAttestedAt','')::double precision ELSE eligibility_attested_at_ms END,
      has_children=CASE WHEN v_request.proposed_changes ? 'hasChildren' THEN (v_request.proposed_changes->>'hasChildren')::boolean ELSE has_children END,
      discovery_source=CASE WHEN v_request.proposed_changes ? 'discoverySource' THEN v_request.proposed_changes->>'discoverySource' ELSE discovery_source END,
      registration_mode=CASE WHEN v_request.proposed_changes ? 'registrationMode' THEN v_request.proposed_changes->>'registrationMode' ELSE registration_mode END,
      allow_notifications=CASE WHEN v_request.proposed_changes ? 'allowNotifications' THEN (v_request.proposed_changes->>'allowNotifications')::boolean ELSE allow_notifications END,
      avatar=CASE WHEN v_request.proposed_changes ? 'avatar' THEN v_request.proposed_changes->>'avatar' ELSE avatar END,
      whatsapp_reconciliation_state='WAITING_WHATSAPP_RECONCILIATION',
      whatsapp_reconciliation_requested_at_ms=v_now,
      whatsapp_reconciliation_last_checked_at_ms=NULL,
      whatsapp_reconciliation_reason='profile_update_approved',
      whatsapp_membership_proof_at_ms=NULL,
      whatsapp_membership_proof_source=NULL,
      whatsapp_membership_proof_group_id=NULL,
      updated_at_ms=v_now
    WHERE convex_id=v_profile.convex_id;
    UPDATE public.plp_member_self_v1 SET
      display_name=CASE WHEN v_request.proposed_changes ? 'displayName' THEN v_request.proposed_changes->>'displayName' ELSE display_name END,
      discord_username=CASE WHEN v_request.proposed_changes ? 'discordUsername' THEN v_request.proposed_changes->>'discordUsername' ELSE discord_username END,
      whatsapp_name=CASE WHEN v_request.proposed_changes ? 'whatsappName' THEN v_request.proposed_changes->>'whatsappName' ELSE whatsapp_name END,
      ingame_nickname=CASE WHEN v_request.proposed_changes ? 'ingameNickname' THEN v_request.proposed_changes->>'ingameNickname' ELSE ingame_nickname END,
      ingame_nickname_display=CASE WHEN v_request.proposed_changes ? 'ingameNicknameDisplay' THEN v_request.proposed_changes->>'ingameNicknameDisplay' ELSE ingame_nickname_display END,
      mobile_legend_id=CASE WHEN v_request.proposed_changes ? 'mobileLegendId' THEN v_request.proposed_changes->>'mobileLegendId' ELSE mobile_legend_id END,
      mlbb_id=CASE WHEN v_request.proposed_changes ? 'mlbbId' THEN v_request.proposed_changes->>'mlbbId' ELSE mlbb_id END,
      mlbb_server=CASE WHEN v_request.proposed_changes ? 'mlbbServer' THEN v_request.proposed_changes->>'mlbbServer' ELSE mlbb_server END,
      mlbb_server_id=CASE WHEN v_request.proposed_changes ? 'mlbbServerId' THEN v_request.proposed_changes->>'mlbbServerId' ELSE mlbb_server_id END,
      main_role=CASE WHEN v_request.proposed_changes ? 'mainRole' THEN v_request.proposed_changes->>'mainRole' ELSE main_role END,
      secondary_role=CASE WHEN v_request.proposed_changes ? 'secondaryRole' THEN v_request.proposed_changes->>'secondaryRole' ELSE secondary_role END,
      current_rank=CASE WHEN v_request.proposed_changes ? 'currentRank' THEN v_request.proposed_changes->>'currentRank' ELSE current_rank END,
      current_rank_stars=CASE WHEN v_request.proposed_changes ? 'currentRankStars' THEN nullif(v_request.proposed_changes->>'currentRankStars','')::double precision ELSE current_rank_stars END,
      usual_play_time=CASE WHEN v_request.proposed_changes ? 'usualPlayTime' THEN v_request.proposed_changes->>'usualPlayTime' ELSE usual_play_time END,
      province=CASE WHEN v_request.proposed_changes ? 'province' THEN v_request.proposed_changes->>'province' ELSE province END,
      city_or_regency=CASE WHEN v_request.proposed_changes ? 'cityOrRegency' THEN v_request.proposed_changes->>'cityOrRegency' ELSE city_or_regency END,
      district=CASE WHEN v_request.proposed_changes ? 'district' THEN v_request.proposed_changes->>'district' ELSE district END,
      already_joined_community_group=CASE WHEN v_request.proposed_changes ? 'alreadyJoinedCommunityGroup' THEN v_request.proposed_changes->>'alreadyJoinedCommunityGroup' ELSE already_joined_community_group END,
      referral_name=CASE WHEN v_request.proposed_changes ? 'referralName' THEN v_request.proposed_changes->>'referralName' ELSE referral_name END,
      reason_to_join=CASE WHEN v_request.proposed_changes ? 'reasonToJoin' THEN v_request.proposed_changes->>'reasonToJoin' ELSE reason_to_join END,
      culture_consent=CASE WHEN v_request.proposed_changes ? 'cultureConsent' THEN (v_request.proposed_changes->>'cultureConsent')::boolean ELSE culture_consent END,
      allow_notifications=CASE WHEN v_request.proposed_changes ? 'allowNotifications' THEN (v_request.proposed_changes->>'allowNotifications')::boolean ELSE allow_notifications END,
      registration_mode=CASE WHEN v_request.proposed_changes ? 'registrationMode' THEN v_request.proposed_changes->>'registrationMode' ELSE registration_mode END,
      updated_at_ms=v_now,record_origin='supabase_write'
    WHERE convex_id=v_profile.convex_id;
    UPDATE plp_domain.profile_update_requests SET status='approved',reviewed_at_ms=v_now,
      reviewed_by=v_admin_label,updated_at_ms=v_now,
      source_payload=source_payload||jsonb_build_object('status','approved','reviewedAt',v_now,
        'reviewedBy',v_admin_label,'updatedAt',v_now)
    WHERE convex_id=v_request.convex_id;
  ELSE
    UPDATE plp_domain.profile_update_requests SET status='rejected',reviewed_at_ms=v_now,
      reviewed_by=v_admin_label,rejection_reason=v_reason,updated_at_ms=v_now,
      source_payload=source_payload||jsonb_build_object('status','rejected','reviewedAt',v_now,
        'reviewedBy',v_admin_label,'updatedAt',v_now)
        || CASE WHEN v_reason IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('rejectionReason',v_reason) END
    WHERE convex_id=v_request.convex_id;
  END IF;
  v_audit_id := 'profileVerificationAuditLogs:' || pg_catalog.gen_random_uuid()::text;
  INSERT INTO plp_domain.profile_verification_audit_logs(
    convex_id,profile_id,action,actor_label,before_status,after_status,reason,created_at_ms
  ) VALUES (
    v_audit_id,v_profile.convex_id,
    CASE WHEN v_decision='approved' THEN 'profile_update_approved' ELSE 'profile_update_rejected' END,
    v_admin_label,'verified_member','verified_member',
    coalesce(v_reason,pg_catalog.left(array_to_string(v_request.changed_fields,', '),500)),v_now
  );
  UPDATE plp_app.member_review_notifications SET resolved_at_ms=v_now
  WHERE source_type='profile_update' AND source_reference=v_request.convex_id
    AND resolved_at_ms IS NULL;
  RETURN jsonb_build_object('ok',true,'requestId',v_request.convex_id,
    'profileId',v_request.profile_id,'status',v_decision);
END
$function$;

CREATE OR REPLACE FUNCTION public.plp_member_profile_updates_admin_v1(
  p_admin_token text,p_operation text,p_args jsonb
) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $function$
  SELECT plp_app.member_profile_updates_admin_internal_v1(p_admin_token,p_operation,p_args)
$function$;
GRANT USAGE ON SCHEMA plp_app TO service_role;
REVOKE ALL ON FUNCTION plp_app.member_profile_updates_admin_internal_v1(text,text,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION plp_app.member_profile_updates_admin_internal_v1(text,text,jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.plp_member_profile_updates_admin_v1(text,text,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.plp_member_profile_updates_admin_v1(text,text,jsonb) TO service_role;

DO $verify$
BEGIN
  IF (SELECT prosecdef FROM pg_proc WHERE oid='public.plp_member_profile_updates_admin_v1(text,text,jsonb)'::regprocedure)
    OR NOT (SELECT prosecdef FROM pg_proc WHERE oid='plp_app.member_profile_updates_admin_internal_v1(text,text,jsonb)'::regprocedure)
    OR NOT (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='plp_app.member_profile_updates_admin_internal_v1(text,text,jsonb)'::regprocedure)
    OR has_function_privilege('anon','public.plp_member_profile_updates_admin_v1(text,text,jsonb)','EXECUTE')
    OR has_function_privilege('authenticated','public.plp_member_profile_updates_admin_v1(text,text,jsonb)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.plp_member_profile_updates_admin_v1(text,text,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'Unsafe member profile update admin RPC boundary';
  END IF;
END $verify$;

NOTIFY pgrst,'reload schema';
COMMIT;
