-- DEV-only operator attestation from previous Convex --prod export
-- plus canonical build:production URL corroboration. NOT a Vercel env audit.
update plp_migration.cutover_gates
set status='passed',
    notes='Owner affirmed Convex --prod export origin mellow-ermine-742; canonical production package build:production points to https://mellow-ermine-742.convex.cloud. Live Vercel deployment override not separately audited.',
    evidence_ref='masjaak/teamsplitterplp production/plp-canonical package.json build:production + owner export CLI',
    verified_at=now()
where gate_key='source_identity_verified' and status='blocked';
