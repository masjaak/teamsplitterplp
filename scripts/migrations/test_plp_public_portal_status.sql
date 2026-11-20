BEGIN;

DO $test$
DECLARE value jsonb;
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
     OR has_table_privilege('authenticated','plp_app.mabar_settings','SELECT') THEN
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
END
$test$;

ROLLBACK;
