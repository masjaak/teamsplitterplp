-- Type the imported member-link collections without changing the immutable source copy.
BEGIN;

CREATE TABLE plp_domain.member_database_rows (
  convex_id text PRIMARY KEY,
  import_id text NOT NULL,
  row_number bigint NOT NULL,
  display_name text,
  plp_username text,
  mlbb_nickname text,
  mlbb_id text,
  role text,
  main_hero text,
  age_range text,
  rank text,
  rank_stars double precision,
  city text,
  province text,
  email text,
  phone text,
  status text NOT NULL,
  matched_clerk_user_id text,
  matched_profile_id text REFERENCES plp_domain.profiles(convex_id),
  duplicate_key text,
  raw_row text NOT NULL,
  normalized_search_text text NOT NULL,
  canonical_member_database_row_id text REFERENCES plp_domain.member_database_rows(convex_id),
  duplicate_resolved_at_ms double precision,
  duplicate_resolved_by text,
  duplicate_resolution_note text,
  note text,
  created_at_ms double precision NOT NULL,
  updated_at_ms double precision NOT NULL,
  source_run_id uuid,
  source_payload jsonb NOT NULL,
  email_key text GENERATED ALWAYS AS (
    CASE WHEN email IS NULL THEN NULL
      ELSE pg_catalog.lower(normalize(pg_catalog.btrim(email), NFKC)) END
  ) STORED,
  mlbb_id_key text GENERATED ALWAYS AS (
    NULLIF((pg_catalog.regexp_match(coalesce(mlbb_id,''),'[0-9]+'))[1],'')
  ) STORED
);

CREATE INDEX member_database_rows_status_idx ON plp_domain.member_database_rows(status,created_at_ms DESC);
CREATE INDEX member_database_rows_email_key_idx ON plp_domain.member_database_rows(email_key);
CREATE INDEX member_database_rows_plp_username_idx ON plp_domain.member_database_rows(plp_username);
CREATE INDEX member_database_rows_mlbb_id_key_idx ON plp_domain.member_database_rows(mlbb_id_key);
CREATE INDEX member_database_rows_matched_clerk_user_idx ON plp_domain.member_database_rows(matched_clerk_user_id);
CREATE INDEX member_database_rows_duplicate_key_idx ON plp_domain.member_database_rows(duplicate_key);

CREATE TABLE plp_domain.member_claims (
  convex_id text PRIMARY KEY,
  member_database_row_id text NOT NULL REFERENCES plp_domain.member_database_rows(convex_id),
  clerk_user_id text NOT NULL,
  profile_id text,
  status text NOT NULL CHECK (status IN ('pending','approved','rejected','auto_approved')),
  match_reason text NOT NULL CHECK (match_reason IN ('email','mlbbId','username','nickname','manual')),
  confidence text,
  note text,
  admin_note text,
  requester_name text,
  requester_email_masked text,
  requested_at_ms double precision NOT NULL,
  reviewed_at_ms double precision,
  reviewed_by text,
  created_at_ms double precision NOT NULL,
  updated_at_ms double precision NOT NULL,
  source_run_id uuid,
  source_payload jsonb NOT NULL
);
CREATE INDEX member_claims_clerk_status_requested_idx
  ON plp_domain.member_claims(clerk_user_id,status,requested_at_ms);
CREATE INDEX member_claims_row_status_idx
  ON plp_domain.member_claims(member_database_row_id,status);
CREATE INDEX member_claims_status_requested_idx
  ON plp_domain.member_claims(status,requested_at_ms DESC);

CREATE TABLE plp_domain.member_database_audit_logs (
  convex_id text PRIMARY KEY,
  action text NOT NULL,
  actor_label text,
  actor_clerk_user_id text,
  member_database_row_id text,
  import_id text,
  claim_id text,
  before_payload text,
  after_payload text,
  metadata text,
  created_at_ms double precision NOT NULL,
  source_run_id uuid,
  source_payload jsonb NOT NULL
);
CREATE INDEX member_database_audit_created_idx
  ON plp_domain.member_database_audit_logs(created_at_ms DESC);
CREATE INDEX member_database_audit_row_created_idx
  ON plp_domain.member_database_audit_logs(member_database_row_id,created_at_ms DESC);

