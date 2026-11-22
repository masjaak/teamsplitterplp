-- Replay-safe: restore one source snapshot superadmin to isolated DEV login.
-- Never copy Convex adminSessions, plaintext passwords, or pending invitations.
-- This migration must not be run on PROD; PROD has its own bootstrapped account.
BEGIN;
INSERT INTO plp_app.admins(id,username,password_hash,salt,iterations,label,created_at_ms)
SELECT a.payload->>'_id',a.payload->>'username',a.payload->>'passwordHash',
       a.payload->>'salt',(a.payload->>'iterations')::numeric::integer,
       COALESCE(NULLIF(a.payload->>'label',''),'PLP Admin'),
       COALESCE((a.payload->>'createdAt')::numeric::bigint,0)
FROM plp_runtime.compat_documents x
JOIN plp_runtime.compat_documents a
 ON a.collection_name='admins' AND a.payload->>'_id'=x.payload->>'adminId'
WHERE x.collection_name='adminAccess' AND x.payload->>'role'='superadmin'
 AND x.payload->>'status'='active'
 AND a.payload->>'passwordHash' ~ '^[a-f0-9]{64}$'
 AND a.payload->>'salt' ~ '^[a-f0-9]{32}$'
 AND a.payload->>'iterations' ~ '^[0-9]{1,7}(\.0+)?$'
 AND (a.payload->>'iterations')::numeric::integer BETWEEN 100000 AND 1000000
ON CONFLICT DO NOTHING;
INSERT INTO plp_app.admin_access(id,admin_id,role,status,permissions,created_at_ms,updated_at_ms)
SELECT x.payload->>'_id',x.payload->>'adminId','superadmin','active',
 ARRAY(SELECT jsonb_array_elements_text(x.payload->'permissions')),
 COALESCE((x.payload->>'createdAt')::numeric::bigint,0),
 COALESCE((x.payload->>'updatedAt')::numeric::bigint,0)
FROM plp_runtime.compat_documents x
JOIN plp_app.admins a ON a.id=x.payload->>'adminId'
WHERE x.collection_name='adminAccess' AND x.payload->>'role'='superadmin' AND x.payload->>'status'='active'
ON CONFLICT DO NOTHING;
COMMIT;