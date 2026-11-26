BEGIN;
-- Operational document store for the Convex-compatible runtime (plp-runtime Edge Function).
-- Seeded from the immutable verified snapshot; compat_documents stays untouched as evidence.
CREATE TABLE IF NOT EXISTS plp_runtime.documents (
  collection_name text NOT NULL CHECK (collection_name ~ '^[A-Za-z][A-Za-z0-9_]*$'),
  convex_id text NOT NULL,
  creation_time_ms double precision NOT NULL,
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object' AND payload->>'_id' = convex_id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (collection_name, convex_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS plp_runtime_documents_id_idx ON plp_runtime.documents (convex_id);
CREATE INDEX IF NOT EXISTS plp_runtime_documents_payload_idx
  ON plp_runtime.documents USING gin (payload jsonb_path_ops);
ALTER TABLE plp_runtime.documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON plp_runtime.documents FROM PUBLIC, anon, authenticated;

INSERT INTO plp_runtime.documents (collection_name, convex_id, creation_time_ms, payload)
SELECT collection_name, convex_id, coalesce(creation_time_ms, (payload->>'_creationTime')::double precision), payload
FROM plp_runtime.compat_documents
ON CONFLICT (collection_name, convex_id) DO NOTHING;

-- Invalidation signal only: table names and counters, no document data.
CREATE TABLE IF NOT EXISTS public.plp_runtime_table_versions_v1 (
  table_name text PRIMARY KEY,
  version bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.plp_runtime_table_versions_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plp_runtime_table_versions_v1 FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.plp_runtime_table_versions_v1 TO anon, authenticated;
DROP POLICY IF EXISTS plp_runtime_table_versions_read ON public.plp_runtime_table_versions_v1;
CREATE POLICY plp_runtime_table_versions_read ON public.plp_runtime_table_versions_v1
  FOR SELECT TO anon, authenticated USING (true);

CREATE OR REPLACE FUNCTION plp_runtime.bump_table_version_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
BEGIN
  INSERT INTO public.plp_runtime_table_versions_v1 AS v (table_name, version, updated_at)
  VALUES (coalesce(NEW.collection_name, OLD.collection_name), 1, now())
  ON CONFLICT (table_name) DO UPDATE SET version = v.version + 1, updated_at = now();
  RETURN NULL;
END
$function$;
REVOKE ALL ON FUNCTION plp_runtime.bump_table_version_v1() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS plp_runtime_documents_version ON plp_runtime.documents;
CREATE TRIGGER plp_runtime_documents_version
  AFTER INSERT OR UPDATE OR DELETE ON plp_runtime.documents
  FOR EACH ROW EXECUTE FUNCTION plp_runtime.bump_table_version_v1();

DO $publication$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public' AND tablename = 'plp_runtime_table_versions_v1') THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.plp_runtime_table_versions_v1';
  END IF;
END
$publication$;
COMMIT;