CREATE TABLE public.plp_member_link_self_v1 (
  clerk_user_id text PRIMARY KEY,
  version bigint NOT NULL DEFAULT 1,
  updated_at_ms double precision NOT NULL
);
ALTER TABLE public.plp_member_link_self_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plp_member_link_self_v1 FORCE ROW LEVEL SECURITY;
CREATE POLICY plp_member_link_self_owner_read
  ON public.plp_member_link_self_v1 FOR SELECT TO authenticated
  USING (clerk_user_id=(SELECT auth.jwt()->>'sub'));
REVOKE ALL ON public.plp_member_link_self_v1 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.plp_member_link_self_v1 TO authenticated;

ALTER TABLE plp_domain.member_database_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.member_database_rows FORCE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.member_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.member_claims FORCE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.member_database_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE plp_domain.member_database_audit_logs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON plp_domain.member_database_rows,plp_domain.member_claims,
  plp_domain.member_database_audit_logs FROM PUBLIC,anon,authenticated,service_role;

DO $preflight$
BEGIN
  IF (SELECT count(*) FROM plp_runtime.compat_documents WHERE collection_name='memberDatabaseRows') <> 582
     OR (SELECT count(*) FROM plp_runtime.compat_documents WHERE collection_name='memberClaims') <> 3
     OR EXISTS (
       SELECT 1 FROM plp_runtime.compat_documents
       WHERE collection_name='memberDatabaseRows'
         AND (jsonb_typeof(payload->'importId') IS DISTINCT FROM 'string'
           OR jsonb_typeof(payload->'rowNumber') IS DISTINCT FROM 'number'
           OR jsonb_typeof(payload->'status') IS DISTINCT FROM 'string'
           OR jsonb_typeof(payload->'rawRow') IS DISTINCT FROM 'string'
           OR jsonb_typeof(payload->'normalizedSearchText') IS DISTINCT FROM 'string'
           OR payload->>'status' NOT IN ('unclaimed','claimed','needs_review','duplicate','inactive'))
     ) OR EXISTS (
       SELECT 1 FROM plp_runtime.compat_documents row_doc
       WHERE row_doc.collection_name='memberDatabaseRows'
         AND NOT EXISTS (SELECT 1 FROM plp_runtime.compat_documents import_doc
           WHERE import_doc.collection_name='memberImports'
             AND import_doc.convex_id=row_doc.payload->>'importId')
     ) OR EXISTS (
       SELECT 1 FROM plp_runtime.compat_documents claim
       WHERE claim.collection_name='memberClaims'
         AND (jsonb_typeof(claim.payload->'memberDatabaseRowId') IS DISTINCT FROM 'string'
           OR jsonb_typeof(claim.payload->'clerkUserId') IS DISTINCT FROM 'string'
           OR claim.payload->>'status' NOT IN ('pending','approved','rejected','auto_approved')
           OR claim.payload->>'matchReason' NOT IN ('email','mlbbId','username','nickname','manual')
           OR NOT EXISTS (
             SELECT 1 FROM plp_runtime.compat_documents row_doc
             WHERE row_doc.collection_name='memberDatabaseRows'
               AND row_doc.convex_id=claim.payload->>'memberDatabaseRowId'
           ))
     ) THEN
    RAISE EXCEPTION 'Member-link source snapshot preflight failed';
  END IF;
  IF (SELECT count(*) FROM plp_domain.member_database_rows) <> 0
     OR (SELECT count(*) FROM plp_domain.member_claims) <> 0
     OR (SELECT count(*) FROM plp_domain.member_database_audit_logs) <> 0 THEN
    RAISE EXCEPTION 'Member-link target already contains rows; refusing overwrite';
  END IF;
  IF EXISTS (
    SELECT 1 FROM plp_runtime.compat_documents row_doc
    WHERE row_doc.collection_name='memberDatabaseRows'
      AND row_doc.payload->>'matchedProfileId' IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM plp_domain.profiles p WHERE p.convex_id=row_doc.payload->>'matchedProfileId')
  ) THEN RAISE EXCEPTION 'Member rows contain an unresolved profile reference'; END IF;
END $preflight$;

