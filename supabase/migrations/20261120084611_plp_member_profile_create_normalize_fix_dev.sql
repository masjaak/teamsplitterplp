-- PostgreSQL treats NORMALIZE as a special form; it must remain unqualified.
BEGIN;

CREATE OR REPLACE FUNCTION plp_app.clean_member_profile_text(
  p_value text,
  p_max_length integer,
  p_required boolean,
  p_allow_newline boolean DEFAULT false
) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $function$
DECLARE
  v_value text := normalize(pg_catalog.btrim(coalesce(p_value, '')), NFKC);
  v_controls text;
BEGIN
  IF p_allow_newline THEN
    SELECT pg_catalog.string_agg(pg_catalog.chr(code), '' ORDER BY code)
    INTO v_controls
    FROM (
      SELECT code FROM pg_catalog.generate_series(1, 31) AS codes(code) WHERE code <> 10
      UNION ALL SELECT 127
    ) controls;
  ELSE
    SELECT pg_catalog.string_agg(pg_catalog.chr(code), '' ORDER BY code)
    INTO v_controls
    FROM (
      SELECT code FROM pg_catalog.generate_series(1, 31) AS codes(code)
      UNION ALL SELECT 127
    ) controls;
  END IF;
  v_value := pg_catalog.translate(v_value, coalesce(v_controls, ''), '');
  IF p_allow_newline THEN
    v_value := pg_catalog.regexp_replace(v_value, ' {2,}', ' ', 'g');
    v_value := pg_catalog.regexp_replace(v_value, E'\n{3,}', E'\n\n', 'g');
  ELSE
    v_value := pg_catalog.regexp_replace(v_value, '[[:space:]]+', ' ', 'g');
  END IF;
  v_value := pg_catalog.btrim(v_value);
  IF v_value = '' THEN
    IF p_required THEN RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='profile_required_field'; END IF;
    RETURN NULL;
  END IF;
  IF pg_catalog.length(v_value) > p_max_length THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='profile_text_too_long';
  END IF;
  IF v_value ~* $pattern$<[[:space:]]*/?[[:space:]]*(script|iframe|svg|img|object|embed|link|meta)([[:space:]>]|$)|\m(javascript|vbscript)[[:space:]]*:|\mdata[[:space:]]*:[[:space:]]*text/html|\mon(error|load|click|mouseover)[[:space:]]*=|\m(src|href)[[:space:]]*=[[:space:]]*//|<[[:space:]]*/[[:space:]]*[a-z][^>]*>|<[[:space:]]*[a-z][a-z0-9-]*([[:space:]]+[^>]*)?>|%3c[[:space:]]*/?[[:space:]]*script|&lt;[[:space:]]*/?[[:space:]]*script|\\u0*03c[[:space:]]*/?[[:space:]]*script$pattern$ THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='profile_text_invalid';
  END IF;
  RETURN v_value;
END
$function$;

REVOKE ALL ON FUNCTION plp_app.clean_member_profile_text(text, integer, boolean, boolean)
  FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
