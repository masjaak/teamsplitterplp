BEGIN;
-- Consolidates DEV 20261120013555 + 20261120024659 (final DEV definition) for PROD.

CREATE TABLE IF NOT EXISTS public.plp_public_portal_status_stream_v1 (
  id text PRIMARY KEY CHECK (id='current'),
  portal_status text,
  portal_message text,
  portal_subtext text,
  updated_at_ms double precision NOT NULL
);
ALTER TABLE public.plp_public_portal_status_stream_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plp_public_portal_status_stream_v1 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.plp_public_portal_status_stream_v1 TO anon,authenticated;
DROP POLICY IF EXISTS plp_public_portal_status_stream_v1_read
  ON public.plp_public_portal_status_stream_v1;
CREATE POLICY plp_public_portal_status_stream_v1_read
  ON public.plp_public_portal_status_stream_v1
  FOR SELECT TO anon,authenticated USING (true);

INSERT INTO public.plp_public_portal_status_stream_v1 (
  id,portal_status,portal_message,portal_subtext,updated_at_ms
)
SELECT 'current',payload->>'portalStatus',payload->>'portalMessage',payload->>'portalSubtext',
  (extract(epoch FROM clock_timestamp())*1000)::double precision
FROM plp_app.mabar_settings
ORDER BY (payload->>'createdAt')::numeric,id
LIMIT 1
ON CONFLICT (id) DO UPDATE SET
  portal_status=EXCLUDED.portal_status,
  portal_message=EXCLUDED.portal_message,
  portal_subtext=EXCLUDED.portal_subtext,
  updated_at_ms=EXCLUDED.updated_at_ms;

CREATE OR REPLACE FUNCTION plp_runtime.sync_public_portal_status_stream_v1()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE settings_row plp_app.mabar_settings%ROWTYPE;
BEGIN
  SELECT * INTO settings_row FROM plp_app.mabar_settings
    ORDER BY (payload->>'createdAt')::numeric,id LIMIT 1;
  IF NOT FOUND THEN
    DELETE FROM public.plp_public_portal_status_stream_v1 WHERE id='current';
  ELSE
    INSERT INTO public.plp_public_portal_status_stream_v1 (
      id,portal_status,portal_message,portal_subtext,updated_at_ms
    ) VALUES (
      'current',settings_row.payload->>'portalStatus',
      settings_row.payload->>'portalMessage',settings_row.payload->>'portalSubtext',
      (extract(epoch FROM clock_timestamp())*1000)::double precision
    )
    ON CONFLICT (id) DO UPDATE SET
      portal_status=EXCLUDED.portal_status,
      portal_message=EXCLUDED.portal_message,
      portal_subtext=EXCLUDED.portal_subtext,
      updated_at_ms=EXCLUDED.updated_at_ms;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$function$;

REVOKE ALL ON FUNCTION plp_runtime.sync_public_portal_status_stream_v1()
  FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS plp_app_mabar_settings_public_status_v1 ON plp_app.mabar_settings;
CREATE TRIGGER plp_app_mabar_settings_public_status_v1
  AFTER INSERT OR UPDATE OR DELETE ON plp_app.mabar_settings
  FOR EACH ROW EXECUTE FUNCTION plp_runtime.sync_public_portal_status_stream_v1();

DO $publication$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public'
      AND tablename='plp_public_portal_status_stream_v1') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.plp_public_portal_status_stream_v1';
  END IF;
END
$publication$;

CREATE OR REPLACE FUNCTION public.plp_public_portal_status_v1()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
    'portalStatus',s.portal_status,
    'portalMessage',s.portal_message,
    'portalSubtext',s.portal_subtext
  ))
  FROM public.plp_public_portal_status_stream_v1 s
  WHERE s.id='current'
  LIMIT 1
$function$;
REVOKE ALL ON FUNCTION public.plp_public_portal_status_v1()
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.plp_public_portal_status_v1()
  TO anon,authenticated;

COMMIT;
