-- PLP admin review queue projection. Read-only, never auto-approves or changes source data.
BEGIN;
CREATE OR REPLACE FUNCTION plp_app.member_review_queue_internal_v1(
  p_admin_token text, p_limit integer, p_cursor text
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $body$
DECLARE
  v_session jsonb;
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit,25),1),100);
  v_rows jsonb := '[]'::jsonb;
  v_total bigint := 0;
  v_has_more boolean := false;
  v_next_cursor text;
  v_cursor_updated_ms double precision;
  v_cursor_id text := NULLIF(pg_catalog.btrim(COALESCE(p_cursor,'')),'');
BEGIN
  v_session := public.plp_admin_session_v1(p_admin_token);
  IF v_session IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'ADMIN_SESSION_INVALID';
  END IF;
  IF v_session->'access'->>'role' <> 'superadmin'
     AND NOT ('member_review' = ANY(ARRAY(
       SELECT pg_catalog.jsonb_array_elements_text(
         COALESCE(v_session->'access'->'permissions','[]'::jsonb)
       )
     ))) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'ADMIN_RBAC_FORBIDDEN';
  END IF;
  IF v_cursor_id IS NOT NULL THEN
    IF pg_catalog.length(v_cursor_id)>160 THEN
      RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='Invalid review cursor';
    END IF;
    SELECT updated_at_ms INTO v_cursor_updated_ms
    FROM plp_domain.profiles
    WHERE convex_id=v_cursor_id
      AND member_status IN ('needs_review','pending_review');
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='Invalid review cursor';
    END IF;
  END IF;

  SELECT count(*) INTO v_total FROM plp_domain.profiles
  WHERE member_status IN ('needs_review','pending_review');

  WITH page AS (
    SELECT p.*, source.payload AS source_payload
    FROM plp_domain.profiles p
    LEFT JOIN plp_runtime.compat_documents source
      ON source.collection_name='profiles' AND source.convex_id=p.convex_id
    WHERE p.member_status IN ('needs_review','pending_review')
      AND (v_cursor_id IS NULL OR (p.updated_at_ms,p.convex_id) <
        (v_cursor_updated_ms,v_cursor_id))
    ORDER BY p.updated_at_ms DESC,p.convex_id DESC
    LIMIT v_limit+1
  ), numbered AS (
    SELECT row_number() OVER(ORDER BY updated_at_ms DESC,convex_id DESC) rn,
           convex_id,display_name,ingame_nickname,ingame_nickname_display,
           main_role,current_rank,member_status,participation_status,
           whatsapp_name,mobile_legend_id,mlbb_id,province,city_or_regency,reason_to_join,
           culture_consent,marital_status,eligibility_attested_at_ms,
           membership_deactivated_at_ms,membership_deleted_at_ms,moderation_status,
           updated_at_ms,created_at_ms,source_payload
    FROM page
  )
  SELECT
    COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'profileId',convex_id,
      'displayName',COALESCE(NULLIF(display_name,''),ingame_nickname_display,ingame_nickname),
      'nickname',COALESCE(ingame_nickname_display,ingame_nickname),
      'mainRole',main_role,
      'currentRank',current_rank,
      'memberStatus',member_status,
      'participationStatus',participation_status,
      'updatedAt',updated_at_ms,
      'createdAt',created_at_ms,
      'moderationStatus',source_payload->>'moderationStatus',
      'hasSubmittedAt',COALESCE((source_payload->>'submittedAt') ~ '^[0-9]+(\.[0-9]+)?$',false),
      'requiresLiveSourceReconciliation',true,
      'canManualApprove',coalesce((
        participation_status='active'
        AND membership_deactivated_at_ms IS NULL AND membership_deleted_at_ms IS NULL
        AND coalesce(moderation_status,'normal') NOT IN ('blocked','security_review')
        AND marital_status IN ('married','divorced','widowed')
        AND eligibility_attested_at_ms>0 AND culture_consent=true
        AND nullif(pg_catalog.btrim(coalesce(display_name,'')),'') IS NOT NULL
        AND nullif(pg_catalog.btrim(coalesce(whatsapp_name,'')),'') IS NOT NULL
        AND nullif(pg_catalog.btrim(coalesce(ingame_nickname_display,ingame_nickname,'')),'') IS NOT NULL
        AND nullif(pg_catalog.btrim(coalesce(mobile_legend_id,mlbb_id,'')),'') IS NOT NULL
        AND nullif(pg_catalog.btrim(coalesce(main_role,'')),'') IS NOT NULL
        AND nullif(pg_catalog.btrim(coalesce(current_rank,'')),'') IS NOT NULL
        AND nullif(pg_catalog.btrim(coalesce(province,'')),'') IS NOT NULL
        AND nullif(pg_catalog.btrim(coalesce(city_or_regency,'')),'') IS NOT NULL
        AND nullif(pg_catalog.btrim(coalesce(reason_to_join,'')),'') IS NOT NULL
      ),false)
    ) ORDER BY rn) FILTER(WHERE rn <= v_limit),'[]'::jsonb),
    COALESCE(pg_catalog.bool_or(rn>v_limit),false),
    pg_catalog.max(convex_id) FILTER(WHERE rn=v_limit)
  INTO v_rows,v_has_more,v_next_cursor
  FROM numbered;

  RETURN pg_catalog.jsonb_build_object(
    'rows',v_rows,
    'totalMatched',v_total,
    'hasMore',v_has_more,
    'nextCursor',CASE WHEN v_has_more THEN v_next_cursor ELSE NULL END,
    'readOnly',true,
    'sourceSnapshotDate','2026-11-17',
    'approvalEnabled',true
  );
END;
$body$;

REVOKE ALL ON FUNCTION plp_app.member_review_queue_internal_v1(text,integer,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION plp_app.member_review_queue_internal_v1(text,integer,text) TO service_role;

CREATE OR REPLACE FUNCTION public.plp_admin_member_review_queue_v1(
  p_admin_token text,p_limit integer,p_cursor text
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $wrapper$
  SELECT plp_app.member_review_queue_internal_v1(p_admin_token,p_limit,p_cursor);
$wrapper$;

REVOKE ALL ON FUNCTION public.plp_admin_member_review_queue_v1(text,integer,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.plp_admin_member_review_queue_v1(text,integer,text) TO service_role;
COMMIT;