INSERT INTO plp_domain.member_database_rows(
  convex_id,import_id,row_number,display_name,plp_username,mlbb_nickname,mlbb_id,role,
  main_hero,age_range,rank,rank_stars,city,province,email,phone,status,
  matched_clerk_user_id,matched_profile_id,duplicate_key,raw_row,normalized_search_text,
  canonical_member_database_row_id,duplicate_resolved_at_ms,duplicate_resolved_by,
  duplicate_resolution_note,note,created_at_ms,updated_at_ms,source_run_id,source_payload
)
SELECT convex_id,payload->>'importId',(payload->>'rowNumber')::numeric::bigint,
  payload->>'displayName',payload->>'plpUsername',payload->>'mlbbNickname',payload->>'mlbbId',
  payload->>'role',payload->>'mainHero',payload->>'ageRange',
  payload->>'rank',
  CASE WHEN jsonb_typeof(payload->'rankStars')='number' THEN (payload->>'rankStars')::double precision END,
  payload->>'city',payload->>'province',payload->>'email',payload->>'phone',payload->>'status',
  payload->>'matchedClerkUserId',payload->>'matchedProfileId',payload->>'duplicateKey',
  payload->>'rawRow',payload->>'normalizedSearchText',payload->>'canonicalMemberDatabaseRowId',
  CASE WHEN jsonb_typeof(payload->'duplicateResolvedAt')='number' THEN (payload->>'duplicateResolvedAt')::double precision END,
  payload->>'duplicateResolvedBy',payload->>'duplicateResolutionNote',payload->>'note',
  (payload->>'createdAt')::double precision,(payload->>'updatedAt')::double precision,
  source_run_id,payload
FROM plp_runtime.compat_documents WHERE collection_name='memberDatabaseRows';

INSERT INTO plp_domain.member_claims(
  convex_id,member_database_row_id,clerk_user_id,profile_id,status,match_reason,confidence,
  note,admin_note,requester_name,requester_email_masked,requested_at_ms,reviewed_at_ms,
  reviewed_by,created_at_ms,updated_at_ms,source_run_id,source_payload
)
SELECT convex_id,payload->>'memberDatabaseRowId',payload->>'clerkUserId',payload->>'profileId',
  payload->>'status',payload->>'matchReason',payload->>'confidence',payload->>'note',
  payload->>'adminNote',payload->>'requesterName',payload->>'requesterEmailMasked',
  (payload->>'requestedAt')::double precision,
  CASE WHEN jsonb_typeof(payload->'reviewedAt')='number' THEN (payload->>'reviewedAt')::double precision END,
  payload->>'reviewedBy',(payload->>'createdAt')::double precision,
  (payload->>'updatedAt')::double precision,source_run_id,payload
FROM plp_runtime.compat_documents WHERE collection_name='memberClaims';

INSERT INTO plp_domain.member_database_audit_logs(
  convex_id,action,actor_label,actor_clerk_user_id,member_database_row_id,import_id,claim_id,
  before_payload,after_payload,metadata,created_at_ms,source_run_id,source_payload
)
SELECT convex_id,payload->>'action',payload->>'actorLabel',payload->>'actorClerkUserId',
  payload->>'memberDatabaseRowId',payload->>'importId',payload->>'claimId',payload->>'before',
  payload->>'after',payload->>'metadata',(payload->>'createdAt')::double precision,
  source_run_id,payload
FROM plp_runtime.compat_documents WHERE collection_name='memberDatabaseAuditLogs';

CREATE OR REPLACE FUNCTION plp_app.member_database_row_member_safe_v1(
  p_row plp_domain.member_database_rows
) RETURNS jsonb
LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path = '' AS $function$
  SELECT jsonb_build_object(
    '_id',(p_row).convex_id,
    'displayName',(p_row).display_name,
    'plpUsername',(p_row).plp_username,
    'mlbbNickname',(p_row).mlbb_nickname,
    'mlbbId',(p_row).mlbb_id,
    'role',(p_row).role,
    'rank',(p_row).rank,
    'emailMasked',CASE
      WHEN (p_row).email IS NULL OR pg_catalog.strpos((p_row).email,'@') < 2 THEN NULL
      ELSE pg_catalog.left((p_row).email,1) || '***' || pg_catalog.substr((p_row).email,pg_catalog.strpos((p_row).email,'@'))
    END,
    'status',(p_row).status
  )
$function$;
REVOKE ALL ON FUNCTION plp_app.member_database_row_member_safe_v1(plp_domain.member_database_rows)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION plp_app.signal_member_link_self_v1()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  v_user_id text := coalesce(to_jsonb(NEW)->>'clerk_user_id',to_jsonb(NEW)->>'matched_clerk_user_id');
  v_now double precision := pg_catalog.date_part('epoch',pg_catalog.clock_timestamp())*1000;
