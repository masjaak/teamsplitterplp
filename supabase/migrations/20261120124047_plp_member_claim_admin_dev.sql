BEGIN;

CREATE OR REPLACE FUNCTION plp_app.member_database_row_admin_safe_v1(
  p_row plp_domain.member_database_rows
) RETURNS jsonb
LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path = '' AS $function$
  SELECT jsonb_build_object(
    '_id',(p_row).convex_id,
    'rowNumber',(p_row).row_number,
    'displayName',(p_row).display_name,
    'plpUsername',(p_row).plp_username,
    'mlbbNickname',(p_row).mlbb_nickname,
    'mlbbId',(p_row).mlbb_id,
    'role',(p_row).role,
    'rank',(p_row).rank,
    'city',(p_row).city,
    'province',(p_row).province,
    'email',(p_row).email,
    'emailMasked',CASE
      WHEN (p_row).email IS NULL OR pg_catalog.strpos((p_row).email,'@') < 2 THEN NULL
      ELSE pg_catalog.left((p_row).email,1) || '***' || pg_catalog.substr((p_row).email,pg_catalog.strpos((p_row).email,'@'))
    END,
    'status',(p_row).status
  )
$function$;
REVOKE ALL ON FUNCTION plp_app.member_database_row_admin_safe_v1(plp_domain.member_database_rows)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION plp_app.member_claims_admin_internal_v1(
  p_admin_token text,p_operation text,p_args jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  v_session jsonb;
  v_admin_id text;
  v_admin_label text;
  v_claim plp_domain.member_claims%ROWTYPE;
  v_row plp_domain.member_database_rows%ROWTYPE;
  v_profile plp_domain.profiles%ROWTYPE;
  v_note text;
  v_now double precision := pg_catalog.date_part('epoch',pg_catalog.clock_timestamp())*1000;
  v_rows jsonb;
  v_total bigint;
  v_result jsonb;
  v_claim_id text;
  v_audit_id text;
  v_decision text;
  v_profile_nickname text;
  v_profile_role text;
  v_profile_rank text;
BEGIN
  IF p_operation NOT IN ('listPendingMemberClaims','listClaimedMemberRows','reviewMemberClaim')
     OR p_args IS NULL OR jsonb_typeof(p_args) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Invalid member-claim operation';
  END IF;
  v_session := public.plp_admin_session_v1(p_admin_token);
  IF v_session IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='ADMIN_SESSION_INVALID'; END IF;
  IF v_session->'access'->>'role'<>'superadmin'
     AND NOT ('member_database'=ANY(ARRAY(
       SELECT jsonb_array_elements_text(coalesce(v_session->'access'->'permissions','[]'::jsonb))
     ))) THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='ADMIN_RBAC_FORBIDDEN';
  END IF;
  v_admin_id := v_session->'admin'->>'_id';
  v_admin_label := coalesce(nullif(v_session->'admin'->>'label',''),'admin');

  IF p_operation='listPendingMemberClaims' THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      '_id',claim.convex_id,
      'requesterName',claim.requester_name,
      'requesterEmailMasked',claim.requester_email_masked,
      'matchReason',claim.match_reason,
      'confidence',claim.confidence,
      'note',claim.note,
      'requestedAt',claim.requested_at_ms,
      'row',CASE WHEN member.convex_id IS NULL THEN NULL
        ELSE plp_app.member_database_row_admin_safe_v1(member) END
    ) ORDER BY claim.requested_at_ms DESC,claim.convex_id),'[]'::jsonb)
    INTO v_result
    FROM (
      SELECT * FROM plp_domain.member_claims
      WHERE status='pending'
      ORDER BY requested_at_ms DESC,convex_id
      LIMIT 100
    ) claim
    LEFT JOIN plp_domain.member_database_rows member
      ON member.convex_id=claim.member_database_row_id;
    RETURN v_result;
  END IF;

  IF p_operation='listClaimedMemberRows' THEN
    SELECT count(*) INTO v_total FROM plp_domain.member_database_rows WHERE status='claimed';
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      '_id',member.convex_id,
      'rowNumber',member.row_number,
      'displayName',member.display_name,
      'plpUsername',member.plp_username,
      'mlbbNickname',member.mlbb_nickname,
      'mlbbId',member.mlbb_id,
      'role',member.role,
      'mainHero',member.main_hero,
      'ageRange',member.age_range,
      'rank',member.rank,
      'city',member.city,
      'province',member.province,
      'status',member.status,
      'duplicateKey',member.duplicate_key,
      'createdAt',member.created_at_ms,
      'updatedAt',member.updated_at_ms
    ) ORDER BY member.updated_at_ms DESC,member.convex_id),'[]'::jsonb)
    INTO v_rows
    FROM (
      SELECT * FROM plp_domain.member_database_rows
      WHERE status='claimed'
      ORDER BY updated_at_ms DESC,convex_id
      LIMIT 1000
    ) member;
    RETURN jsonb_build_object('total',v_total,'capped',v_total>1000,'rows',v_rows);
  END IF;

  v_claim_id := p_args->>'claimId';
  v_decision := p_args->>'decision';
  IF v_claim_id IS NULL OR v_decision NOT IN ('approved','rejected') THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Invalid member-claim review';
  END IF;
  v_note := plp_app.clean_member_profile_text(p_args->>'adminNote',500,false);
  SELECT * INTO v_claim FROM plp_domain.member_claims WHERE convex_id=v_claim_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Klaim tidak ditemukan.'; END IF;
  IF v_claim.status<>'pending' THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Klaim ini sudah diproses.'; END IF;
  SELECT * INTO v_row FROM plp_domain.member_database_rows
    WHERE convex_id=v_claim.member_database_row_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Data member tidak ditemukan.'; END IF;

  IF v_decision='rejected' THEN
    UPDATE plp_domain.member_claims SET status='rejected',reviewed_at_ms=v_now,
      reviewed_by=v_admin_label,admin_note=v_note,updated_at_ms=v_now
    WHERE convex_id=v_claim_id;
    v_audit_id := 'memberDatabaseAuditLogs:'||pg_catalog.gen_random_uuid()::text;
    INSERT INTO plp_domain.member_database_audit_logs(
      convex_id,action,actor_label,member_database_row_id,claim_id,metadata,created_at_ms,source_payload
    ) VALUES (
      v_audit_id,'claim_rejected',
      v_admin_label,v_claim.member_database_row_id,v_claim_id,
      jsonb_build_object('clerkUserId',v_claim.clerk_user_id,'adminNote',v_note)::text,
      v_now,jsonb_build_object('_id',v_audit_id,
        'action','claim_rejected','actorLabel',v_admin_label,'memberDatabaseRowId',v_claim.member_database_row_id,
        'claimId',v_claim_id,'metadata',jsonb_build_object('clerkUserId',v_claim.clerk_user_id,'adminNote',v_note)::text,'createdAt',v_now)
    );
    RETURN jsonb_build_object('ok',true,'decision','rejected');
  END IF;

  IF v_row.matched_clerk_user_id IS NOT NULL AND v_row.matched_clerk_user_id<>v_claim.clerk_user_id THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Data member sudah diklaim akun lain. Tolak klaim ini.';
  END IF;
  SELECT * INTO v_profile FROM plp_domain.profiles WHERE clerk_user_id=v_claim.clerk_user_id;
  UPDATE plp_domain.member_database_rows SET status='claimed',matched_clerk_user_id=v_claim.clerk_user_id,
    matched_profile_id=NULLIF(v_profile.convex_id,''),updated_at_ms=v_now
  WHERE convex_id=v_claim.member_database_row_id;

  IF v_profile.convex_id IS NOT NULL THEN
    v_profile_nickname := coalesce(NULLIF(pg_catalog.btrim(v_row.mlbb_nickname),''),NULLIF(pg_catalog.btrim(v_row.plp_username),''));
    v_profile_role := CASE
      WHEN lower(coalesce(v_row.role,'')) ~ '(^|[^a-z])(exp|explane|explaner|offlane|fighter)' THEN 'EXP'
      WHEN lower(coalesce(v_row.role,'')) ~ '(^|[^a-z])(mid|midlane|mage)' THEN 'Mid'
      WHEN lower(coalesce(v_row.role,'')) ~ '(^|[^a-z])(jungle|jungler|jgl|hunter)' THEN 'Jungle'
      WHEN lower(coalesce(v_row.role,'')) ~ '(^|[^a-z])(gold|goldlane|marksman|mm|adc)' THEN 'Gold'
      WHEN lower(coalesce(v_row.role,'')) ~ '(^|[^a-z])(roam|roamer|support|tank|sup)' THEN 'Roam'
    END;
    v_profile_rank := CASE
      WHEN lower(coalesce(v_row.rank,'')) LIKE '%immortal%' THEN 'Mythical Immortal'
      WHEN lower(coalesce(v_row.rank,'')) LIKE '%glory%' THEN 'Mythical Glory'
      WHEN lower(coalesce(v_row.rank,'')) LIKE '%honor%' OR lower(coalesce(v_row.rank,'')) LIKE '%honour%' THEN 'Mythical Honor'
      WHEN lower(coalesce(v_row.rank,'')) LIKE '%mythic%' THEN 'Mythic'
      WHEN lower(coalesce(v_row.rank,'')) LIKE '%grandmaster%' THEN 'Grandmaster'
      WHEN lower(coalesce(v_row.rank,'')) LIKE '%legend%' THEN 'Legend'
      WHEN lower(coalesce(v_row.rank,'')) LIKE '%epic%' THEN 'Epic'
      WHEN lower(coalesce(v_row.rank,'')) LIKE '%master%' THEN 'Master'
      WHEN lower(coalesce(v_row.rank,'')) LIKE '%elite%' THEN 'Elite'
      WHEN lower(coalesce(v_row.rank,'')) LIKE '%warrior%' THEN 'Warrior'
    END;
    UPDATE plp_domain.profiles SET
      whatsapp_name=coalesce(NULLIF(pg_catalog.btrim(whatsapp_name),''),NULLIF(pg_catalog.btrim(v_row.display_name),'')),
      ingame_nickname=coalesce(NULLIF(pg_catalog.btrim(ingame_nickname),''),lower(v_profile_nickname)),
      ingame_nickname_display=coalesce(NULLIF(pg_catalog.btrim(ingame_nickname_display),''),v_profile_nickname),
      mobile_legend_id=coalesce(NULLIF(pg_catalog.btrim(mobile_legend_id),''),NULLIF(pg_catalog.btrim(v_row.mlbb_id),'')),
      mlbb_id=coalesce(NULLIF(pg_catalog.btrim(mlbb_id),''),NULLIF(pg_catalog.btrim(v_row.mlbb_id),'')),
      main_role=coalesce(NULLIF(pg_catalog.btrim(main_role),''),v_profile_role),
      current_rank=coalesce(NULLIF(pg_catalog.btrim(current_rank),''),v_profile_rank),
      updated_at_ms=v_now
    WHERE convex_id=v_profile.convex_id;
    UPDATE public.plp_member_self_v1 SET
      whatsapp_name=coalesce(NULLIF(pg_catalog.btrim(whatsapp_name),''),NULLIF(pg_catalog.btrim(v_row.display_name),'')),
      ingame_nickname=coalesce(NULLIF(pg_catalog.btrim(ingame_nickname),''),lower(v_profile_nickname)),
      ingame_nickname_display=coalesce(NULLIF(pg_catalog.btrim(ingame_nickname_display),''),v_profile_nickname),
      mobile_legend_id=coalesce(NULLIF(pg_catalog.btrim(mobile_legend_id),''),NULLIF(pg_catalog.btrim(v_row.mlbb_id),'')),
      mlbb_id=coalesce(NULLIF(pg_catalog.btrim(mlbb_id),''),NULLIF(pg_catalog.btrim(v_row.mlbb_id),'')),
      main_role=coalesce(NULLIF(pg_catalog.btrim(main_role),''),v_profile_role),
      current_rank=coalesce(NULLIF(pg_catalog.btrim(current_rank),''),v_profile_rank),
      updated_at_ms=v_now
    WHERE clerk_user_id=v_claim.clerk_user_id AND convex_id=v_profile.convex_id;
  END IF;

  UPDATE plp_domain.member_claims SET status='approved',reviewed_at_ms=v_now,
    reviewed_by=v_admin_label,admin_note=v_note,updated_at_ms=v_now
  WHERE convex_id=v_claim_id;
  UPDATE plp_domain.member_claims SET status='rejected',reviewed_at_ms=v_now,
    reviewed_by=v_admin_label,admin_note='Otomatis ditolak: data sudah diklaim user lain.',updated_at_ms=v_now
  WHERE member_database_row_id=v_claim.member_database_row_id
    AND convex_id<>v_claim_id AND status='pending';
  v_audit_id := 'memberDatabaseAuditLogs:'||pg_catalog.gen_random_uuid()::text;
  INSERT INTO plp_domain.member_database_audit_logs(
    convex_id,action,actor_label,member_database_row_id,claim_id,metadata,created_at_ms,source_payload
  ) VALUES (
    v_audit_id,'claim_approved',
    v_admin_label,v_claim.member_database_row_id,v_claim_id,
    jsonb_build_object('clerkUserId',v_claim.clerk_user_id,'adminNote',v_note)::text,
    v_now,jsonb_build_object('_id',v_audit_id,
      'action','claim_approved','actorLabel',v_admin_label,'memberDatabaseRowId',v_claim.member_database_row_id,
      'claimId',v_claim_id,'metadata',jsonb_build_object('clerkUserId',v_claim.clerk_user_id,'adminNote',v_note)::text,'createdAt',v_now)
  );
  RETURN jsonb_build_object('ok',true,'decision','approved');
