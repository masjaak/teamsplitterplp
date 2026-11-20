BEGIN;

DO $test$
DECLARE value jsonb; settings_id text; original_payload jsonb;
BEGIN
  IF NOT has_function_privilege('anon','public.plp_public_portal_status_v1()','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.plp_public_portal_status_v1()','EXECUTE')
     OR EXISTS (
       SELECT 1 FROM pg_proc p,
       LATERAL aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) acl
       WHERE p.oid='public.plp_public_portal_status_v1()'::regprocedure
         AND acl.grantee=0 AND acl.privilege_type='EXECUTE'
     )
     OR has_table_privilege('anon','plp_app.mabar_settings','SELECT')
     OR has_table_privilege('authenticated','plp_app.mabar_settings','SELECT')
     OR NOT has_table_privilege('anon','public.plp_public_portal_status_stream_v1','SELECT')
     OR has_table_privilege('anon','public.plp_public_portal_status_stream_v1','UPDATE')
     OR has_table_privilege('authenticated','public.plp_public_portal_status_stream_v1','INSERT') THEN
    RAISE EXCEPTION 'Portal status RPC or private settings privileges are unsafe';
  END IF;

  value := public.plp_public_portal_status_v1();
  IF value IS NOT NULL AND (
    jsonb_typeof(value)<>'object'
    OR EXISTS (SELECT 1 FROM jsonb_object_keys(value) k
      WHERE k NOT IN ('portalStatus','portalMessage','portalSubtext'))
  ) THEN
    RAISE EXCEPTION 'Portal status RPC returned extra or malformed fields';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public'
      AND tablename='plp_public_portal_status_stream_v1') THEN
    RAISE EXCEPTION 'Portal status stream is missing from Realtime';
  END IF;
  SELECT id,payload INTO settings_id,original_payload FROM plp_app.mabar_settings
    ORDER BY (payload->>'createdAt')::numeric,id LIMIT 1;
  IF settings_id IS NULL THEN RAISE EXCEPTION 'Settings fixture is missing'; END IF;
  UPDATE plp_app.mabar_settings
    SET payload=payload||'{"portalMessage":"portal-status-contract"}'::jsonb
    WHERE id=settings_id;
  IF (SELECT portal_message FROM public.plp_public_portal_status_stream_v1 WHERE id='current')
       IS DISTINCT FROM 'portal-status-contract'
     OR public.plp_public_portal_status_v1()->>'portalMessage' IS DISTINCT FROM 'portal-status-contract' THEN
    RAISE EXCEPTION 'Portal settings update did not refresh the public Realtime projection';
  END IF;
  UPDATE plp_app.mabar_settings SET payload=original_payload WHERE id=settings_id;
END
$test$;

ROLLBACK;