BEGIN
  IF v_user_id IS NOT NULL THEN
    INSERT INTO public.plp_member_link_self_v1(clerk_user_id,version,updated_at_ms)
      VALUES(v_user_id,1,v_now)
    ON CONFLICT (clerk_user_id) DO UPDATE
      SET version=public.plp_member_link_self_v1.version+1,updated_at_ms=excluded.updated_at_ms;
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION plp_app.signal_member_link_self_v1() FROM PUBLIC,anon,authenticated,service_role;

CREATE TRIGGER member_claims_self_signal
AFTER INSERT OR UPDATE OF status ON plp_domain.member_claims
FOR EACH ROW EXECUTE FUNCTION plp_app.signal_member_link_self_v1();
CREATE TRIGGER member_rows_self_signal
AFTER UPDATE OF matched_clerk_user_id ON plp_domain.member_database_rows
FOR EACH ROW WHEN (OLD.matched_clerk_user_id IS DISTINCT FROM NEW.matched_clerk_user_id)
EXECUTE FUNCTION plp_app.signal_member_link_self_v1();

DO $publication$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='plp_member_link_self_v1'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.plp_member_link_self_v1;
  END IF;
END $publication$;

CREATE OR REPLACE FUNCTION plp_app.member_link_status_internal_v1()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  v_user_id text := NULLIF(auth.jwt()->>'sub','');
  v_email_key text := CASE WHEN NULLIF(auth.jwt()->>'email','') IS NULL THEN NULL
    ELSE pg_catalog.lower(normalize(pg_catalog.btrim(auth.jwt()->>'email'),NFKC)) END;
  v_username text := NULLIF(pg_catalog.btrim(auth.jwt()->>'username'),'');
  v_profile plp_domain.profiles%ROWTYPE;
  v_row plp_domain.member_database_rows%ROWTYPE;
  v_claim plp_domain.member_claims%ROWTYPE;
  v_candidate plp_domain.member_database_rows%ROWTYPE;
  v_candidates jsonb := '[]'::jsonb;
  v_candidate_count integer := 0;
  v_strong_count integer := 0;
  v_strong_row plp_domain.member_database_rows%ROWTYPE;
  v_match_reason text;
  v_profile_mlbb_key text;
  v_has_rejected boolean;
