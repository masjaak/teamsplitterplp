BEGIN;

DO $test$
DECLARE
  admin_rpc regprocedure := to_regprocedure('public.plp_member_claims_admin_v1(text,text,jsonb)');
  pending_claim_id text := 'memberClaims:admin-contract-' || replace(gen_random_uuid()::text,'-','');
  approved_claim_id text := 'memberClaims:admin-contract-' || replace(gen_random_uuid()::text,'-','');
  sibling_claim_id text := 'memberClaims:admin-contract-' || replace(gen_random_uuid()::text,'-','');
  rejected_row_id text := 'memberDatabaseRows:admin-contract-' || replace(gen_random_uuid()::text,'-','');
  approved_row_id text := 'memberDatabaseRows:admin-contract-' || replace(gen_random_uuid()::text,'-','');
  claimed_row_id text := 'memberDatabaseRows:admin-contract-' || replace(gen_random_uuid()::text,'-','');
  requester_id text := 'user_contract_' || replace(gen_random_uuid()::text,'-','');
  sibling_id text := 'user_contract_' || replace(gen_random_uuid()::text,'-','');
  admin_id text := 'admin-claim-contract-' || replace(gen_random_uuid()::text,'-','');
  admin_access_id text := 'admin-access-claim-contract-' || replace(gen_random_uuid()::text,'-','');
  admin_username text := 'claim_contract_' || replace(gen_random_uuid()::text,'-','');
  admin_token text := replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','');
  no_permission_admin_id text := 'admin-claim-contract-' || replace(gen_random_uuid()::text,'-','');
  no_permission_access_id text := 'admin-access-claim-contract-' || replace(gen_random_uuid()::text,'-','');
  no_permission_username text := 'claim_contract_' || replace(gen_random_uuid()::text,'-','');
  no_permission_token text := replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','');
  now_ms bigint := (extract(epoch FROM clock_timestamp())*1000)::bigint;
  pending_result jsonb;
  claimed_result jsonb;
  result jsonb;
  error_message text;
