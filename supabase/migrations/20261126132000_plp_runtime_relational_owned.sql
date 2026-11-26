BEGIN;
-- These collections are served from plp_app (plp-admin owned). Remove their stale runtime
-- copies so there is one source of truth; compat_documents keeps the verified snapshot.
DELETE FROM plp_runtime.documents
WHERE collection_name IN ('mabarSettings', 'merchSettings', 'communitySettings', 'communityInviteSettings',
  'teamCatalogSettings', 'adminSessions', 'adminAccess', 'admins');
COMMIT;
