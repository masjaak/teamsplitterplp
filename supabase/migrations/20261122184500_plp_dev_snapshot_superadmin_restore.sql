DO $restore$
DECLARE v_expected int;
BEGIN
  SELECT count(*) INTO v_expected
  FROM plp_runtime.compat_documents access_doc
  JOIN plp_runtime.compat_documents admin_doc
    ON admin_doc.collection_name='admins'
   AND admin_doc.payload->>'_id'=access_doc.payload->>'adminId'
  WHERE access_doc.collection_name='adminAccess'
    AND access_doc.payload->>'role'='superadmin' AND access_doc.payload->>'status'='active'
    AND admin_doc.payload->>'passwordHash' ~ '^[a-f0-9]{64}$'
    AND admin_doc.payload->>'salt' ~ '^[a-f0-9]{32}$'
    AND admin_doc.payload->>'username' ~ '^[a-z0-9._-]+$'
    AND admin_doc.payload->>'iterations' ~ '^[0-9]{1,7}(\.0+)?$'
    AND (admin_doc.payload->>'iterations')::numeric::integer BETWEEN 100000 AND 1000000;
  IF v_expected<>1 THEN RAISE EXCEPTION 'DEV superadmin credential source does not meet unique safety preflight'; END IF;
  IF EXISTS(
    SELECT 1 FROM plp_app.admins a
    JOIN plp_runtime.compat_documents d ON d.collection_name='admins'
      AND (d.payload->>'_id'=a.id OR d.payload->>'username'=a.username)
  ) THEN RAISE EXCEPTION 'DEV credential source collision'; END IF;

  INSERT INTO plp_app.admins(id,username,password_hash,salt,iterations,label,created_at_ms)
  SELECT d.payload->>'_id',d.payload->>'username',d.payload->>'passwordHash',
         d.payload->>'salt',(d.payload->>'iterations')::numeric::integer,
         COALESCE(NULLIF(d.payload->>'label',''),'PLP Admin'),
         COALESCE((d.payload->>'createdAt')::numeric::bigint,0)
  FROM plp_runtime.compat_documents x
  JOIN plp_runtime.compat_documents d ON d.collection_name='admins'
    AND d.payload->>'_id'=x.payload->>'adminId'
  WHERE x.collection_name='adminAccess' AND x.payload->>'role'='superadmin' AND x.payload->>'status'='active';

  INSERT INTO plp_app.admin_access(id,admin_id,role,status,permissions,created_at_ms,updated_at_ms)
  SELECT payload->>'_id',payload->>'adminId','superadmin','active',
         ARRAY(SELECT jsonb_array_elements_text(payload->'permissions')),
         COALESCE((payload->>'createdAt')::numeric::bigint,0),
         COALESCE((payload->>'updatedAt')::numeric::bigint,0)
  FROM plp_runtime.compat_documents
  WHERE collection_name='adminAccess' AND payload->>'role'='superadmin' AND payload->>'status'='active';

  IF NOT EXISTS (
    SELECT 1 FROM plp_app.admins a JOIN plp_app.admin_access x ON x.admin_id=a.id
    JOIN plp_runtime.compat_documents d ON d.collection_name='admins' AND d.payload->>'_id'=a.id
    WHERE x.role='superadmin' AND x.status='active'
  ) THEN RAISE EXCEPTION 'DEV snapshot superadmin restore failed'; END IF;
  -- No Convex sessions or legacy token material is copied.
END
$restore$;
    AND (admin_doc.payload->>'iterations')::integer BETWEEN 100000 AND 1000000;
  IF v_expected<>1 THEN RAISE EXCEPTION 'DEV superadmin credential source does not meet unique safety preflight'; END IF;
  IF EXISTS(
    SELECT 1 FROM plp_app.admins a
    JOIN plp_runtime.compat_documents d ON d.collection_name='admins'
      AND (d.payload->>'_id'=a.id OR d.payload->>'username'=a.username)
  ) THEN RAISE EXCEPTION 'DEV credential source collision'; END IF;

  INSERT INTO plp_app.admins(id,username,password_hash,salt,iterations,label,created_at_ms)
  SELECT d.payload->>'_id',d.payload->>'username',d.payload->>'passwordHash',
         d.payload->>'salt',(d.payload->>'iterations')::integer,
         COALESCE(NULLIF(d.payload->>'label',''),'PLP Admin'),
         COALESCE((d.payload->>'createdAt')::numeric::bigint,0)
  FROM plp_runtime.compat_documents x
  JOIN plp_runtime.compat_documents d ON d.collection_name='admins'
    AND d.payload->>'_id'=x.payload->>'adminId'
  WHERE x.collection_name='adminAccess' AND x.payload->>'role'='superadmin' AND x.payload->>'status'='active';

  INSERT INTO plp_app.admin_access(id,admin_id,role,status,permissions,created_at_ms,updated_at_ms)
  SELECT payload->>'_id',payload->>'adminId','superadmin','active',
         ARRAY(SELECT jsonb_array_elements_text(payload->'permissions')),
         COALESCE((payload->>'createdAt')::numeric::bigint,0),
         COALESCE((payload->>'updatedAt')::numeric::bigint,0)
  FROM plp_runtime.compat_documents
  WHERE collection_name='adminAccess' AND payload->>'role'='superadmin' AND payload->>'status'='active';

  IF NOT EXISTS (
    SELECT 1 FROM plp_app.admins a JOIN plp_app.admin_access x ON x.admin_id=a.id
    JOIN plp_runtime.compat_documents d ON d.collection_name='admins' AND d.payload->>'_id'=a.id
    WHERE x.role='superadmin' AND x.status='active'
  ) THEN RAISE EXCEPTION 'DEV snapshot superadmin restore failed'; END IF;
  -- No Convex sessions or legacy token material is copied.
END
$restore$;