BEGIN
  IF v_user_id IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='authenticated member session required';
  END IF;

  SELECT * INTO v_profile FROM plp_domain.profiles WHERE clerk_user_id=v_user_id;
  SELECT * INTO v_row FROM plp_domain.member_database_rows
  WHERE matched_clerk_user_id=v_user_id ORDER BY convex_id LIMIT 1;
  IF FOUND THEN
    RETURN jsonb_build_object('state','already_linked','linkedRow',plp_app.member_database_row_member_safe_v1(v_row));
  END IF;

  SELECT * INTO v_claim FROM plp_domain.member_claims
  WHERE clerk_user_id=v_user_id AND status='pending'
  ORDER BY requested_at_ms,convex_id LIMIT 1;
  IF FOUND THEN
    SELECT * INTO v_row FROM plp_domain.member_database_rows WHERE convex_id=v_claim.member_database_row_id;
    RETURN jsonb_build_object('state','pending_claim',
      'claimedRow',CASE WHEN FOUND THEN plp_app.member_database_row_member_safe_v1(v_row) ELSE NULL END,
      'matchReason',v_claim.match_reason);
  END IF;
  SELECT EXISTS(SELECT 1 FROM plp_domain.member_claims
    WHERE clerk_user_id=v_user_id AND status='rejected') INTO v_has_rejected;

  v_profile_mlbb_key := NULLIF((pg_catalog.regexp_match(coalesce(v_profile.mobile_legend_id,''),'[0-9]+'))[1],'');
  FOR v_candidate IN
    WITH matches(convex_id) AS (
      (SELECT convex_id FROM plp_domain.member_database_rows
        WHERE v_email_key IS NOT NULL AND email_key=v_email_key ORDER BY convex_id LIMIT 10)
      UNION
      (SELECT convex_id FROM plp_domain.member_database_rows
        WHERE v_username IS NOT NULL AND plp_username=v_username ORDER BY convex_id LIMIT 10)
      UNION
      (SELECT convex_id FROM plp_domain.member_database_rows
        WHERE v_profile_mlbb_key IS NOT NULL AND mlbb_id_key=v_profile_mlbb_key ORDER BY convex_id LIMIT 10)
      UNION
      (SELECT convex_id FROM plp_domain.member_database_rows
        WHERE NULLIF(pg_catalog.btrim(coalesce(v_profile.mobile_legend_id,'')),'') IS NOT NULL
          AND mlbb_id=pg_catalog.btrim(v_profile.mobile_legend_id) ORDER BY convex_id LIMIT 10)
    )
    SELECT row_data.* FROM plp_domain.member_database_rows row_data
    JOIN matches ON matches.convex_id=row_data.convex_id
    WHERE row_data.matched_clerk_user_id IS NULL OR row_data.matched_clerk_user_id=v_user_id
    ORDER BY row_data.convex_id LIMIT 30
  LOOP
    v_candidate_count := v_candidate_count + 1;
    v_candidates := v_candidates || jsonb_build_array(plp_app.member_database_row_member_safe_v1(v_candidate));
    v_match_reason := NULL;
    IF v_profile_mlbb_key IS NOT NULL AND v_candidate.mlbb_id_key=v_profile_mlbb_key THEN
      v_match_reason := 'mlbbId';
    ELSIF v_email_key IS NOT NULL AND v_candidate.email_key=v_email_key THEN
      v_match_reason := 'email';
    END IF;
    IF v_match_reason IS NOT NULL
       AND v_candidate.status NOT IN ('duplicate','inactive','needs_review')
       AND (v_candidate.status<>'claimed' OR v_candidate.matched_clerk_user_id=v_user_id) THEN
      v_strong_count := v_strong_count + 1;
      v_strong_row := v_candidate;
    END IF;
  END LOOP;

  IF v_strong_count=1 THEN
    IF v_profile_mlbb_key IS NOT NULL AND v_strong_row.mlbb_id_key=v_profile_mlbb_key THEN
      v_match_reason := 'mlbbId';
    ELSE
      v_match_reason := 'email';
    END IF;
    RETURN jsonb_build_object('state','auto_link_available',
      'autoLinkRow',plp_app.member_database_row_member_safe_v1(v_strong_row),
      'matchReason',v_match_reason,'confidence','strong');
  END IF;
  IF v_candidate_count>0 THEN
    RETURN jsonb_build_object('state','claim_candidates','candidates',v_candidates);
  END IF;
  IF v_has_rejected THEN RETURN jsonb_build_object('state','claim_rejected'); END IF;
  RETURN jsonb_build_object('state','manual_profile');
END
$function$;