END
$function$;

CREATE OR REPLACE FUNCTION public.plp_member_claims_admin_v1(
  p_admin_token text,p_operation text,p_args jsonb
) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $function$
  SELECT plp_app.member_claims_admin_internal_v1(p_admin_token,p_operation,p_args)
$function$;
REVOKE ALL ON FUNCTION plp_app.member_claims_admin_internal_v1(text,text,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA plp_app TO service_role;
GRANT EXECUTE ON FUNCTION plp_app.member_claims_admin_internal_v1(text,text,jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.plp_member_claims_admin_v1(text,text,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.plp_member_claims_admin_v1(text,text,jsonb) TO service_role;

DO $verify$
BEGIN
  IF (SELECT prosecdef FROM pg_proc WHERE oid='public.plp_member_claims_admin_v1(text,text,jsonb)'::regprocedure)
     OR NOT (SELECT prosecdef FROM pg_proc WHERE oid='plp_app.member_claims_admin_internal_v1(text,text,jsonb)'::regprocedure)
     OR NOT (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='plp_app.member_claims_admin_internal_v1(text,text,jsonb)'::regprocedure)
     OR has_function_privilege('anon','public.plp_member_claims_admin_v1(text,text,jsonb)','EXECUTE')
     OR has_function_privilege('authenticated','public.plp_member_claims_admin_v1(text,text,jsonb)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.plp_member_claims_admin_v1(text,text,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'Unsafe member-claim admin RPC boundary';
  END IF;
END $verify$;

NOTIFY pgrst,'reload schema';
COMMIT;
