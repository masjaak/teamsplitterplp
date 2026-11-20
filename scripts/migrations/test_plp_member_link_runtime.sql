BEGIN;

DO $test$
DECLARE
  status_rpc regprocedure := to_regprocedure('public.plp_member_link_status_v1()');
  link_rpc regprocedure := to_regprocedure('public.plp_link_member_row_v1(text)');
  claim_rpc regprocedure := to_regprocedure('public.plp_request_member_claim_v1(text,text,text,text)');
  status_internal regprocedure := to_regprocedure('plp_app.member_link_status_internal_v1()');
  link_internal regprocedure := to_regprocedure('plp_app.link_member_row_internal_v1(text)');
  claim_internal regprocedure := to_regprocedure('plp_app.request_member_claim_internal_v1(text,text,text,text)');
  email_value text := 'link-' || replace(gen_random_uuid()::text,'-','') || '@example.test';
  ambiguous_email text := 'claim-' || replace(gen_random_uuid()::text,'-','') || '@example.test';
  name_value text := 'PLP member link contract';
  first_row text := 'memberDatabaseRows:contract-' || replace(gen_random_uuid()::text,'-','');
  claim_row_a text := 'memberDatabaseRows:contract-' || replace(gen_random_uuid()::text,'-','');
  claim_row_b text := 'memberDatabaseRows:contract-' || replace(gen_random_uuid()::text,'-','');
  owned_row text := 'memberDatabaseRows:contract-' || replace(gen_random_uuid()::text,'-','');
  owner_id text := 'user_contract_' || replace(gen_random_uuid()::text,'-','');
  claim_user_id text := 'user_contract_' || replace(gen_random_uuid()::text,'-','');
  result jsonb;
  first_claim_id text;
  error_message text;
  now_ms double precision := (extract(epoch FROM clock_timestamp())*1000)::double precision;