CREATE OR REPLACE FUNCTION plp_app.link_member_row_internal_v1(p_row_id text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  v_user_id text := NULLIF(auth.jwt()->>'sub','');
  v_email_key text := CASE WHEN NULLIF(auth.jwt()->>'email','') IS NULL THEN NULL
    ELSE pg_catalog.lower(normalize(pg_catalog.btrim(auth.jwt()->>'email'),NFKC)) END;
  v_profile plp_domain.profiles%ROWTYPE;
  v_row plp_domain.member_database_rows%ROWTYPE;
  v_reason text;
  v_profile_mlbb_key text;
  v_match_count integer;
  v_now double precision := pg_catalog.date_part('epoch',pg_catalog.clock_timestamp())*1000;
  v_nickname text;
  v_role text;
  v_rank text;
BEGIN
  IF v_user_id IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='authenticated member session required';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('member-link:'||v_user_id,0));
  SELECT * INTO v_row FROM plp_domain.member_database_rows WHERE convex_id=p_row_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='member_row_not_found'; END IF;
  IF v_row.matched_clerk_user_id IS NOT NULL AND v_row.matched_clerk_user_id<>v_user_id THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='member_row_already_claimed';
  END IF;
  IF v_row.status IN ('duplicate','inactive','needs_review') THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='member_row_not_linkable';
  END IF;
  SELECT * INTO v_profile FROM plp_domain.profiles WHERE clerk_user_id=v_user_id;
  v_profile_mlbb_key := NULLIF((pg_catalog.regexp_match(coalesce(v_profile.mobile_legend_id,''),'[0-9]+'))[1],'');
  IF v_profile_mlbb_key IS NOT NULL AND v_row.mlbb_id_key=v_profile_mlbb_key THEN
    v_reason := 'mlbbId';
  ELSIF v_email_key IS NOT NULL AND v_row.email_key=v_email_key THEN
    v_reason := 'email';
  ELSE
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='member_match_not_strong_enough';
  END IF;
  SELECT count(*) INTO v_match_count
  FROM plp_domain.member_database_rows candidate
  WHERE (candidate.matched_clerk_user_id IS NULL OR candidate.matched_clerk_user_id=v_user_id)
    AND candidate.status NOT IN ('duplicate','inactive','needs_review')
    AND ((v_reason='mlbbId' AND v_profile_mlbb_key IS NOT NULL AND candidate.mlbb_id_key=v_profile_mlbb_key)
      OR (v_reason='email' AND v_email_key IS NOT NULL AND candidate.email_key=v_email_key));
  IF v_match_count<>1 THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='member_match_not_unique';
  END IF;

  UPDATE plp_domain.member_database_rows SET status='claimed',matched_clerk_user_id=v_user_id,
    matched_profile_id=NULLIF(v_profile.convex_id,''),updated_at_ms=v_now
  WHERE convex_id=p_row_id;

  v_nickname := coalesce(NULLIF(pg_catalog.btrim(v_row.mlbb_nickname),''),NULLIF(pg_catalog.btrim(v_row.plp_username),''));
  v_role := CASE
    WHEN lower(coalesce(v_row.role,'')) ~ '(^|[^a-z])(exp|explane|explaner|offlane|fighter)' THEN 'EXP'
    WHEN lower(coalesce(v_row.role,'')) ~ '(^|[^a-z])(mid|midlane|mage)' THEN 'Mid'
    WHEN lower(coalesce(v_row.role,'')) ~ '(^|[^a-z])(jungle|jungler|jgl|hunter)' THEN 'Jungle'
    WHEN lower(coalesce(v_row.role,'')) ~ '(^|[^a-z])(gold|goldlane|marksman|mm|adc)' THEN 'Gold'
    WHEN lower(coalesce(v_row.role,'')) ~ '(^|[^a-z])(roam|roamer|support|tank|sup)' THEN 'Roam'
  END;
  v_rank := CASE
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

  IF FOUND AND v_profile.convex_id IS NOT NULL THEN
    UPDATE plp_domain.profiles SET
      whatsapp_name=coalesce(NULLIF(pg_catalog.btrim(whatsapp_name),''),NULLIF(pg_catalog.btrim(v_row.display_name),'')),
      ingame_nickname=coalesce(NULLIF(pg_catalog.btrim(ingame_nickname),''),lower(v_nickname)),
      ingame_nickname_display=coalesce(NULLIF(pg_catalog.btrim(ingame_nickname_display),''),v_nickname),
      mobile_legend_id=coalesce(NULLIF(pg_catalog.btrim(mobile_legend_id),''),NULLIF(pg_catalog.btrim(v_row.mlbb_id),'')),
      mlbb_id=coalesce(NULLIF(pg_catalog.btrim(mlbb_id),''),NULLIF(pg_catalog.btrim(v_row.mlbb_id),'')),
      main_role=coalesce(NULLIF(pg_catalog.btrim(main_role),''),v_role),
      current_rank=coalesce(NULLIF(pg_catalog.btrim(current_rank),''),v_rank),
      updated_at_ms=v_now
    WHERE convex_id=v_profile.convex_id;
    UPDATE public.plp_member_self_v1 SET
      whatsapp_name=coalesce(NULLIF(pg_catalog.btrim(whatsapp_name),''),NULLIF(pg_catalog.btrim(v_row.display_name),'')),
      ingame_nickname=coalesce(NULLIF(pg_catalog.btrim(ingame_nickname),''),lower(v_nickname)),
      ingame_nickname_display=coalesce(NULLIF(pg_catalog.btrim(ingame_nickname_display),''),v_nickname),
      mobile_legend_id=coalesce(NULLIF(pg_catalog.btrim(mobile_legend_id),''),NULLIF(pg_catalog.btrim(v_row.mlbb_id),'')),
      mlbb_id=coalesce(NULLIF(pg_catalog.btrim(mlbb_id),''),NULLIF(pg_catalog.btrim(v_row.mlbb_id),'')),
      main_role=coalesce(NULLIF(pg_catalog.btrim(main_role),''),v_role),
      current_rank=coalesce(NULLIF(pg_catalog.btrim(current_rank),''),v_rank),
      updated_at_ms=v_now
    WHERE clerk_user_id=v_user_id AND convex_id=v_profile.convex_id;
  END IF;

  UPDATE plp_domain.member_claims SET status='auto_approved',reviewed_at_ms=v_now,updated_at_ms=v_now
  WHERE member_database_row_id=p_row_id AND clerk_user_id=v_user_id AND status='pending';
  RETURN jsonb_build_object('linked',true,'matchReason',v_reason,
    'profileExists',v_profile.convex_id IS NOT NULL,
    'prefill',jsonb_strip_nulls(jsonb_build_object(
      'whatsappName',NULLIF(pg_catalog.btrim(v_row.display_name),''),
      'ingameNickname',coalesce(NULLIF(pg_catalog.btrim(v_row.mlbb_nickname),''),NULLIF(pg_catalog.btrim(v_row.plp_username),'')),
      'mobileLegendId',NULLIF(pg_catalog.btrim(v_row.mlbb_id),''),
      'mainRole',v_role,'currentRank',v_rank)));
