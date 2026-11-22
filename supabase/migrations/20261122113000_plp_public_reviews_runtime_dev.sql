-- Staging-only runtime for the existing public review collection.
-- Snapshot payloads stay intact; writes derive ownership from Clerk's verified JWT.
BEGIN;

DO $preflight$
DECLARE v_source_count bigint; v_target_count bigint; v_missing bigint; v_unmapped bigint;
BEGIN
  IF to_regclass('plp_runtime.compat_documents') IS NULL
    OR to_regclass('public.plp_public_reviews_v1') IS NULL
    OR to_regclass('plp_app.admin_sessions') IS NULL THEN
    RAISE EXCEPTION 'PLP public review runtime prerequisites are missing';
  END IF;
  SELECT count(*) INTO v_source_count FROM plp_runtime.compat_documents
    WHERE collection_name='publicReviews';
  SELECT count(*) INTO v_target_count FROM plp_domain.public_reviews;
  SELECT count(*) INTO v_missing FROM plp_runtime.compat_documents source
    LEFT JOIN plp_domain.public_reviews target ON target.convex_id=source.convex_id
    WHERE source.collection_name='publicReviews' AND target.convex_id IS NULL;
  SELECT count(*) INTO v_unmapped FROM plp_domain.public_reviews target
    WHERE NOT EXISTS (SELECT 1 FROM plp_runtime.compat_documents source
      WHERE source.collection_name='publicReviews' AND source.convex_id=target.convex_id)
      AND target.convex_id NOT LIKE 'publicReviews:supabase:%';
  IF v_source_count<>75 OR v_target_count<75 OR v_missing<>0 OR v_unmapped<>0 THEN
    RAISE EXCEPTION 'PLP public review snapshot inventory changed: source %, target %, missing %, unmapped %',
      v_source_count,v_target_count,v_missing,v_unmapped;
  END IF;
END $preflight$;