BEGIN
  IF status_rpc IS NULL OR link_rpc IS NULL OR claim_rpc IS NULL
     OR status_internal IS NULL OR link_internal IS NULL OR claim_internal IS NULL THEN
    RAISE EXCEPTION 'Member link RPCs are missing';
  END IF;

  IF (SELECT count(*) FROM plp_domain.member_database_rows)
       <> (SELECT count(*) FROM plp_runtime.compat_documents WHERE collection_name='memberDatabaseRows')
     OR (SELECT count(*) FROM plp_domain.member_claims)
       <> (SELECT count(*) FROM plp_runtime.compat_documents WHERE collection_name='memberClaims')
     OR EXISTS (
       SELECT 1 FROM plp_runtime.compat_documents source
       LEFT JOIN plp_domain.member_database_rows target ON target.convex_id=source.convex_id
       WHERE source.collection_name='memberDatabaseRows'
         AND (target.convex_id IS NULL OR target.source_payload IS DISTINCT FROM source.payload)
     )
     OR EXISTS (
       SELECT 1 FROM plp_runtime.compat_documents source
       LEFT JOIN plp_domain.member_claims target ON target.convex_id=source.convex_id
       WHERE source.collection_name='memberClaims'
         AND (target.convex_id IS NULL OR target.source_payload IS DISTINCT FROM source.payload)
     ) THEN
    RAISE EXCEPTION 'Member link snapshot projection parity failed';
  END IF;

  IF has_table_privilege('anon','plp_domain.member_database_rows','SELECT')
     OR has_table_privilege('authenticated','plp_domain.member_database_rows','SELECT')
     OR has_table_privilege('service_role','plp_domain.member_database_rows','SELECT')
     OR has_table_privilege('anon','public.plp_member_link_self_v1','SELECT')
     OR NOT has_table_privilege('authenticated','public.plp_member_link_self_v1','SELECT')
     OR has_table_privilege('authenticated','public.plp_member_link_self_v1','INSERT')
     OR has_table_privilege('authenticated','public.plp_member_link_self_v1','UPDATE')
     OR NOT has_function_privilege('authenticated',status_rpc,'EXECUTE')
     OR has_function_privilege('anon',status_rpc,'EXECUTE')
     OR has_function_privilege('service_role',status_rpc,'EXECUTE')
     OR (SELECT prosecdef FROM pg_proc WHERE oid=status_rpc)
     OR NOT has_function_privilege('authenticated',link_rpc,'EXECUTE')
     OR has_function_privilege('anon',link_rpc,'EXECUTE')
     OR has_function_privilege('service_role',link_rpc,'EXECUTE')
     OR (SELECT prosecdef FROM pg_proc WHERE oid=link_rpc)
     OR NOT has_function_privilege('authenticated',claim_rpc,'EXECUTE')
     OR has_function_privilege('anon',claim_rpc,'EXECUTE')
     OR has_function_privilege('service_role',claim_rpc,'EXECUTE')
     OR (SELECT prosecdef FROM pg_proc WHERE oid=claim_rpc)
     OR NOT (SELECT prosecdef FROM pg_proc WHERE oid=status_internal)
     OR NOT (SELECT prosecdef FROM pg_proc WHERE oid=link_internal)
     OR NOT (SELECT prosecdef FROM pg_proc WHERE oid=claim_internal)
     OR NOT (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid=status_internal)
     OR NOT (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid=link_internal)
     OR NOT (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid=claim_internal)
     OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_publication_tables
       WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='plp_member_link_self_v1') THEN
    RAISE EXCEPTION 'Unsafe member link RPC privileges';
  END IF;

  INSERT INTO plp_domain.member_database_rows(
    convex_id,import_id,row_number,display_name,plp_username,mlbb_nickname,mlbb_id,
    role,rank,email,phone,status,raw_row,normalized_search_text,created_at_ms,updated_at_ms,
    source_payload
  ) VALUES
    (first_row,'memberImports:contract',1,name_value,'first-user','First User','12345678',
     'Roam','Mythic',email_value,'private-phone','unclaimed','{"private":"raw"}',
     'first user',now_ms,now_ms,'{"_id":"contract"}'),
    (claim_row_a,'memberImports:contract',2,'Candidate A','shared-user','A','22345678',
     'Mid','Legend',ambiguous_email,'private-phone','unclaimed','{"private":"raw"}',
     'candidate a',now_ms,now_ms,'{"_id":"contract"}'),
    (claim_row_b,'memberImports:contract',3,'Candidate B','shared-user','B','32345678',
     'EXP','Epic',ambiguous_email,'private-phone','unclaimed','{"private":"raw"}',
     'candidate b',now_ms,now_ms,'{"_id":"contract"}'),
    (owned_row,'memberImports:contract',4,'Other Owner','owned-user','Owned','42345678',
     'Gold','Mythic',NULL,'private-phone','claimed','{"private":"raw"}',
     'other owner',now_ms,now_ms,'{"_id":"contract"}') ;
  UPDATE plp_domain.member_database_rows SET matched_clerk_user_id='user_other_owner' WHERE convex_id=owned_row;

  PERFORM set_config('request.jwt.claims',jsonb_build_object(
    'role','authenticated','sub',owner_id,'email',email_value
  )::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  result := public.plp_member_link_status_v1();
  IF result->>'state' IS DISTINCT FROM 'auto_link_available'
     OR result->'autoLinkRow'->>'displayName' IS DISTINCT FROM name_value
     OR result->'autoLinkRow' ? 'phone'
     OR result->'autoLinkRow' ? 'rawRow'
     OR result->'autoLinkRow' ? 'email' THEN
    RAISE EXCEPTION 'Auto-link status did not return only the safe member projection';
  END IF;

  EXECUTE 'RESET ROLE';
  INSERT INTO plp_domain.member_claims(
    convex_id,member_database_row_id,clerk_user_id,status,match_reason,requested_at_ms,
    created_at_ms,updated_at_ms,source_payload
  ) VALUES (
    'memberClaims:contract-' || replace(gen_random_uuid()::text,'-',''),first_row,owner_id,
    'pending','email',now_ms,now_ms,now_ms,'{"_id":"contract"}'
  );
  EXECUTE 'SET LOCAL ROLE authenticated';

  result := public.plp_link_member_row_v1(first_row);
  IF result->>'linked' IS DISTINCT FROM 'true'
     OR result->>'matchReason' IS DISTINCT FROM 'email'
     OR result->'prefill'->>'mainRole' IS DISTINCT FROM 'Roam'
     OR result->'prefill'->>'currentRank' IS DISTINCT FROM 'Mythic' THEN
    RAISE EXCEPTION 'Strong email link failed';
  END IF;

  EXECUTE 'RESET ROLE';
  IF (SELECT status FROM plp_domain.member_database_rows WHERE convex_id=first_row) <> 'claimed'
     OR (SELECT matched_clerk_user_id FROM plp_domain.member_database_rows WHERE convex_id=first_row) <> owner_id
     OR (SELECT status FROM plp_domain.member_claims WHERE member_database_row_id=first_row) <> 'auto_approved' THEN
    RAISE EXCEPTION 'Link mutation did not atomically update row and pending claim';
  END IF;

  PERFORM set_config('request.jwt.claims',jsonb_build_object(
    'role','authenticated','sub',owner_id,'email',email_value
  )::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  result := public.plp_member_link_status_v1();
  IF result->>'state' IS DISTINCT FROM 'already_linked' THEN
    RAISE EXCEPTION 'Linked member state did not read back';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.plp_member_link_self_v1
    WHERE clerk_user_id=owner_id AND version>0) THEN
    RAISE EXCEPTION 'Member link Realtime signal was not emitted';
  END IF;
  EXECUTE 'RESET ROLE';

  PERFORM set_config('request.jwt.claims',jsonb_build_object(
    'role','authenticated','sub',claim_user_id,'email',ambiguous_email,'username','shared-user'
  )::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  result := public.plp_member_link_status_v1();
  IF result->>'state' IS DISTINCT FROM 'claim_candidates'
     OR jsonb_array_length(result->'candidates') <> 2
     OR result->'candidates'->0 ? 'phone'
     OR result->'candidates'->0 ? 'rawRow' THEN
    RAISE EXCEPTION 'Ambiguous match did not return safe claim candidates';
  END IF;

  error_message := NULL;
  BEGIN
    PERFORM public.plp_link_member_row_v1(claim_row_a);
  EXCEPTION WHEN SQLSTATE 'P0001' THEN error_message := SQLERRM;
  END;
  IF error_message IS NULL OR error_message NOT LIKE '%member_match_not_unique%' THEN
    RAISE EXCEPTION 'Ambiguous exact match allowed direct linking';
  END IF;

  result := public.plp_request_member_claim_v1(claim_row_a,'nickname','contract note',name_value);
  first_claim_id := result->>'claimId';
  IF result->>'pending' IS DISTINCT FROM 'true' OR first_claim_id IS NULL THEN
    RAISE EXCEPTION 'Member claim request was not recorded';
  END IF;
  result := public.plp_request_member_claim_v1(claim_row_a,'nickname','duplicate request',name_value);
  IF result->>'claimId' IS DISTINCT FROM first_claim_id THEN
    RAISE EXCEPTION 'Repeated pending claim was not idempotent';
  END IF;
  result := public.plp_member_link_status_v1();
  IF result->>'state' IS DISTINCT FROM 'pending_claim'
     OR result->'claimedRow'->>'displayName' IS DISTINCT FROM 'Candidate A' THEN
    RAISE EXCEPTION 'Pending claim state did not read back';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.plp_member_link_self_v1
    WHERE clerk_user_id=claim_user_id AND version>0) THEN
    RAISE EXCEPTION 'Member claim Realtime signal was not emitted';
  END IF;
  IF EXISTS (SELECT 1 FROM public.plp_member_link_self_v1 WHERE clerk_user_id=owner_id) THEN
    RAISE EXCEPTION 'Member Realtime signal policy allowed a cross-owner read';
  END IF;

  error_message := NULL;
  BEGIN
    PERFORM public.plp_request_member_claim_v1(owned_row,'manual',NULL,NULL);
  EXCEPTION WHEN SQLSTATE 'P0001' THEN error_message := SQLERRM;
  END;
  IF error_message IS NULL OR error_message NOT LIKE '%already_claimed%' THEN
    RAISE EXCEPTION 'Cross-owner claim was not rejected';
  END IF;

  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claims','{"role":"anon"}',true);
  EXECUTE 'SET LOCAL ROLE anon';
  error_message := NULL;
  BEGIN
    PERFORM public.plp_member_link_status_v1();
  EXCEPTION WHEN insufficient_privilege THEN error_message := SQLERRM;
  END;
  IF error_message IS NULL THEN RAISE EXCEPTION 'Anonymous member-link query was allowed'; END IF;
  EXECUTE 'RESET ROLE';
END
$test$;

ROLLBACK;