END
$function$;

CREATE OR REPLACE FUNCTION plp_app.request_member_claim_internal_v1(
  p_row_id text,p_match_reason text,p_note text,p_requester_name text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  v_user_id text := NULLIF(auth.jwt()->>'sub','');
  v_email text := NULLIF(auth.jwt()->>'email','');
  v_row plp_domain.member_database_rows%ROWTYPE;
  v_claim plp_domain.member_claims%ROWTYPE;
  v_claim_id text;
  v_now double precision := pg_catalog.date_part('epoch',pg_catalog.clock_timestamp())*1000;
  v_reason text;
  v_masked_email text;
BEGIN
  IF v_user_id IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='authenticated member session required';
  END IF;
  IF p_match_reason IS NOT NULL
     AND p_match_reason NOT IN ('email','mlbbId','username','nickname','manual') THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='member_claim_reason_invalid';
  END IF;
  v_reason := coalesce(p_match_reason,'manual');
  SELECT * INTO v_row FROM plp_domain.member_database_rows WHERE convex_id=p_row_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='member_row_not_found'; END IF;
  IF v_row.matched_clerk_user_id IS NOT NULL AND v_row.matched_clerk_user_id<>v_user_id THEN
    RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='member_row_already_claimed';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('member-claim:'||v_user_id||':'||p_row_id,0));
  SELECT * INTO v_claim FROM plp_domain.member_claims
    WHERE member_database_row_id=p_row_id AND clerk_user_id=v_user_id AND status='pending'
    ORDER BY requested_at_ms,convex_id LIMIT 1;
  IF FOUND THEN RETURN jsonb_build_object('pending',true,'claimId',v_claim.convex_id); END IF;
  v_claim_id := 'memberClaims:' || pg_catalog.gen_random_uuid()::text;
  IF v_email IS NOT NULL AND pg_catalog.strpos(v_email,'@')>1 THEN
    v_masked_email := pg_catalog.left(v_email,1)||'***'||pg_catalog.substr(v_email,pg_catalog.strpos(v_email,'@'));
  END IF;
  INSERT INTO plp_domain.member_claims(
    convex_id,member_database_row_id,clerk_user_id,status,match_reason,note,
    requester_name,requester_email_masked,requested_at_ms,created_at_ms,updated_at_ms,source_payload
  ) VALUES (
    v_claim_id,p_row_id,v_user_id,'pending',v_reason,
    plp_app.clean_member_profile_text(p_note,500,false,true),
    plp_app.clean_member_profile_text(p_requester_name,120,false),v_masked_email,
    v_now,v_now,v_now,jsonb_build_object('_id',v_claim_id,'memberDatabaseRowId',p_row_id,
      'clerkUserId',v_user_id,'status','pending','matchReason',v_reason,'note',
      plp_app.clean_member_profile_text(p_note,500,false,true),'requesterName',
      plp_app.clean_member_profile_text(p_requester_name,120,false),'requesterEmailMasked',
      v_masked_email,'requestedAt',v_now,'createdAt',v_now,'updatedAt',v_now));
  RETURN jsonb_build_object('pending',true,'claimId',v_claim_id);