BEGIN
  IF admin_rpc IS NULL THEN RAISE EXCEPTION 'Member claim admin RPC is missing'; END IF;
  IF has_function_privilege('anon',admin_rpc,'EXECUTE')
     OR has_function_privilege('authenticated',admin_rpc,'EXECUTE')
     OR NOT has_function_privilege('service_role',admin_rpc,'EXECUTE')
     OR (SELECT prosecdef FROM pg_proc WHERE oid=admin_rpc) THEN
    RAISE EXCEPTION 'Unsafe member claim admin RPC privileges';
  END IF;

  INSERT INTO plp_domain.member_database_rows(
    convex_id,import_id,row_number,display_name,plp_username,mlbb_nickname,mlbb_id,
    role,rank,city,province,email,phone,status,raw_row,normalized_search_text,
    created_at_ms,updated_at_ms,source_payload
  ) VALUES
    (rejected_row_id,'memberImports:admin-contract',1,'Reject Person','reject-user','Reject','12345678',
      'Roam','Mythic','Bandung','Jawa Barat','reject@example.test','private-reject-phone','unclaimed','{"raw":true}',
      'reject person',now_ms,now_ms,'{"_id":"reject"}'),
    (approved_row_id,'memberImports:admin-contract',2,'Approve Person','approve-user','Approve','22345678',
      'Mid','Legend','Jakarta','DKI Jakarta','approve@example.test','private-approve-phone','unclaimed','{"raw":true}',
      'approve person',now_ms,now_ms,'{"_id":"approve"}'),
    (claimed_row_id,'memberImports:admin-contract',3,'Claimed Person','claimed-user','Claimed','32345678',
      'Gold','Epic','Surabaya','Jawa Timur','claimed@example.test','private-claimed-phone','claimed','{"raw":true}',
      'claimed person',now_ms,now_ms,'{"_id":"claimed"}');
  INSERT INTO plp_domain.member_claims(
    convex_id,member_database_row_id,clerk_user_id,status,match_reason,requester_name,
    requester_email_masked,requested_at_ms,created_at_ms,updated_at_ms,source_payload
  ) VALUES
    (pending_claim_id,rejected_row_id,requester_id,'pending','manual','Reject Requester','r***@example.test',now_ms,now_ms,now_ms,'{"_id":"reject-claim"}'),
    (approved_claim_id,approved_row_id,requester_id,'pending','nickname','Approve Requester','a***@example.test',now_ms,now_ms,now_ms,'{"_id":"approve-claim"}'),
    (sibling_claim_id,approved_row_id,sibling_id,'pending','manual','Sibling Requester','s***@example.test',now_ms,now_ms,now_ms,'{"_id":"sibling-claim"}');

  INSERT INTO plp_app.admins(id,username,password_hash,salt,iterations,label)
  VALUES(admin_id,admin_username,repeat('a',64),repeat('0',32),600000,'Claim Contract Admin');
  INSERT INTO plp_app.admin_access(id,admin_id,role,status,permissions)
  VALUES(admin_access_id,admin_id,'admin','active',ARRAY['member_database']);
  INSERT INTO plp_app.admin_sessions(token_hash,admin_id,expires_at_ms)
  VALUES(encode(sha256(convert_to(admin_token,'UTF8')),'hex'),admin_id,now_ms+60000);

  INSERT INTO plp_app.admins(id,username,password_hash,salt,iterations,label)
  VALUES(no_permission_admin_id,no_permission_username,repeat('b',64),repeat('1',32),600000,'No Permission Admin');
  INSERT INTO plp_app.admin_access(id,admin_id,role,status,permissions)
  VALUES(no_permission_access_id,no_permission_admin_id,'admin','active',ARRAY['community_settings']);
  INSERT INTO plp_app.admin_sessions(token_hash,admin_id,expires_at_ms)
  VALUES(encode(sha256(convert_to(no_permission_token,'UTF8')),'hex'),no_permission_admin_id,now_ms+60000);

  EXECUTE 'SET LOCAL ROLE service_role';
  pending_result := public.plp_member_claims_admin_v1(admin_token,'listPendingMemberClaims','{}');
  IF NOT pending_result @> jsonb_build_array(jsonb_build_object('_id',pending_claim_id)) THEN
    RAISE EXCEPTION 'Pending claim listing omitted a pending claim';
  END IF;
  IF pending_result::text LIKE '%private-reject-phone%' OR pending_result::text LIKE '%"rawRow"%' THEN
    RAISE EXCEPTION 'Pending claim response exposed phone or raw spreadsheet data';
  END IF;
  claimed_result := public.plp_member_claims_admin_v1(admin_token,'listClaimedMemberRows','{}');
  IF claimed_result->>'total' IS NULL
     OR NOT claimed_result->'rows' @> jsonb_build_array(jsonb_build_object('_id',claimed_row_id)) THEN
    RAISE EXCEPTION 'Claimed member listing omitted a claimed row';
  END IF;
  result := public.plp_member_claims_admin_v1(admin_token,'reviewMemberClaim',jsonb_build_object(
    'claimId',pending_claim_id,'decision','rejected','adminNote','Not enough proof'));
  IF result->>'decision' IS DISTINCT FROM 'rejected' THEN RAISE EXCEPTION 'Claim rejection failed'; END IF;
  result := public.plp_member_claims_admin_v1(admin_token,'reviewMemberClaim',jsonb_build_object(
    'claimId',approved_claim_id,'decision','approved','adminNote','Confirmed'));
  IF result->>'decision' IS DISTINCT FROM 'approved' THEN RAISE EXCEPTION 'Claim approval failed'; END IF;
  EXECUTE 'RESET ROLE';

  IF (SELECT status FROM plp_domain.member_claims WHERE convex_id=pending_claim_id) <> 'rejected'
     OR (SELECT status FROM plp_domain.member_claims WHERE convex_id=approved_claim_id) <> 'approved'
     OR (SELECT status FROM plp_domain.member_claims WHERE convex_id=sibling_claim_id) <> 'rejected'
     OR (SELECT status FROM plp_domain.member_database_rows WHERE convex_id=approved_row_id) <> 'claimed'
     OR (SELECT matched_clerk_user_id FROM plp_domain.member_database_rows WHERE convex_id=approved_row_id) <> requester_id
     OR NOT EXISTS (SELECT 1 FROM plp_domain.member_database_audit_logs
       WHERE claim_id=pending_claim_id AND action='claim_rejected')
     OR NOT EXISTS (SELECT 1 FROM plp_domain.member_database_audit_logs
       WHERE claim_id=approved_claim_id AND action='claim_approved') THEN
    RAISE EXCEPTION 'Claim review did not atomically update claims, row ownership, and audit records';
  END IF;

  EXECUTE 'SET LOCAL ROLE service_role';
  error_message := NULL;
  BEGIN
    PERFORM public.plp_member_claims_admin_v1(no_permission_token,'listPendingMemberClaims','{}');
  EXCEPTION WHEN SQLSTATE '42501' THEN error_message := SQLERRM;
  END;
  IF error_message IS NULL OR error_message NOT LIKE '%ADMIN_RBAC_FORBIDDEN%' THEN
    RAISE EXCEPTION 'Admin without member_database capability was not denied';
  END IF;
  EXECUTE 'RESET ROLE';
END
$test$;

ROLLBACK;
