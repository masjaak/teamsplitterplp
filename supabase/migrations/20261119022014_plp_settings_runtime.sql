BEGIN;
CREATE TABLE plp_app.mabar_settings (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object' AND payload->>'_id'=id),
  source_run_id uuid
);
CREATE INDEX ON plp_app.mabar_settings(((payload->>'createdAt')::numeric));
ALTER TABLE plp_app.mabar_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON plp_app.mabar_settings FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON plp_app.mabar_settings TO service_role;
INSERT INTO plp_app.mabar_settings(id,payload,source_run_id)
  SELECT convex_id,payload,source_run_id FROM plp_runtime.compat_documents WHERE collection_name='mabarSettings';

CREATE FUNCTION public.plp_settings_v1(p_operation text,p_args jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE current_row plp_app.mabar_settings; patch jsonb; normalized_status text;
  now_ms bigint:=(extract(epoch FROM clock_timestamp())*1000)::bigint; new_id text;
BEGIN
  IF p_operation='getSettings' THEN
    SELECT * INTO current_row FROM plp_app.mabar_settings ORDER BY (payload->>'createdAt')::numeric,id LIMIT 1;
    RETURN current_row.payload;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('plp-mabar-settings',0));
  IF p_operation='ensureDefaultSettings' THEN
    SELECT * INTO current_row FROM plp_app.mabar_settings ORDER BY (payload->>'createdAt')::numeric,id LIMIT 1;
    IF FOUND THEN RETURN to_jsonb(current_row.id); END IF;
    new_id:=gen_random_uuid()::text;
    INSERT INTO plp_app.mabar_settings(id,payload) VALUES(new_id,jsonb_build_object('_id',new_id,'_creationTime',now_ms,
      'registrationStatus','Open','maxPlayers',50,'registrationDeadline','20.50','matchTime','21.00',
      'closedMessage','Form mabar sudah ditutup. Tunggu admin share hasil split team di grup WhatsApp.','createdAt',now_ms,'updatedAt',now_ms));
    RETURN to_jsonb(new_id);
  END IF;
  IF public.plp_admin_session_v1(p_args->>'adminToken') IS NULL THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='ADMIN_SESSION_INVALID';
  END IF;
  SELECT * INTO current_row FROM plp_app.mabar_settings WHERE id=p_args->>'id' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Settings tidak ditemukan.'; END IF;
  IF p_operation='saveSettings' THEN
    patch:=p_args->'patch';
    IF jsonb_typeof(patch)<>'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(patch) k
      WHERE k<>ALL(ARRAY['registrationStatus','maxPlayers','registrationDeadline','matchTime','closedMessage'])) THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Patch settings tidak valid.';
    END IF;
    IF patch?'maxPlayers' AND (jsonb_typeof(patch->'maxPlayers')<>'number' OR (patch->>'maxPlayers')::numeric<5) THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Max players minimal 5.';
    END IF;
    IF patch?'registrationStatus' AND patch->>'registrationStatus' NOT IN ('Open','Closed') THEN
      RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Registration status harus Open atau Closed.';
    END IF;
    IF patch?'closedMessage' THEN
      IF btrim(patch->>'closedMessage')='' THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Closed message tidak boleh kosong.'; END IF;
      patch:=jsonb_set(patch,'{closedMessage}',to_jsonb(btrim(patch->>'closedMessage')));
    END IF;
  ELSIF p_operation IN ('openRegistration','closeRegistration') THEN
    patch:=jsonb_build_object('registrationStatus',CASE WHEN p_operation='openRegistration' THEN 'Open' ELSE 'Closed' END);
  ELSIF p_operation='setPortalStatus' THEN
    normalized_status:=lower(btrim(p_args->>'status'));
    IF normalized_status NOT IN ('open','maintenance') THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Status portal harus open atau maintenance.'; END IF;
    IF length(p_args->>'message')>120 OR length(p_args->>'subtext')>240 THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Pesan portal terlalu panjang.'; END IF;
    current_row.payload:=current_row.payload-ARRAY['portalMessage','portalSubtext'];
    patch:=jsonb_strip_nulls(jsonb_build_object('portalStatus',normalized_status,'portalMessage',nullif(btrim(p_args->>'message'),''),
      'portalSubtext',nullif(btrim(p_args->>'subtext'),''),'portalUpdatedAt',now_ms));
  ELSE RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE='Unknown settings operation';
  END IF;
  UPDATE plp_app.mabar_settings SET payload=current_row.payload||patch||jsonb_build_object('updatedAt',now_ms) WHERE id=current_row.id;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.plp_settings_v1(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.plp_settings_v1(text,jsonb) TO service_role;
COMMIT;