END
$function$;

REVOKE ALL ON FUNCTION plp_app.member_link_status_internal_v1() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION plp_app.link_member_row_internal_v1(text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION plp_app.request_member_claim_internal_v1(text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA plp_app TO authenticated;
GRANT EXECUTE ON FUNCTION plp_app.member_link_status_internal_v1() TO authenticated;
GRANT EXECUTE ON FUNCTION plp_app.link_member_row_internal_v1(text) TO authenticated;
GRANT EXECUTE ON FUNCTION plp_app.request_member_claim_internal_v1(text,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.plp_member_link_status_v1() RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $function$
  SELECT plp_app.member_link_status_internal_v1()
$function$;
CREATE OR REPLACE FUNCTION public.plp_link_member_row_v1(p_member_database_row_id text) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $function$
  SELECT plp_app.link_member_row_internal_v1(p_member_database_row_id)
$function$;
CREATE OR REPLACE FUNCTION public.plp_request_member_claim_v1(
  p_member_database_row_id text,p_match_reason text,p_note text,p_requester_name text
) RETURNS jsonb
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $function$
  SELECT plp_app.request_member_claim_internal_v1(
    p_member_database_row_id,p_match_reason,p_note,p_requester_name
  )
$function$;

REVOKE ALL ON FUNCTION public.plp_member_link_status_v1() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.plp_link_member_row_v1(text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.plp_request_member_claim_v1(text,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.plp_member_link_status_v1() TO authenticated;
GRANT EXECUTE ON FUNCTION public.plp_link_member_row_v1(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.plp_request_member_claim_v1(text,text,text,text) TO authenticated;

DO $verify$
BEGIN
  IF (SELECT count(*) FROM plp_domain.member_database_rows) <> 582
     OR (SELECT count(*) FROM plp_domain.member_claims) <> 3
     OR EXISTS (
       SELECT 1 FROM plp_runtime.compat_documents source
       LEFT JOIN plp_domain.member_database_rows target
         ON target.convex_id=source.convex_id AND target.source_run_id=source.source_run_id
       WHERE source.collection_name='memberDatabaseRows'
         AND (target.convex_id IS NULL OR target.source_payload IS DISTINCT FROM source.payload)
     ) OR EXISTS (
       SELECT 1 FROM plp_runtime.compat_documents source
       LEFT JOIN plp_domain.member_claims target
         ON target.convex_id=source.convex_id AND target.source_run_id=source.source_run_id
       WHERE source.collection_name='memberClaims'
         AND (target.convex_id IS NULL OR target.source_payload IS DISTINCT FROM source.payload)
     ) OR EXISTS (
       SELECT 1 FROM plp_runtime.compat_documents source
       LEFT JOIN plp_domain.member_database_audit_logs target
         ON target.convex_id=source.convex_id AND target.source_run_id=source.source_run_id
       WHERE source.collection_name='memberDatabaseAuditLogs'
         AND (target.convex_id IS NULL OR target.source_payload IS DISTINCT FROM source.payload)
     ) THEN
    RAISE EXCEPTION 'Typed member-link projection does not match its immutable snapshot';
  END IF;
  IF has_table_privilege('anon','plp_domain.member_claims','SELECT')
     OR has_table_privilege('authenticated','plp_domain.member_claims','SELECT')
     OR has_table_privilege('service_role','plp_domain.member_claims','SELECT')
     OR (SELECT prosecdef FROM pg_proc WHERE oid='public.plp_link_member_row_v1(text)'::regprocedure)
     OR (SELECT prosecdef FROM pg_proc WHERE oid='public.plp_request_member_claim_v1(text,text,text,text)'::regprocedure)
     OR NOT (SELECT prosecdef FROM pg_proc WHERE oid='plp_app.link_member_row_internal_v1(text)'::regprocedure)
     OR NOT (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='plp_app.link_member_row_internal_v1(text)'::regprocedure)
     OR NOT has_function_privilege('authenticated','public.plp_member_link_status_v1()','EXECUTE')
     OR has_function_privilege('anon','public.plp_member_link_status_v1()','EXECUTE')
     OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_publication_tables
       WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='plp_member_link_self_v1') THEN
    RAISE EXCEPTION 'Unsafe member-link projection or function privileges';
  END IF;
END $verify$;

NOTIFY pgrst,'reload schema';
COMMIT;