ALTER TABLE plp_domain.public_reviews
  ADD COLUMN IF NOT EXISTS security_reason text,
  ADD COLUMN IF NOT EXISTS rejected_reason text,
  ADD COLUMN IF NOT EXISTS blocked_reason text,
  ADD COLUMN IF NOT EXISTS moderated_by text,
  ADD COLUMN IF NOT EXISTS rejected_at_ms double precision,
  ADD COLUMN IF NOT EXISTS blocked_at_ms double precision,
  ADD COLUMN IF NOT EXISTS source_run_id uuid REFERENCES plp_migration.import_runs(run_id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS record_origin text NOT NULL DEFAULT 'snapshot',
  ADD COLUMN IF NOT EXISTS source_payload jsonb;
ALTER TABLE plp_domain.public_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.public_reviews FORCE ROW LEVEL SECURITY;
REVOKE ALL ON plp_domain.public_reviews FROM PUBLIC,anon,authenticated,service_role;

UPDATE plp_domain.public_reviews review SET
  source_run_id=source.source_run_id,
  source_payload=source.payload,
  security_reason=source.payload->>'securityReason',
  rejected_reason=source.payload->>'rejectedReason',
  blocked_reason=source.payload->>'blockedReason',
  moderated_by=source.payload->>'moderatedBy',
  rejected_at_ms=nullif(source.payload->>'rejectedAt','')::double precision,
  blocked_at_ms=nullif(source.payload->>'blockedAt','')::double precision
FROM plp_runtime.compat_documents source
WHERE source.collection_name='publicReviews' AND source.convex_id=review.convex_id
  AND review.source_payload IS NULL;

DO $source_check$
BEGIN
  IF EXISTS (SELECT 1 FROM plp_domain.public_reviews
    WHERE source_payload IS NULL OR jsonb_typeof(source_payload)<>'object'
      OR source_payload->>'_id' IS DISTINCT FROM convex_id
      OR (record_origin='snapshot' AND source_run_id IS NULL)) THEN
    RAISE EXCEPTION 'PLP public review source payload or source run is not preserved';
  END IF;
END $source_check$;
ALTER TABLE plp_domain.public_reviews ALTER COLUMN source_payload SET NOT NULL;
CREATE INDEX IF NOT EXISTS idx_plp_reviews_owner_time
  ON plp_domain.public_reviews(clerk_user_id,created_at_ms,convex_id);

ALTER TABLE public.plp_public_reviews_v1 ALTER COLUMN source_run_id DROP NOT NULL;
ALTER TABLE public.plp_public_reviews_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plp_public_reviews_v1 FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.plp_public_reviews_v1 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT (display_name,username,avatar_url,role_label,review_text,created_at_ms,approved_at_ms,updated_at_ms)
  ON public.plp_public_reviews_v1 TO anon,authenticated;
DROP POLICY IF EXISTS plp_public_reviews_v1_select ON public.plp_public_reviews_v1;
CREATE POLICY plp_public_reviews_v1_select ON public.plp_public_reviews_v1
  FOR SELECT TO anon,authenticated USING (true);

CREATE TABLE IF NOT EXISTS public.plp_public_reviews_signal_v1 (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  version bigint NOT NULL DEFAULT 0 CHECK(version>=0),
  updated_at_ms double precision NOT NULL DEFAULT 0 CHECK(updated_at_ms>=0)
);
INSERT INTO public.plp_public_reviews_signal_v1(singleton,version,updated_at_ms)
VALUES(true,0,date_part('epoch',clock_timestamp())*1000)
ON CONFLICT(singleton) DO NOTHING;
ALTER TABLE public.plp_public_reviews_signal_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plp_public_reviews_signal_v1 FORCE ROW LEVEL SECURITY;
ALTER TABLE public.plp_public_reviews_signal_v1 REPLICA IDENTITY FULL;
REVOKE ALL ON public.plp_public_reviews_signal_v1 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.plp_public_reviews_signal_v1 TO anon,authenticated;
DROP POLICY IF EXISTS plp_public_reviews_signal_v1_read ON public.plp_public_reviews_signal_v1;
CREATE POLICY plp_public_reviews_signal_v1_read ON public.plp_public_reviews_signal_v1
  FOR SELECT TO anon,authenticated USING(singleton);

CREATE OR REPLACE FUNCTION plp_app.clean_public_review_text_v1(p_value text,p_max integer)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $function$
  SELECT nullif(pg_catalog.left(pg_catalog.btrim(pg_catalog.regexp_replace(
    pg_catalog.regexp_replace(normalize(coalesce(p_value,''),NFKC),
      E'[\\001-\\011\\013-\\037\\177]','','g'),E'[ \\t\\f\\013]+',' ','g')),
    greatest(0,p_max)),'')
$function$;

CREATE OR REPLACE FUNCTION plp_app.public_review_security_reason_v1(
  p_display_name text,p_public_tag text,p_role_label text,p_review_text text
) RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $function$
DECLARE v_pair text[];
BEGIN
  FOREACH v_pair SLICE 1 IN ARRAY ARRAY[
    ARRAY['displayName',coalesce(p_display_name,'')],
    ARRAY['publicTag',coalesce(p_public_tag,'')],
    ARRAY['roleLabel',coalesce(p_role_label,'')],
    ARRAY['reviewText',coalesce(p_review_text,'')]
  ] LOOP
    IF v_pair[2] ~* '(<|javascript[[:space:]]*:|vbscript[[:space:]]*:|data[[:space:]]*:[[:space:]]*text/html|on(error|load|click|mouseover)[[:space:]]*=)' THEN
      RETURN v_pair[1] || ': suspicious text';
    END IF;
  END LOOP;
  RETURN NULL;
END
$function$;

CREATE OR REPLACE FUNCTION plp_app.public_review_admin_status_v1(
  p_review plp_domain.public_reviews,p_reviewer_status text
) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $function$
  SELECT CASE
    WHEN (p_review).source_payload->>'adminStatus'='blocked'
      OR (p_review).source_payload->>'moderationStatus'='blocked'
      OR p_reviewer_status='blocked' OR (p_review).status='blocked' THEN 'blocked'
    WHEN (p_review).status='rejected' THEN 'rejected'
    WHEN (p_review).status='approved' THEN 'approved'
    WHEN (p_review).status='security_flagged' THEN 'security_flagged'
    WHEN (p_review).security_flagged IS TRUE OR
      plp_app.public_review_security_reason_v1((p_review).display_name,(p_review).public_tag,
        (p_review).role_label,(p_review).review_text) IS NOT NULL THEN 'security_flagged'
    ELSE 'pending'
  END
$function$;

CREATE OR REPLACE FUNCTION plp_app.public_review_is_eligible_v1(
  p_review plp_domain.public_reviews,p_reviewer_status text
) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = '' AS $function$
  SELECT (p_review).status='approved' AND (p_review).consent_public IS TRUE
    AND (p_review).is_visible IS DISTINCT FROM false AND (p_review).active IS DISTINCT FROM false
    AND (p_review).security_flagged IS DISTINCT FROM true
    AND (p_reviewer_status IS DISTINCT FROM 'blocked')
    AND (p_review).source_payload->>'adminStatus' IS DISTINCT FROM 'blocked'
    AND (p_review).source_payload->>'moderationStatus' IS DISTINCT FROM 'blocked'
    AND (p_review).source_payload->>'isActive' IS DISTINCT FROM 'false'
    AND plp_app.public_review_security_reason_v1((p_review).display_name,(p_review).public_tag,
      (p_review).role_label,(p_review).review_text) IS NULL
$function$;

CREATE OR REPLACE FUNCTION plp_app.sync_public_review_v1(p_review_id text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
BEGIN
  INSERT INTO public.plp_public_reviews_v1(
    review_id,display_name,username,avatar_url,role_label,review_text,
    created_at_ms,approved_at_ms,updated_at_ms,source_run_id
  )
  SELECT review.convex_id,review.display_name,review.public_tag,
    CASE WHEN review.avatar_url ~* '^https://[^[:space:]<>"'']+$' THEN review.avatar_url
      WHEN profile.avatar ~* '^https://[^[:space:]<>"'']+$' THEN profile.avatar ELSE NULL END,
    review.role_label,review.review_text,review.created_at_ms,review.approved_at_ms,
    review.updated_at_ms,review.source_run_id
  FROM plp_domain.public_reviews review
  LEFT JOIN plp_domain.profiles profile ON profile.clerk_user_id=review.clerk_user_id
  WHERE review.convex_id=p_review_id
    AND plp_app.public_review_is_eligible_v1(review,profile.moderation_status)
  ON CONFLICT(review_id) DO UPDATE SET
    display_name=excluded.display_name,username=excluded.username,avatar_url=excluded.avatar_url,
    role_label=excluded.role_label,review_text=excluded.review_text,
    created_at_ms=excluded.created_at_ms,approved_at_ms=excluded.approved_at_ms,
    updated_at_ms=excluded.updated_at_ms,source_run_id=excluded.source_run_id,loaded_at=now();
  IF NOT FOUND THEN
    DELETE FROM public.plp_public_reviews_v1 WHERE review_id=p_review_id;
  END IF;
END
$function$;

CREATE OR REPLACE FUNCTION plp_app.sync_public_review_changes_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE v_review_id text;
BEGIN
  IF TG_OP='DELETE' THEN
    v_review_id:=OLD.convex_id;
    DELETE FROM public.plp_public_reviews_v1 WHERE review_id=v_review_id;
  ELSE
    v_review_id:=NEW.convex_id;
    PERFORM plp_app.sync_public_review_v1(v_review_id);
  END IF;
  UPDATE public.plp_public_reviews_signal_v1
    SET version=version+1,updated_at_ms=date_part('epoch',clock_timestamp())*1000
    WHERE singleton;
  RETURN NULL;
END
$function$;
DROP TRIGGER IF EXISTS plp_public_reviews_sync_public ON plp_domain.public_reviews;
CREATE TRIGGER plp_public_reviews_sync_public
  AFTER INSERT OR UPDATE OR DELETE ON plp_domain.public_reviews
  FOR EACH ROW EXECUTE FUNCTION plp_app.sync_public_review_changes_v1();

CREATE OR REPLACE FUNCTION plp_app.sync_profile_public_reviews_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE v_review record;
BEGIN
  IF TG_OP='UPDATE' THEN
    IF NEW.moderation_status IS NOT DISTINCT FROM OLD.moderation_status
      AND NEW.avatar IS NOT DISTINCT FROM OLD.avatar THEN RETURN NEW; END IF;
  END IF;
  FOR v_review IN SELECT convex_id FROM plp_domain.public_reviews
    WHERE clerk_user_id=NEW.clerk_user_id LOOP
    PERFORM plp_app.sync_public_review_v1(v_review.convex_id);
    UPDATE public.plp_public_reviews_signal_v1
      SET version=version+1,updated_at_ms=date_part('epoch',clock_timestamp())*1000
      WHERE singleton;
  END LOOP;
  RETURN NEW;
END
$function$;
DROP TRIGGER IF EXISTS plp_profiles_sync_public_reviews ON plp_domain.profiles;
CREATE TRIGGER plp_profiles_sync_public_reviews
  AFTER INSERT OR UPDATE ON plp_domain.profiles
  FOR EACH ROW EXECUTE FUNCTION plp_app.sync_profile_public_reviews_v1();

CREATE OR REPLACE FUNCTION public.plp_submit_public_review_v1(p_review jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  v_user_id text:=nullif(auth.jwt()->>'sub','');
  v_display_name text; v_public_tag text; v_avatar_url text; v_role_label text;
  v_review_text text; v_security_reason text; v_profile plp_domain.profiles;
  v_review plp_domain.public_reviews; v_now double precision;
  v_status text; v_id text; v_payload jsonb;
BEGIN
  IF v_user_id IS NULL OR (auth.jwt()->>'role') IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='authenticated Clerk session required';
  END IF;
  IF p_review IS NULL OR jsonb_typeof(p_review)<>'object' OR octet_length(p_review::text)>8192
    OR p_review-'displayName'-'publicTag'-'avatarUrl'-'roleLabel'-'reviewText'-'consentPublic'<>'{}'::jsonb
    OR jsonb_typeof(p_review->'displayName') IS DISTINCT FROM 'string'
    OR jsonb_typeof(p_review->'roleLabel') IS DISTINCT FROM 'string'
    OR jsonb_typeof(p_review->'reviewText') IS DISTINCT FROM 'string'
    OR p_review->'consentPublic' IS DISTINCT FROM 'true'::jsonb THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='public_review_invalid';
  END IF;
  v_display_name:=plp_app.clean_public_review_text_v1(p_review->>'displayName',40);
  v_role_label:=plp_app.clean_public_review_text_v1(p_review->>'roleLabel',40);
  v_review_text:=plp_app.clean_public_review_text_v1(p_review->>'reviewText',240);
  IF v_display_name IS NULL THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='public_review_display_name_required'; END IF;
  IF v_role_label NOT IN (
    'MEMBER PLP','ADMIN PLP','ADMIN TURNAMEN','ROAMER RUMAHAN','JUNGLER SHIFT MALAM',
    'EXP LANE PULANG KERJA','GOLD LANE CICILAN','MIDLANER NGOPI','HYPER SETELAH ANAK TIDUR',
    'TANKER KELUARGA','MAGE WARUNG KOPI','MARKSMAN WEEKEND','SHOTCALLER SANTAI',
    'DRAFT PICK BAPAK','PUSH RANK MALAM','SPARRING REGULER','KOMENTATOR WAR',
    'PENJAGA BASE','ANTI TOXIC CLUB','MABAR AFTER WORK'
  ) THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='public_review_role_invalid'; END IF;
  IF length(v_review_text)<12 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='public_review_text_too_short'; END IF;
  v_public_tag:=plp_app.clean_public_review_text_v1(p_review->>'publicTag',24);
  IF left(coalesce(v_public_tag,''),1)='@' THEN v_public_tag:=substr(v_public_tag,2); END IF;
  IF coalesce(v_public_tag,'')<>'' AND v_public_tag !~ '^[A-Za-z0-9._-]{2,24}$'
    AND plp_app.public_review_security_reason_v1(v_display_name,p_review->>'publicTag',v_role_label,v_review_text) IS NULL THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='public_review_tag_invalid';
  END IF;
  IF coalesce(v_public_tag,'')='' OR v_public_tag !~ '^[A-Za-z0-9._-]{2,24}$' THEN v_public_tag:=NULL;
  ELSE v_public_tag:='@'||v_public_tag; END IF;
  v_avatar_url:=plp_app.clean_public_review_text_v1(p_review->>'avatarUrl',300);
  IF v_avatar_url !~* '^https://[^[:space:]<>"'']+$' THEN v_avatar_url:=NULL; END IF;
  v_security_reason:=plp_app.public_review_security_reason_v1(
    v_display_name,coalesce(p_review->>'publicTag',v_public_tag),v_role_label,v_review_text);
  PERFORM pg_advisory_xact_lock(hashtextextended('plp-public-review:'||v_user_id,0));
  SELECT * INTO v_profile FROM plp_domain.profiles
    WHERE clerk_user_id=v_user_id ORDER BY created_at_ms,convex_id LIMIT 1 FOR UPDATE;
  IF v_profile.moderation_status='blocked' THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='public_review_user_blocked';
  END IF;
  v_now:=date_part('epoch',clock_timestamp())*1000;
  IF v_security_reason IS NOT NULL AND v_profile.convex_id IS NOT NULL THEN
    UPDATE plp_domain.profiles SET moderation_status='security_review',
      security_flag_count=coalesce(security_flag_count,0)+1,last_security_flag_at_ms=v_now,
      updated_at_ms=v_now WHERE convex_id=v_profile.convex_id;
  END IF;
  SELECT * INTO v_review FROM plp_domain.public_reviews
    WHERE clerk_user_id=v_user_id ORDER BY created_at_ms,convex_id LIMIT 1 FOR UPDATE;
  v_status:=CASE WHEN v_security_reason IS NULL THEN 'pending' ELSE 'security_flagged' END;
  IF v_review.convex_id IS NULL THEN
    v_id:='publicReviews:supabase:'||gen_random_uuid()::text;
    v_payload:=jsonb_build_object('_id',v_id,'clerkUserId',v_user_id,
      'displayName',v_display_name,'roleLabel',v_role_label,'reviewText',v_review_text,
      'consentPublic',true,'status',v_status,'isVisible',false,'active',false,
      'securityFlagged',v_security_reason IS NOT NULL,'updatedAt',v_now,'createdAt',v_now);
    IF v_public_tag IS NOT NULL THEN v_payload:=v_payload||jsonb_build_object('publicTag',v_public_tag); END IF;
    IF v_avatar_url IS NOT NULL THEN v_payload:=v_payload||jsonb_build_object('avatarUrl',v_avatar_url); END IF;
    IF v_security_reason IS NOT NULL THEN v_payload:=v_payload||jsonb_build_object('securityReason',v_security_reason); END IF;
    INSERT INTO plp_domain.public_reviews(
      convex_id,clerk_user_id,display_name,public_tag,avatar_url,role_label,review_text,
      consent_public,status,is_visible,active,security_flagged,security_reason,
      created_at_ms,updated_at_ms,record_origin,source_payload
    ) VALUES(
      v_id,v_user_id,v_display_name,v_public_tag,v_avatar_url,v_role_label,v_review_text,
      true,v_status,false,false,v_security_reason IS NOT NULL,v_security_reason,
      v_now,v_now,'supabase_write',v_payload
    );
  ELSE
    v_id:=v_review.convex_id;
    v_payload:=(v_review.source_payload-'approvedAt'-'rejectedAt'-'blockedAt'-'moderatedAt'
      -'moderatedBy'-'rejectedReason'-'blockedReason')||jsonb_build_object(
      'displayName',v_display_name,'roleLabel',v_role_label,'reviewText',v_review_text,
      'consentPublic',true,'status',v_status,'isVisible',false,'active',false,
      'securityFlagged',v_security_reason IS NOT NULL,'updatedAt',v_now);
    IF v_public_tag IS NOT NULL THEN v_payload:=v_payload||jsonb_build_object('publicTag',v_public_tag); END IF;
    IF v_avatar_url IS NOT NULL THEN v_payload:=v_payload||jsonb_build_object('avatarUrl',v_avatar_url); END IF;
    IF v_security_reason IS NOT NULL THEN v_payload:=v_payload||jsonb_build_object('securityReason',v_security_reason);
    ELSE v_payload:=v_payload-'securityReason'; END IF;
    UPDATE plp_domain.public_reviews SET
      display_name=v_display_name,public_tag=coalesce(v_public_tag,public_tag),
      avatar_url=coalesce(v_avatar_url,avatar_url),role_label=v_role_label,review_text=v_review_text,
      consent_public=true,status=v_status,is_visible=false,active=false,
      security_flagged=v_security_reason IS NOT NULL,security_reason=v_security_reason,
      approved_at_ms=NULL,rejected_at_ms=NULL,blocked_at_ms=NULL,moderated_at_ms=NULL,
      moderated_by=NULL,rejected_reason=NULL,blocked_reason=NULL,updated_at_ms=v_now,
      record_origin='supabase_write',
      source_payload=v_payload
    WHERE convex_id=v_id;
  END IF;
  RETURN jsonb_build_object('ok',true,'id',v_id,'reviewId',v_id,'status',v_status,'adminStatus',v_status);
END
$function$;

CREATE OR REPLACE FUNCTION public.plp_public_reviews_admin_v1(
  p_admin_token text,p_operation text,p_args jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  v_session jsonb; v_review plp_domain.public_reviews; v_profile plp_domain.profiles;
  v_review_id text; v_status text; v_now double precision;
  v_role_label text; v_security_reason text; v_result jsonb;
  v_affected text[]; v_source_status text; v_count bigint;
BEGIN
  IF p_admin_token IS NULL OR p_operation IS NULL OR jsonb_typeof(p_args)<>'object'
    OR p_args->>'adminToken' IS DISTINCT FROM p_admin_token THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Invalid public review admin request.';
  END IF;
  v_session:=public.plp_admin_session_v1(p_admin_token);
  IF v_session IS NULL THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='ADMIN_SESSION_INVALID'; END IF;
  IF v_session#>>'{access,role}'<>'superadmin'
    AND NOT (coalesce(v_session#>'{access,permissions}','[]'::jsonb) ? 'review_approval') THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='ADMIN_RBAC_FORBIDDEN';
  END IF;
  IF p_operation IN ('listPublicReviews','pendingPublicReviewCount') THEN
    IF p_args-'adminToken'<>'{}'::jsonb THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Invalid public review admin request.'; END IF;
    IF p_operation='pendingPublicReviewCount' THEN
      SELECT count(*) INTO v_count FROM plp_domain.public_reviews review
      LEFT JOIN plp_domain.profiles profile ON profile.clerk_user_id=review.clerk_user_id
      WHERE plp_app.public_review_admin_status_v1(review,profile.moderation_status)='pending';
      RETURN to_jsonb(v_count);
    END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      '_id',review.convex_id,'id',review.convex_id,'reviewId',review.convex_id,
      'displayName',review.display_name,'username',review.public_tag,'publicTag',review.public_tag,
      'avatarUrl',CASE WHEN review.avatar_url ~* '^https://[^[:space:]<>"'']+$' THEN review.avatar_url
        WHEN profile.avatar ~* '^https://[^[:space:]<>"'']+$' THEN profile.avatar ELSE NULL END,
      'roleLabel',review.role_label,'reviewText',review.review_text,'consentPublic',review.consent_public,
      'status',plp_app.public_review_admin_status_v1(review,profile.moderation_status),
      'adminStatus',plp_app.public_review_admin_status_v1(review,profile.moderation_status),
      'isVisible',review.is_visible IS TRUE,'active',review.active IS DISTINCT FROM false,
      'securityFlagged',review.security_flagged IS TRUE OR
        plp_app.public_review_security_reason_v1(review.display_name,review.public_tag,
          review.role_label,review.review_text) IS NOT NULL,
      'securityReason',coalesce(review.security_reason,
        plp_app.public_review_security_reason_v1(review.display_name,review.public_tag,review.role_label,review.review_text)),
      'rejectedReason',review.rejected_reason,'blockedReason',review.blocked_reason,
      'createdAt',review.created_at_ms,'updatedAt',review.updated_at_ms,
      'moderatedAt',review.moderated_at_ms,'approvedAt',review.approved_at_ms,
      'rejectedAt',review.rejected_at_ms,'blockedAt',review.blocked_at_ms
    ) ORDER BY review.updated_at_ms DESC,review.convex_id), '[]'::jsonb) INTO v_result
    FROM plp_domain.public_reviews review
    LEFT JOIN plp_domain.profiles profile ON profile.clerk_user_id=review.clerk_user_id;
    RETURN v_result;
  END IF;

  v_review_id:=p_args->>'reviewId';
  IF v_review_id IS NULL OR length(v_review_id) NOT BETWEEN 1 AND 128
    OR p_args?'clerkUserId' THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Invalid public review admin request.'; END IF;
  SELECT * INTO v_review FROM plp_domain.public_reviews
    WHERE convex_id=v_review_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Review tidak ditemukan.'; END IF;
  SELECT * INTO v_profile FROM plp_domain.profiles
    WHERE clerk_user_id=v_review.clerk_user_id ORDER BY created_at_ms,convex_id LIMIT 1;
  v_now:=date_part('epoch',clock_timestamp())*1000;

  IF p_operation='setPublicReviewStatus' THEN
    v_status:=p_args->>'status';
    IF v_status NOT IN ('pending','approved','rejected','security_flagged') OR p_args-'adminToken'-'reviewId'-'status'<>'{}'::jsonb THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Invalid public review status.';
    END IF;
    IF plp_app.public_review_admin_status_v1(v_review,v_profile.moderation_status)='blocked' THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='public_review_user_blocked';
    END IF;
    v_security_reason:=coalesce(v_review.security_reason,plp_app.public_review_security_reason_v1(
      v_review.display_name,v_review.public_tag,v_review.role_label,v_review.review_text));
    IF v_status='approved' AND (v_review.security_flagged IS TRUE OR v_security_reason IS NOT NULL) THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='public_review_security_flagged';
    END IF;
    IF v_status='pending' AND (v_review.security_flagged IS TRUE OR v_security_reason IS NOT NULL) THEN
      v_status:='security_flagged';
    END IF;
    UPDATE plp_domain.public_reviews SET
      status=v_status,is_visible=(v_status='approved'),active=(v_status='approved'),
      security_flagged=(v_status='security_flagged'),
      security_reason=CASE WHEN v_status='security_flagged' THEN coalesce(v_security_reason,'suspicious text') ELSE NULL END,
      approved_at_ms=CASE WHEN v_status='approved' THEN v_now ELSE NULL END,
      rejected_at_ms=CASE WHEN v_status='rejected' THEN v_now ELSE NULL END,
      blocked_at_ms=NULL,moderated_at_ms=v_now,
      moderated_by=coalesce(nullif(v_session#>>'{admin,label}',''),'admin'),
      rejected_reason=CASE WHEN v_status='rejected' THEN coalesce(v_review.rejected_reason,'Rejected by moderation.') ELSE NULL END,
      blocked_reason=NULL,updated_at_ms=v_now,
      source_payload=(v_review.source_payload-'approvedAt'-'rejectedAt'-'blockedAt'-'blockedReason'-'rejectedReason'
        -'securityReason'-'moderatedAt'-'moderatedBy')||jsonb_build_object(
          'status',v_status,'isVisible',v_status='approved','active',v_status='approved',
          'securityFlagged',v_status='security_flagged','updatedAt',v_now,
          'moderatedAt',v_now,'moderatedBy',coalesce(nullif(v_session#>>'{admin,label}',''),'admin'))
        ||CASE WHEN v_status='approved' THEN jsonb_build_object('approvedAt',v_now)
          WHEN v_status='rejected' THEN jsonb_build_object('rejectedAt',v_now,'rejectedReason',coalesce(v_review.rejected_reason,'Rejected by moderation.'))
          WHEN v_status='security_flagged' THEN jsonb_build_object('securityReason',coalesce(v_security_reason,'suspicious text'))
          ELSE '{}'::jsonb END
    WHERE convex_id=v_review_id;
    RETURN jsonb_build_object('ok',true,'id',v_review_id,'reviewId',v_review_id,
      'status',v_status,'adminStatus',v_status);
  ELSIF p_operation='setPublicReviewVisibility' THEN
    IF jsonb_typeof(p_args->'isVisible') IS DISTINCT FROM 'boolean'
      OR p_args-'adminToken'-'reviewId'-'isVisible'<>'{}'::jsonb THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Invalid public review visibility.';
    END IF;
    IF (p_args->>'isVisible')::boolean AND (
      plp_app.public_review_admin_status_v1(v_review,v_profile.moderation_status)<>'approved'
      OR v_review.security_flagged IS TRUE OR plp_app.public_review_security_reason_v1(
        v_review.display_name,v_review.public_tag,v_review.role_label,v_review.review_text) IS NOT NULL
    ) THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='public_review_not_eligible'; END IF;
    UPDATE plp_domain.public_reviews SET is_visible=(p_args->>'isVisible')::boolean,
      active=(p_args->>'isVisible')::boolean,updated_at_ms=v_now,
      source_payload=(v_review.source_payload||jsonb_build_object(
        'isVisible',(p_args->>'isVisible')::boolean,'active',(p_args->>'isVisible')::boolean,'updatedAt',v_now))
      WHERE convex_id=v_review_id;
    RETURN jsonb_build_object('ok',true,'id',v_review_id,'reviewId',v_review_id,'isVisible',(p_args->>'isVisible')::boolean);
  ELSIF p_operation='setPublicReviewRoleLabel' THEN
    v_role_label:=plp_app.clean_public_review_text_v1(p_args->>'roleLabel',40);
    IF p_args-'adminToken'-'reviewId'-'roleLabel'<>'{}'::jsonb OR v_role_label NOT IN (
      'MEMBER PLP','ADMIN PLP','ADMIN TURNAMEN','ROAMER RUMAHAN','JUNGLER SHIFT MALAM',
      'EXP LANE PULANG KERJA','GOLD LANE CICILAN','MIDLANER NGOPI','HYPER SETELAH ANAK TIDUR',
      'TANKER KELUARGA','MAGE WARUNG KOPI','MARKSMAN WEEKEND','SHOTCALLER SANTAI',
      'DRAFT PICK BAPAK','PUSH RANK MALAM','SPARRING REGULER','KOMENTATOR WAR',
      'PENJAGA BASE','ANTI TOXIC CLUB','MABAR AFTER WORK','Member PLP','Captain Team',
      'Admin Turnamen','Roamer Rumahan','Jungler Pulang Kerja','Admin PLP'
    ) THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='public_review_role_invalid'; END IF;
    v_security_reason:=plp_app.public_review_security_reason_v1(
      v_review.display_name,v_review.public_tag,v_role_label,v_review.review_text);
    IF v_security_reason IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='public_review_security_flagged'; END IF;
    UPDATE plp_domain.public_reviews SET role_label=v_role_label,updated_at_ms=v_now,
      source_payload=(v_review.source_payload||jsonb_build_object('roleLabel',v_role_label,'updatedAt',v_now))
      WHERE convex_id=v_review_id;
    RETURN jsonb_build_object('ok',true,'id',v_review_id,'reviewId',v_review_id,'roleLabel',v_role_label);
  ELSIF p_operation='setPublicReviewerModerationStatus' THEN
    IF p_args-'adminToken'-'reviewId'-'moderationStatus'<>'{}'::jsonb
      OR p_args->>'moderationStatus' NOT IN ('normal','security_review','blocked') THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Invalid reviewer moderation status.';
    END IF;
    IF v_profile.convex_id IS NOT NULL THEN
      UPDATE plp_domain.profiles SET moderation_status=p_args->>'moderationStatus',updated_at_ms=v_now,
        last_security_flag_at_ms=CASE WHEN p_args->>'moderationStatus'='normal'
          THEN last_security_flag_at_ms ELSE v_now END
        WHERE convex_id=v_profile.convex_id;
    END IF;
    IF p_args->>'moderationStatus'='blocked' THEN
      UPDATE plp_domain.public_reviews SET status='blocked',is_visible=false,active=false,
        approved_at_ms=NULL,rejected_at_ms=NULL,blocked_at_ms=v_now,
        blocked_reason=coalesce(blocked_reason,'Blocked by moderation.'),rejected_reason=NULL,
        moderated_at_ms=v_now,moderated_by=coalesce(nullif(v_session#>>'{admin,label}',''),'admin'),
        updated_at_ms=v_now,
        source_payload=(source_payload-'approvedAt'-'rejectedAt'-'rejectedReason')||jsonb_build_object(
          'status','blocked','isVisible',false,'active',false,'blockedAt',v_now,
          'blockedReason',coalesce(blocked_reason,'Blocked by moderation.'),'moderatedAt',v_now,
          'moderatedBy',coalesce(nullif(v_session#>>'{admin,label}',''),'admin'),'updatedAt',v_now)
        WHERE clerk_user_id=v_review.clerk_user_id;
    ELSIF p_args->>'moderationStatus'='normal' THEN
      UPDATE plp_domain.public_reviews SET status='pending',is_visible=false,active=false,
        approved_at_ms=NULL,rejected_at_ms=NULL,blocked_at_ms=NULL,blocked_reason=NULL,
        rejected_reason=NULL,moderated_at_ms=v_now,
        moderated_by=coalesce(nullif(v_session#>>'{admin,label}',''),'admin'),updated_at_ms=v_now,
        source_payload=(source_payload-'approvedAt'-'rejectedAt'-'blockedAt'-'blockedReason'-'rejectedReason')
          ||jsonb_build_object('status','pending','isVisible',false,'active',false,
            'moderatedAt',v_now,'moderatedBy',coalesce(nullif(v_session#>>'{admin,label}',''),'admin'),
            'updatedAt',v_now)
        WHERE clerk_user_id=v_review.clerk_user_id AND status='blocked';
    END IF;
    SELECT array_agg(convex_id ORDER BY convex_id) INTO v_affected
      FROM plp_domain.public_reviews WHERE clerk_user_id=v_review.clerk_user_id
        AND ((p_args->>'moderationStatus'='blocked' AND status='blocked')
          OR (p_args->>'moderationStatus'='normal' AND status='pending'));
    SELECT * INTO v_review FROM plp_domain.public_reviews WHERE convex_id=v_review_id;
    v_source_status:=plp_app.public_review_admin_status_v1(v_review,p_args->>'moderationStatus');
    RETURN jsonb_build_object('ok',true,'id',v_review_id,'reviewId',v_review_id,
      'sourceReviewId',v_review_id,'moderationStatus',p_args->>'moderationStatus',
      'blockedUser',p_args->>'moderationStatus'='blocked','affectedReviewIds',coalesce(to_jsonb(v_affected),'[]'::jsonb),
      'adminStatus',v_source_status);
  END IF;
  RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Unsupported public review operation.';
END
$function$;

REVOKE ALL ON FUNCTION plp_app.clean_public_review_text_v1(text,integer),
  plp_app.public_review_security_reason_v1(text,text,text,text),
  plp_app.public_review_admin_status_v1(plp_domain.public_reviews,text),
  plp_app.public_review_is_eligible_v1(plp_domain.public_reviews,text),
  plp_app.sync_public_review_v1(text),plp_app.sync_public_review_changes_v1(),
  plp_app.sync_profile_public_reviews_v1()
  FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.plp_submit_public_review_v1(jsonb),
  public.plp_public_reviews_admin_v1(text,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.plp_submit_public_review_v1(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.plp_public_reviews_admin_v1(text,text,jsonb) TO service_role;

DO $publication$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='plp_public_reviews_v1') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.plp_public_reviews_v1;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='plp_public_reviews_signal_v1') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.plp_public_reviews_signal_v1;
  END IF;
END $publication$;

DO $verify$
BEGIN
  IF has_table_privilege('anon','plp_domain.public_reviews','SELECT')
    OR has_table_privilege('authenticated','plp_domain.public_reviews','SELECT')
    OR has_table_privilege('authenticated','plp_domain.public_reviews','UPDATE')
    OR has_table_privilege('anon','public.plp_public_reviews_signal_v1','INSERT')
    OR has_table_privilege('authenticated','public.plp_public_reviews_signal_v1','UPDATE')
    OR has_table_privilege('anon','public.plp_public_reviews_v1','INSERT') THEN
    RAISE EXCEPTION 'Unsafe public review privileges';
  END IF;
  IF (SELECT count(*) FROM public.plp_public_reviews_v1)<72 THEN
    RAISE EXCEPTION 'Initial public review projection changed unexpectedly';
  END IF;
  IF NOT has_function_privilege('authenticated','public.plp_submit_public_review_v1(jsonb)','EXECUTE')
    OR has_function_privilege('anon','public.plp_submit_public_review_v1(jsonb)','EXECUTE')
    OR has_function_privilege('authenticated','public.plp_public_reviews_admin_v1(text,text,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'Public review RPC grants are unsafe';
  END IF;
END $verify$;

COMMIT;
