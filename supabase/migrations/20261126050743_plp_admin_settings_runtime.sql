BEGIN;

CREATE OR REPLACE FUNCTION public.plp_admin_settings_v1(
  p_operation text,
  p_collection text,
  p_args jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_session jsonb;
  v_capability text;
  v_allowed text[];
  v_field text;
  v_id text;
  v_patch jsonb;
  v_current jsonb;
  v_payload jsonb;
  v_codes jsonb;
  v_label text;
  v_now_ms bigint := (extract(epoch FROM clock_timestamp()) * 1000)::bigint;
BEGIN
  IF p_operation IS NULL OR p_operation NOT IN ('get', 'save')
    OR jsonb_typeof(p_args) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid settings request.';
  END IF;

  v_capability := CASE p_collection
    WHEN 'merchSettings' THEN 'merch'
    WHEN 'communitySettings' THEN 'community_settings'
    WHEN 'communityInviteSettings' THEN 'member_review'
    WHEN 'teamCatalogSettings' THEN 'team_management'
    ELSE NULL
  END;
  IF v_capability IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Unknown settings collection.';
  END IF;

  v_session := public.plp_admin_session_v1(p_args->>'adminToken');
  IF v_session IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'ADMIN_SESSION_INVALID';
  END IF;
  IF v_session #>> '{access,role}' <> 'superadmin'
    AND NOT (coalesce(v_session #> '{access,permissions}', '[]'::jsonb) ? v_capability) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'ADMIN_RBAC_FORBIDDEN';
  END IF;

  v_id := nullif(p_args->>'id', '');
  IF p_operation = 'get' THEN
    CASE p_collection
      WHEN 'merchSettings' THEN
        SELECT payload INTO v_payload FROM plp_app.merch_settings
        WHERE v_id IS NULL OR id = v_id ORDER BY id LIMIT 1;
      WHEN 'communitySettings' THEN
        SELECT payload INTO v_payload FROM plp_app.community_settings
        WHERE v_id IS NULL OR id = v_id ORDER BY id LIMIT 1;
      WHEN 'communityInviteSettings' THEN
        SELECT payload INTO v_payload FROM plp_app.community_invite_settings
        WHERE v_id IS NULL OR id = v_id ORDER BY id LIMIT 1;
      WHEN 'teamCatalogSettings' THEN
        SELECT payload INTO v_payload FROM plp_app.team_catalog_settings
        WHERE v_id IS NULL OR id = v_id ORDER BY id LIMIT 1;
    END CASE;
    RETURN v_payload;
  END IF;

  IF v_id IS NULL OR jsonb_typeof(p_args->'patch') IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid settings patch.';
  END IF;
  v_patch := p_args->'patch';
  v_allowed := CASE p_collection
    WHEN 'merchSettings' THEN ARRAY[
      'sourceMode', 'landingAutoplayEnabled', 'landingAutoplayIntervalMs', 'orderingMode'
    ]
    WHEN 'communitySettings' THEN ARRAY[
      'heroImageStorageId', 'heroImageOriginalStorageId', 'heroImageWebStorageId',
      'heroImageThumbnailStorageId', 'introText', 'sosmedLinks', 'adminWhatsappNumber',
      'championPhotoStorageId', 'championPhotoOriginalStorageId', 'championPhotoWebStorageId',
      'championPhotoThumbnailStorageId', 'championTeamName', 'championCaption',
      'upcomingEvents', 'championShowcases'
    ]
    WHEN 'communityInviteSettings' THEN ARRAY[
      'mode', 'controlledProfileIds', 'recipientPolicy', 'maxRecipients'
    ]
    WHEN 'teamCatalogSettings' THEN ARRAY['disabledCodes']
  END;
  FOR v_field IN SELECT jsonb_object_keys(v_patch) LOOP
    IF NOT v_field = ANY(v_allowed) THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Settings patch contains an unsupported field.';
    END IF;
  END LOOP;

  IF p_collection = 'merchSettings' THEN
    IF v_patch ? 'sourceMode' AND v_patch->>'sourceMode' NOT IN ('static_fallback', 'managed') THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid merch source mode.';
    END IF;
    IF v_patch ? 'landingAutoplayEnabled'
      AND jsonb_typeof(v_patch->'landingAutoplayEnabled') IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid merch autoplay setting.';
    END IF;
    IF v_patch ? 'landingAutoplayIntervalMs' AND (
      jsonb_typeof(v_patch->'landingAutoplayIntervalMs') IS DISTINCT FROM 'number'
      OR (v_patch->>'landingAutoplayIntervalMs')::numeric NOT IN (4000, 6000, 8000, 10000, 12000)
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid merch autoplay interval.';
    END IF;
    IF v_patch ? 'orderingMode' AND v_patch->>'orderingMode' NOT IN ('disabled', 'request_order') THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid merch ordering mode.';
    END IF;
  ELSIF p_collection = 'communitySettings' THEN
    FOREACH v_field IN ARRAY ARRAY[
      'heroImageStorageId', 'heroImageOriginalStorageId', 'heroImageWebStorageId',
      'heroImageThumbnailStorageId', 'introText', 'adminWhatsappNumber',
      'championPhotoStorageId', 'championPhotoOriginalStorageId', 'championPhotoWebStorageId',
      'championPhotoThumbnailStorageId', 'championTeamName', 'championCaption'
    ] LOOP
      IF v_patch ? v_field AND jsonb_typeof(v_patch->v_field) IS DISTINCT FROM 'string' THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid community setting.';
      END IF;
    END LOOP;
    FOREACH v_field IN ARRAY ARRAY['sosmedLinks', 'upcomingEvents', 'championShowcases'] LOOP
      IF v_patch ? v_field AND jsonb_typeof(v_patch->v_field) IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid community setting list.';
      END IF;
    END LOOP;
    IF v_patch ? 'sosmedLinks' AND EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_patch->'sosmedLinks') AS item(value)
      WHERE jsonb_typeof(value) IS DISTINCT FROM 'object'
        OR jsonb_typeof(value->'platform') IS DISTINCT FROM 'string'
        OR jsonb_typeof(value->'username') IS DISTINCT FROM 'string'
        OR jsonb_typeof(value->'url') IS DISTINCT FROM 'string'
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid community social links.';
    END IF;
    IF v_patch ? 'upcomingEvents' AND EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_patch->'upcomingEvents') AS item(value)
      WHERE jsonb_typeof(value) IS DISTINCT FROM 'object'
        OR jsonb_typeof(value->'id') IS DISTINCT FROM 'string'
        OR jsonb_typeof(value->'title') IS DISTINCT FROM 'string'
        OR jsonb_typeof(value->'isActive') IS DISTINCT FROM 'boolean'
        OR jsonb_typeof(value->'sortOrder') IS DISTINCT FROM 'number'
        OR jsonb_typeof(value->'createdAt') IS DISTINCT FROM 'number'
        OR jsonb_typeof(value->'updatedAt') IS DISTINCT FROM 'number'
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid community event.';
    END IF;
    IF v_patch ? 'championShowcases' AND EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_patch->'championShowcases') AS item(value)
      WHERE jsonb_typeof(value) IS DISTINCT FROM 'object'
        OR jsonb_typeof(value->'id') IS DISTINCT FROM 'string'
        OR jsonb_typeof(value->'seasonLabel') IS DISTINCT FROM 'string'
        OR jsonb_typeof(value->'title') IS DISTINCT FROM 'string'
        OR jsonb_typeof(value->'championTeamName') IS DISTINCT FROM 'string'
        OR jsonb_typeof(value->'isActive') IS DISTINCT FROM 'boolean'
        OR jsonb_typeof(value->'sortOrder') IS DISTINCT FROM 'number'
        OR jsonb_typeof(value->'createdAt') IS DISTINCT FROM 'number'
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid champion showcase.';
    END IF;
  ELSIF p_collection = 'communityInviteSettings' THEN
    IF v_patch ? 'mode' AND v_patch->>'mode' = 'production_enabled' THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Community invitation dispatch is disabled.';
    END IF;
    IF v_patch ? 'mode' AND v_patch->>'mode' NOT IN ('disabled', 'controlled_test') THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Community invitation dispatch is disabled.';
    END IF;
    IF v_patch ? 'recipientPolicy'
      AND v_patch->>'recipientPolicy' NOT IN ('controlled_allowlist', 'admin_selected') THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid community invite recipient policy.';
    END IF;
    IF v_patch ? 'controlledProfileIds' THEN
      IF jsonb_typeof(v_patch->'controlledProfileIds') IS DISTINCT FROM 'array'
        OR EXISTS (
          SELECT 1 FROM jsonb_array_elements(v_patch->'controlledProfileIds') AS item(value)
          WHERE jsonb_typeof(value) IS DISTINCT FROM 'string'
        ) THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid community invite allowlist.';
      END IF;
    END IF;
    IF v_patch ? 'maxRecipients' AND (
      jsonb_typeof(v_patch->'maxRecipients') IS DISTINCT FROM 'number'
      OR (v_patch->>'maxRecipients')::numeric NOT BETWEEN 1 AND 500
      OR trunc((v_patch->>'maxRecipients')::numeric) <> (v_patch->>'maxRecipients')::numeric
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid community invite recipient limit.';
    END IF;
  ELSIF p_collection = 'teamCatalogSettings' THEN
    IF v_patch ? 'disabledCodes' THEN
      IF jsonb_typeof(v_patch->'disabledCodes') IS DISTINCT FROM 'array'
        OR EXISTS (
          SELECT 1 FROM jsonb_array_elements(v_patch->'disabledCodes') AS item(value)
          WHERE jsonb_typeof(value) IS DISTINCT FROM 'string'
        ) THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid team catalog codes.';
      END IF;
      SELECT coalesce(jsonb_agg(to_jsonb(code) ORDER BY code), '[]'::jsonb) INTO v_codes
      FROM (
        SELECT DISTINCT upper(btrim(value)) AS code
        FROM jsonb_array_elements_text(v_patch->'disabledCodes') AS item(value)
        WHERE btrim(value) <> ''
      ) AS normalized;
      v_patch := jsonb_set(v_patch, '{disabledCodes}', v_codes, true);
    END IF;
  END IF;

  CASE p_collection
    WHEN 'merchSettings' THEN
      SELECT payload INTO v_current FROM plp_app.merch_settings WHERE id = v_id FOR UPDATE;
    WHEN 'communitySettings' THEN
      SELECT payload INTO v_current FROM plp_app.community_settings WHERE id = v_id FOR UPDATE;
    WHEN 'communityInviteSettings' THEN
      SELECT payload INTO v_current FROM plp_app.community_invite_settings WHERE id = v_id FOR UPDATE;
    WHEN 'teamCatalogSettings' THEN
      SELECT payload INTO v_current FROM plp_app.team_catalog_settings WHERE id = v_id FOR UPDATE;
  END CASE;
  IF v_current IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Settings not found.';
  END IF;

  v_label := coalesce(v_session #>> '{admin,label}', 'Admin PLP');
  IF p_collection = 'communityInviteSettings'
    AND coalesce(v_patch->>'mode', v_current->>'mode') = 'production_enabled' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Community invitation dispatch is disabled.';
  END IF;
  v_payload := v_current || v_patch || jsonb_build_object('updatedAt', v_now_ms);
  IF p_collection IN ('merchSettings', 'communityInviteSettings') THEN
    v_payload := v_payload || jsonb_build_object('updatedBy', v_label);
  END IF;

  CASE p_collection
    WHEN 'merchSettings' THEN
      UPDATE plp_app.merch_settings SET payload = v_payload WHERE id = v_id;
    WHEN 'communitySettings' THEN
      UPDATE plp_app.community_settings SET payload = v_payload WHERE id = v_id;
    WHEN 'communityInviteSettings' THEN
      UPDATE plp_app.community_invite_settings SET payload = v_payload WHERE id = v_id;
    WHEN 'teamCatalogSettings' THEN
      UPDATE plp_app.team_catalog_settings SET payload = v_payload WHERE id = v_id;
  END CASE;
  RETURN v_payload;
END
$function$;

REVOKE ALL ON FUNCTION public.plp_admin_settings_v1(text, text, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.plp_admin_settings_v1(text, text, jsonb) TO service_role;

DO $verify$
BEGIN
  IF has_function_privilege('anon', 'public.plp_admin_settings_v1(text,text,jsonb)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.plp_admin_settings_v1(text,text,jsonb)', 'EXECUTE')
    OR NOT has_function_privilege('service_role', 'public.plp_admin_settings_v1(text,text,jsonb)', 'EXECUTE')
    OR NOT (SELECT NOT prosecdef AND proconfig @> ARRAY['search_path=""']
      FROM pg_catalog.pg_proc
      WHERE oid = 'public.plp_admin_settings_v1(text,text,jsonb)'::regprocedure) THEN
    RAISE EXCEPTION 'Admin settings RPC privilege boundary is incomplete';
  END IF;
END
$verify$;

COMMIT;
