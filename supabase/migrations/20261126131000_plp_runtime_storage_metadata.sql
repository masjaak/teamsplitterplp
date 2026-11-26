BEGIN;
-- Allow Convex system tables (_storage, _scheduled_functions) in the runtime store.
ALTER TABLE plp_runtime.documents DROP CONSTRAINT IF EXISTS documents_collection_name_check;
ALTER TABLE plp_runtime.documents ADD CONSTRAINT documents_collection_name_check
  CHECK (collection_name ~ '^_?[A-Za-z][A-Za-z0-9_]*$');
-- _creationTime uses the registry copy time; the original upload time is not in the registry.
-- Convex `_storage` metadata for files already copied to R2 (convex/<storageId>), from the verified registry.
INSERT INTO plp_runtime.documents (collection_name, convex_id, creation_time_ms, payload)
SELECT '_storage', m.convex_storage_id, extract(epoch FROM m.copied_at) * 1000,
  jsonb_build_object(
    '_id', m.convex_storage_id,
    '_creationTime', extract(epoch FROM m.copied_at) * 1000,
    'size', m.byte_count,
    'sha256', encode(decode(m.sha256, 'hex'), 'base64'),
    'contentType', m.mime_type
  )
FROM plp_runtime.media_assets m
WHERE m.r2_object_key = 'convex/' || m.convex_storage_id
ON CONFLICT (collection_name, convex_id) DO NOTHING;
COMMIT;
