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
  - plp_guard_convex_import_source_schema
  - plp_register_snapshot71_collection_inventory
- Dev schema: plp_migration (71 distinct names across two repository schemas plus one pinned snapshot inventory, raw import, media inventory,
  ID mapping and reconciliation) + plp_domain (9 initial relational tables).
- Both schemas are **private**; anon and authenticated do not have schema USAGE.
- Supabase prod has not been migrated. No Convex data has been copied.

## Important source-schema drift

- GitHub main has 67 Convex collections (including four new tournament tables).
- GitHub production/plp-canonical has 66 collections (including three Hermes
  collections absent from main).
- The private migration schema registers 71 distinct collection names and
  separately records the exact membership of each source version.
- The Nov 17 snapshot contains 71 application tables, 63,571 application
  documents, and 137 _storage metadata entries. Five additional tables not
  in canonical are hermesRuntimeControl and four new tournament tables.
- The snapshot-derived manifest is a strict name/count allowlist, **not** a
  verified source schema declaration. Deployment mellow-ermine-742 must be
  confirmed as PLP production before any remote import.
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

## Pin the user-verified snapshot inventory before private staging

The user's **read-only** preflight found five additional production collections
beyond the 66 declared in the canonical repository schema. The pinned inventory
file `known_snapshot_inventory_20261117.json` lists exactly 71 application
collections and checks 63,571 document records plus 137 storage metadata rows.

To re-run local preflight against the pinned snapshot and prepare private CSVs:

    ROOT="$HOME/Developer/teamsplitterplp-hermes-release"
    PRIVATE="$HOME/.plp-secure-export"
    git -C "$ROOT" fetch origin 'refs/heads/migration/plp-supabase-r2:refs/remotes/origin/migration/plp-supabase-r2'
    git -C "$ROOT" show 'origin/migration/plp-supabase-r2:scripts/migrations/convex_snapshot_preflight.py' > "$PRIVATE/preflight.py"
    git -C "$ROOT" show 'origin/migration/plp-supabase-r2:scripts/migrations/convex_snapshot_to_csv.py' > "$PRIVATE/prepare.py"
    git -C "$ROOT" show 'origin/migration/plp-supabase-r2:scripts/migrations/known_snapshot_inventory_20261117.json' > "$PRIVATE/known-inventory.json"
    python3 "$PRIVATE/preflight.py" --snapshot "$PRIVATE/plp-convex-prod.zip" --schema "$PRIVATE/schema-production.ts" --inventory "$PRIVATE/known-inventory.json" --brief
    python3 "$PRIVATE/prepare.py" --snapshot "$PRIVATE/plp-convex-prod.zip" --schema "$PRIVATE/schema-production.ts" --inventory "$PRIVATE/known-inventory.json" --output "$PRIVATE/prepared-20261117" --source-environment production --source-deployment mellow-ermine-742

Preflight `ready_for_private_import=true` only means **collection names and
record counts agree** with the pinned inventory. It does not independently
verify that mellow-ermine-742 is PLP production, nor validate each document
against the full source field schema. CSV generation is strictly local.
Do not send documents.csv or the ZIP to chat, GitHub, or public storage.

Only the brief preflight JSON and the small, **counts-only** prepare summary
may be shared for review. Do not execute the database commands below until
source deployment identity and secure DEV credentials are verified.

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
