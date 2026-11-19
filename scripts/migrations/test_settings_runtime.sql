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
  INSERT INTO plp_app.admin_access(id,admin_id,role,status) VALUES('settings-test-access','settings-test-admin','admin','active');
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
  UPDATE plp_app.admin_access SET status='disabled' WHERE id='settings-test-access';
  BEGIN
    PERFORM public.plp_settings_v1('closeRegistration',jsonb_build_object('id',sid,'adminToken',t));
    RAISE EXCEPTION 'Disabled admin accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  ASSERT NOT has_function_privilege('anon','public.plp_settings_v1(text,jsonb)','EXECUTE');
  ASSERT NOT has_table_privilege('authenticated','plp_app.mabar_settings','UPDATE');
END $test$;
ROLLBACK;
