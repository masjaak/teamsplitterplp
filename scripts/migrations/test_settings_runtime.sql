-- Existing settings are preserved; fixtures and state changes roll back.
BEGIN;
DO $test$
DECLARE before jsonb; sid text; t text:=repeat('e',64); response jsonb;
BEGIN
  before:=public.plp_settings_v1('getSettings','{}');
  sid:=public.plp_settings_v1('ensureDefaultSettings','{}')#>>'{}';
  ASSERT public.plp_settings_v1('getSettings','{}')->>'_id'=sid;
  ASSERT public.plp_settings_v1('ensureDefaultSettings','{}')#>>'{}'=sid;
  BEGIN
    PERFORM public.plp_settings_v1('closeRegistration',jsonb_build_object('id',sid,'adminToken','invalid'));
    RAISE EXCEPTION 'Unauthenticated settings write accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  INSERT INTO plp_app.admins(id,username,password_hash,salt,iterations,label)
    VALUES('settings-test-admin','settings-test-admin',repeat('a',64),repeat('b',32),600000,'Fixture');
  INSERT INTO plp_app.admin_access(id,admin_id,role,status) VALUES('settings-test-access','settings-test-admin','superadmin','active');
  INSERT INTO plp_app.admin_sessions(token_hash,admin_id,expires_at_ms)
    VALUES(encode(sha256(convert_to(t,'UTF8')),'hex'),'settings-test-admin',(extract(epoch FROM clock_timestamp())*1000)::bigint+60000);
  PERFORM public.plp_settings_v1('closeRegistration',jsonb_build_object('id',sid,'adminToken',t));
  ASSERT public.plp_settings_v1('getSettings','{}')->>'registrationStatus'='Closed';
  PERFORM public.plp_settings_v1('openRegistration',jsonb_build_object('id',sid,'adminToken',t));
  ASSERT public.plp_settings_v1('getSettings','{}')->>'registrationStatus'='Open';
  PERFORM public.plp_settings_v1('saveSettings',jsonb_build_object('id',sid,'adminToken',t,'patch','{"maxPlayers":55,"closedMessage":"  Fixture  "}'::jsonb));
  response:=public.plp_settings_v1('getSettings','{}');
  ASSERT response->>'closedMessage'='Fixture' AND (response->>'maxPlayers')::integer=55;
  BEGIN
    PERFORM public.plp_settings_v1('saveSettings',jsonb_build_object('id',sid,'adminToken',t,'patch','{"maxPlayers":4}'::jsonb));
    RAISE EXCEPTION 'Invalid quota accepted';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM='Max players minimal 5.'; END;
  PERFORM public.plp_settings_v1('setPortalStatus',jsonb_build_object('id',sid,'adminToken',t,'status',' MAINTENANCE ','message','Fixture'));
  ASSERT public.plp_settings_v1('getSettings','{}')->>'portalStatus'='maintenance';
  PERFORM public.plp_settings_v1('setPortalStatus',jsonb_build_object('id',sid,'adminToken',t,'status','open'));
  ASSERT NOT (public.plp_settings_v1('getSettings','{}') ? 'portalMessage');

  INSERT INTO plp_app.merch_settings(id,payload) VALUES(
    'fixture-merch-runtime',
    '{"_id":"fixture-merch-runtime","sourceMode":"static_fallback","orderingMode":"disabled","updatedAt":1}'::jsonb
  );
  response:=public.plp_admin_settings_v1('save','merchSettings',jsonb_build_object(
    'adminToken',t,'id','fixture-merch-runtime','patch','{"sourceMode":"managed","orderingMode":"request_order"}'::jsonb));
  ASSERT response->>'sourceMode'='managed' AND response->>'orderingMode'='request_order';
  ASSERT public.plp_admin_settings_v1('get','merchSettings',jsonb_build_object(
    'adminToken',t,'id','fixture-merch-runtime'))->>'sourceMode'='managed';

  INSERT INTO plp_app.community_settings(id,payload) VALUES(
    'fixture-community-runtime', '{"_id":"fixture-community-runtime","introText":"before"}'::jsonb);
  response:=public.plp_admin_settings_v1('save','communitySettings',jsonb_build_object(
    'adminToken',t,'id','fixture-community-runtime','patch','{"introText":"after"}'::jsonb));
  ASSERT response->>'introText'='after'
    AND public.plp_admin_settings_v1('get','communitySettings',jsonb_build_object(
      'adminToken',t,'id','fixture-community-runtime'))->>'introText'='after';

  INSERT INTO plp_app.community_invite_settings(id,payload) VALUES(
    'fixture-invite-runtime',
    '{"_id":"fixture-invite-runtime","key":"community_invite","mode":"disabled","updatedBy":"Fixture","updatedAt":1}'::jsonb);
  response:=public.plp_admin_settings_v1('save','communityInviteSettings',jsonb_build_object(
    'adminToken',t,'id','fixture-invite-runtime','patch','{"maxRecipients":2}'::jsonb));
  ASSERT response->>'mode'='disabled' AND (response->>'maxRecipients')::integer=2;
  BEGIN
    PERFORM public.plp_admin_settings_v1('save','communityInviteSettings',jsonb_build_object(
      'adminToken',t,'id','fixture-invite-runtime','patch','{"mode":"production_enabled"}'::jsonb));
    RAISE EXCEPTION 'Production invitation dispatch was enabled';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  ASSERT public.plp_admin_settings_v1('get','communityInviteSettings',jsonb_build_object(
    'adminToken',t,'id','fixture-invite-runtime'))->>'mode'='disabled';

  INSERT INTO plp_app.team_catalog_settings(id,payload) VALUES(
    'fixture-team-catalog-runtime',
    '{"_id":"fixture-team-catalog-runtime","disabledCodes":[],"updatedAt":1}'::jsonb);
  response:=public.plp_admin_settings_v1('save','teamCatalogSettings',jsonb_build_object(
    'adminToken',t,'id','fixture-team-catalog-runtime','patch','{"disabledCodes":[" aura ","EVOS","AURA"]}'::jsonb));
  ASSERT response->'disabledCodes'='["AURA","EVOS"]'::jsonb
    AND public.plp_admin_settings_v1('get','teamCatalogSettings',jsonb_build_object(
      'adminToken',t,'id','fixture-team-catalog-runtime'))->'disabledCodes'='["AURA","EVOS"]'::jsonb;

  INSERT INTO plp_app.admins(id,username,password_hash,salt,iterations,label)
    VALUES('settings-limited-admin','settings-limited-admin',repeat('c',64),repeat('d',32),600000,'Limited Fixture');
  INSERT INTO plp_app.admin_access(id,admin_id,role,status)
    VALUES('settings-limited-access','settings-limited-admin','admin','active');
  INSERT INTO plp_app.admin_sessions(token_hash,admin_id,expires_at_ms)
    VALUES(encode(sha256(convert_to(repeat('d',64),'UTF8')),'hex'),'settings-limited-admin',(extract(epoch FROM clock_timestamp())*1000)::bigint+60000);
  BEGIN
    PERFORM public.plp_admin_settings_v1('get','teamCatalogSettings',jsonb_build_object(
      'adminToken',repeat('d',64),'id','fixture-team-catalog-runtime'));
    RAISE EXCEPTION 'Admin without team_management capability read team settings';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  UPDATE plp_app.admin_access SET status='disabled' WHERE id='settings-test-access';
  BEGIN
    PERFORM public.plp_settings_v1('closeRegistration',jsonb_build_object('id',sid,'adminToken',t));
    RAISE EXCEPTION 'Disabled admin accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  ASSERT NOT has_function_privilege('anon','public.plp_settings_v1(text,jsonb)','EXECUTE');
  ASSERT NOT has_table_privilege('authenticated','plp_app.mabar_settings','UPDATE');
END $test$;
ROLLBACK;
