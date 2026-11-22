-- Read-only. Execute separately against DEV (rlbyswuwtbhssbicgeao) and PROD
-- (suvtgnqkjbafvaqcnpes) after connecting with an authorized Supabase session.
SELECT gate_key,status,notes,evidence_ref,verified_at
FROM plp_migration.cutover_gates
ORDER BY gate_key;

SELECT status,count(*) AS gate_count
FROM plp_migration.cutover_gates
GROUP BY status
ORDER BY status;
