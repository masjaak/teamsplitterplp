BEGIN;
-- Carry the remaining Convex admin identities (same ids, usernames and PBKDF2-SHA256 credentials
-- that plp-admin verifies identically) and their access rows into plp_app. Existing rows win.
-- iterations is cast via numeric because DEV snapshot numbers carry a fraction ("600000.0").
INSERT INTO plp_app.admins (id, username, password_hash, salt, iterations, label, created_at_ms, last_login_at_ms)
SELECT a.convex_id, a.payload->>'username', a.payload->>'passwordHash', a.payload->>'salt',
  (a.payload->>'iterations')::numeric::int, coalesce(a.payload->>'label', a.payload->>'username'),
  coalesce((a.payload->>'createdAt')::numeric, (a.payload->>'_creationTime')::numeric)::bigint,
  (a.payload->>'lastLoginAt')::numeric::bigint
FROM plp_runtime.compat_documents a
WHERE a.collection_name = 'admins'
  AND NOT EXISTS (SELECT 1 FROM plp_app.admins p WHERE p.id = a.convex_id OR p.username = a.payload->>'username');

INSERT INTO plp_app.admin_access (id, admin_id, role, status, permissions, created_at_ms, updated_at_ms)
SELECT x.convex_id, x.payload->>'adminId', x.payload->>'role', x.payload->>'status',
  coalesce(ARRAY(SELECT jsonb_array_elements_text(x.payload->'permissions')), '{}'),
  coalesce((x.payload->>'createdAt')::numeric, (x.payload->>'_creationTime')::numeric)::bigint,
  coalesce((x.payload->>'updatedAt')::numeric, (x.payload->>'_creationTime')::numeric)::bigint
FROM plp_runtime.compat_documents x
WHERE x.collection_name = 'adminAccess'
  AND EXISTS (SELECT 1 FROM plp_app.admins p WHERE p.id = x.payload->>'adminId')
  AND NOT EXISTS (SELECT 1 FROM plp_app.admin_access e WHERE e.id = x.convex_id OR e.admin_id = x.payload->>'adminId');

DO $check$
BEGIN
  IF EXISTS (
    SELECT 1 FROM plp_runtime.compat_documents a
    WHERE a.collection_name = 'admins'
      AND NOT EXISTS (SELECT 1 FROM plp_app.admins p WHERE p.username = a.payload->>'username'
        AND p.password_hash = a.payload->>'passwordHash' AND p.salt = a.payload->>'salt')
  ) THEN
    RAISE EXCEPTION 'An admin identity is missing or its credential differs from the source.';
  END IF;
END
$check$;
COMMIT;
