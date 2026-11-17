# PLP Convex → Supabase + R2 migration (isolated branch)

This directory contains migration utilities only. It does **not** change the live
PLP website, merge a release branch, change Clerk identities, or switch backend
traffic. The canonical site currently uses TanStack Start + Convex + Clerk.

## Provisioned infrastructure (17 Nov 2026)

- Supabase dev: pakloginpak-dev (rlbyswuwtbhssbicgeao)
- Supabase prod: pakloginpak-prod (suvtgnqkjbafvaqcnpes)
- Cloudflare R2: plp-media-dev / plp-media-prod
- Dev-only migration history:
  - plp_convex_private_import_foundation
  - plp_domain_initial_relational_core
  - plp_source_schema_version_registry
- Dev schema: plp_migration (70 names across two schema versions, raw import, media inventory,
  ID mapping and reconciliation) + plp_domain (9 initial relational tables).
- Both schemas are **private**; anon and authenticated do not have schema USAGE.
- Supabase prod has not been migrated. No Convex data has been copied.

## Important source-schema drift

- GitHub main has 67 Convex collections (including four new tournament tables).
- GitHub production/plp-canonical has 66 collections (including three Hermes
  collections absent from main).
- The private migration schema registers 70 distinct collection names and
  separately records the exact membership of each source version.
- Choose the schema file from the same deployment/version as the snapshot;
  the converter writes a Git blob SHA to the run manifest for review.
- Repository schema and live Convex deployment schema may differ: inspect the
  actual snapshot inventory before committing to transformation or cutover.

## Read-only source check (run before attempting any import)

The Convex ZIP is only on the owner's Mac. The ChatGPT connector cannot read it.
Run this exact block on the owner's Mac; it fetches migration **code**, not private
data, and does not switch branches or deploy the website.

    ROOT="$HOME/Developer/teamsplitterplp-hermes-release"
    git -C "$ROOT" fetch origin production/plp-canonical migration/plp-supabase-r2
    git -C "$ROOT" show origin/migration/plp-supabase-r2:scripts/migrations/convex_snapshot_preflight.py > "$HOME/.plp-secure-export/convex_snapshot_preflight.py"
    git -C "$ROOT" show origin/production/plp-canonical:convex/schema.ts > "$HOME/.plp-secure-export/convex-production-schema.ts"
    python3 "$HOME/.plp-secure-export/convex_snapshot_preflight.py" --snapshot "$HOME/.plp-secure-export/plp-convex-prod.zip" --schema "$HOME/.plp-secure-export/convex-production-schema.ts" --brief

This prints only counts, source Git blob hash, and unexpected table names. It does
not print actual member records. Save or share the short result only. If
"ready_for_private_import" is false, stop: the export and repository schema
do not match. Even if true, confirm the source Convex deployment belongs to
PLP (the export was requested for deployment mellow-ermine-742). Matching
schema alone does NOT prove deployment identity.

## Get a source snapshot

Run only from an authenticated checkout targeting the **correct PLP Convex
production deployment**. Verify the deployment before export. The official CLI
supports production exports with included storage:

    npx convex export --prod --include-file-storage --path /secure/path/plp-snapshot.zip

This ZIP contains member and other private data. Do not upload it to ChatGPT,
GitHub, an unprotected drive or public blob storage. Use a private encrypted
local directory. Do not delete the source Convex deployment.

## Convert the snapshot locally (no network)

From the repository root:

    python3 scripts/migrations/convex_snapshot_to_csv.py \
      --schema convex/schema.ts \
      --snapshot /secure/path/plp-snapshot.zip \
      --output /secure/path/prepared-plp-import \
      --source-environment production \
      --source-deployment verified-production-deployment-name

Output:
- documents.csv: source records with original IDs and creation times
- storage_inventory.csv: metadata for Convex _storage files (not uploaded blobs)
- manifest.json: checksum, per-collection counts, run ID
- register_run.sql: entry for the private migration ledger

The script validates the real schema's collection names, but it does not
transform the documents or transmit anything.

## Load into development ONLY

Use a secure direct PostgreSQL connection to **pakloginpak-dev**, not
pakloginpak-prod. Do not put database passwords into source control.

After examining manifest.json and verifying its source and counts:

    psql "$PLP_DEV_DATABASE_URL" -v ON_ERROR_STOP=1 \
      -f /secure/path/prepared-plp-import/register_run.sql

    psql "$PLP_DEV_DATABASE_URL" -v ON_ERROR_STOP=1 \
      -c "\copy plp_migration.documents(run_id,collection_name,convex_id,creation_time_ms,payload) FROM '/secure/path/prepared-plp-import/documents.csv' WITH (FORMAT csv, HEADER true)"

    psql "$PLP_DEV_DATABASE_URL" -v ON_ERROR_STOP=1 \
      -c "\copy plp_migration.media_objects(run_id,convex_storage_id,mime_type,byte_count,status) FROM '/secure/path/prepared-plp-import/storage_inventory.csv' WITH (FORMAT csv, HEADER true)"

Important: this import is NOT idempotent for an existing run ID: use a distinct
run ID when retrying or implement a controlled staging/upsert protocol first.

Check imported counts against the manifest. Verify the identity mapping,
scheduled jobs and media separately. Do not perform production cutover merely
because these commands complete.

## Remaining work

- Export the real source snapshot (cannot be done by the ChatGPT Convex
  guidance connector; requires an authenticated Convex CLI/export endpoint).
- Fully transform 67 Convex collections into reviewed relational models.
- Import and checksum-verify file bytes into R2.
- Migrate Convex queries/mutations and Hermes/Guardian job ownership.
- Implement Clerk-compatible authorization, RLS policies, realtime behavior
  and frontend services.
- Run authenticated end-to-end tests and prepare a reversible production cutover.

**Never push snapshot ZIPs, private CSVs, database credentials or member
identity documents into Git.**
