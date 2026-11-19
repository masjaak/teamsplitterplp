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
- Supabase PROD already has the pinned 2026-11-17 raw import and private runtime copy (63,571 documents, 71 collections) plus 137 media registry entries. This is historical staging data, **not** proof the live backend has switched.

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

## Mac without Homebrew / psql: use Python-only importer (recommended)

The owner reported 'brew: command not found' and 'psql is missing' on the Intel Mac.
The existing import was blocked BEFORE any data was transferred. Instead of
installing a full PostgreSQL CLI toolchain, use the new psycopg-based importer
in a private Python virtual environment.

Run these from the owner's Mac:

    ROOT="$HOME/Developer/teamsplitterplp-hermes-release"
    PRIVATE="$HOME/.plp-secure-export"
    git -C "$ROOT" fetch origin 'refs/heads/migration/plp-supabase-r2:refs/remotes/origin/migration/plp-supabase-r2'
    git -C "$ROOT" show 'origin/migration/plp-supabase-r2:scripts/migrations/import_prepared_to_supabase_dev_psycopg.py' > "$PRIVATE/import_prepared_to_supabase_dev_psycopg.py"
    git -C "$ROOT" show 'origin/migration/plp-supabase-r2:scripts/migrations/test_import_prepared_to_supabase_dev_psycopg.py' > "$PRIVATE/test_import_prepared_to_supabase_dev_psycopg.py"
    python3 -m venv "$PRIVATE/pg-venv"
    "$PRIVATE/pg-venv/bin/python" -m pip install --disable-pip-version-check 'psycopg[binary]>=3.2,<3.4'
    "$PRIVATE/pg-venv/bin/python" "$PRIVATE/test_import_prepared_to_supabase_dev_psycopg.py"
    "$PRIVATE/pg-venv/bin/python" "$PRIVATE/import_prepared_to_supabase_dev_psycopg.py" --prepared "$PRIVATE/prepared-20261117" --execute

The original importer file import_prepared_to_supabase_dev.py must remain in
$PRIVATE next to the new importer (it contains the already-tested CSV
preflight and strict PostgreSQL DEV URI validation). Fetch that file from the
same branch if it is absent.

At the interactive prompts:
1. Independently verify 'mellow-ermine-742' really is the PLP production
   Convex deployment, then type its name to continue.
2. From Supabase 'pakloginpak-dev' → Connect → Session pooler, copy the
   Connection string (the upper field, not 'Copy all' parameters).
3. Paste the connection string **unchanged**, including '[YOUR-PASSWORD]',
   into the **hidden** URI prompt. Do not attempt to URL-encode the password
   or replace the template placeholder yourself.
4. At the *second hidden prompt*, enter the database password of
   **pakloginpak-dev** separately. Special characters are supported as-is.
   If forgotten, reset only the DEV project's password through the dashboard.
5. Do not paste passwords or full connection URIs into ChatGPT, GitHub,
   screenshots, or unprotected shell commands.

One transactional PostgreSQL connection imports all 71 collections and
137 storage metadata rows, checks counts, and commits once. Any validation or
COPY error rolls back the entire transaction. It does not transfer 137 media
file bytes to R2. Production remains unchanged.

## Load verified local CSVs into Supabase DEV only

The snapshot has already been prepared locally in
`$HOME/.plp-secure-export/prepared-20261117` with run ID
`9285d269-f05e-41c3-92d7-353559a62d1f`. Do not export it again.

First independently confirm `mellow-ermine-742` is the intended live PLP
Convex production deployment. The pinned 71-table inventory and source name
cannot alone establish ownership of a live deployment.

Use the **single-transaction importer**, not the older manual register_run.sql
and separate \copy commands: that older sequence can leave partially
imported records.

1. Fetch the latest importer and its synthetic tests into the private local
   directory. Do not `git checkout`, `git push`, or commit private CSVs.
2. Run its Python unit tests and then its no-network `--prepared` check.
3. Ensure `psql` is installed (`brew install libpq` and put the libpq bin
   directory on your PATH if needed).
4. In the Supabase dashboard, open the **pakloginpak-dev** project and choose
   Connect → Session pooler → URI. Use its database password; never put it
   in chat, logs, shell history or repository.
5. Run `import_prepared_to_supabase_dev.py --prepared ... --execute`. The
   script prompts for the URI using hidden terminal input; its URL validation
   rejects connections to other Supabase project refs and the transaction
   checks all 71 collection counts before committing.
6. Verify the exact imported counts through Supabase MCP read-only SQL.

The DEV project ref is `rlbyswuwtbhssbicgeao`.
The PROD project ref `suvtgnqkjbafvaqcnpes` must NEVER be used for this import.

The importer requires explicit `--execute`; without it, only private CSV
counts and manifest are validated locally. It refuses duplicate run IDs.
Do not repeat an import after success. Stop on any error and investigate the
error first.

**No data is sent to GitHub or ChatGPT**. This intentionally imports private
source JSON to a locked-down Supabase DEV schema over a password-protected TLS
PostgreSQL connection. It does not migrate R2 file bytes, implement auth,
transform application tables, or change production traffic.

## Verified domain projection (Supabase DEV only)

Nine initial relational tables have been populated in a **single transaction**
from the imported source JSON using source-preserving Convex IDs and FK checks.
The mapping SQL is committed in project_core9_dev.sql, and is a ONE-SHOT
replay on a clean DEV database. Do not execute a second time on populated
tables. It is not a complete representation of all source fields or tables.

Source vs. typed row counts (independently queried from Supabase DEV):

- profiles: 873
- rooms: 8
- players: 412
- tournaments: 12
- tournamentStages: 22
- tournamentParticipants: 256
- tournamentMatches: 2,638
- publicReviews: 75
- landingImageAssets: 7
- Total: 4,303 typed rows. All nine source counts equal target counts.

The other 62 source collections remain in plp_migration.documents as original
JSONB records. Do not claim that this domain projection completes application
query/mutation migration.

## Cloudflare R2 media transfer

See README-R2.md for bucket-scoped S3 credential setup, local SHA-256
preflight, private 137-file transfer, full remote readback verification and
atomic Supabase DEV media ledger updates.

The pinned snapshot's 137 objects have already been uploaded to both R2 buckets.
On 2026-11-19, direct Cloudflare inventory verified 137 objects and 166,028,343
bytes in **each** bucket, with zero missing keys, size differences or ETag
differences. Both Supabase registries contain 137 SHA-256 metadata entries.
The PROD cutover ledger records independent full remote SHA-256 readback for
the pinned PROD snapshot. **A new live Convex delta and any changed media
must still be imported and verified before cutover.** Do not re-upload
pinned files indiscriminately or treat snapshot proof as final live sync.

## Cutover readiness gates

The private table plp_migration.cutover_gates is fail-closed. Verified live
on 2026-11-19: 4 of 11 gates passed in DEV and PROD, 7 blocked. Passed:
source_identity_verified, raw_snapshot_import, core_domain_projection,
r2_file_bytes_verified. Blocked: all_collections_modeled,
clerk_auth_rls_verified, app_backend_replaced, hermes_guardian_jobs_verified,
source_deltas_synced, full_e2e_regression_verified, rollback_plan_verified.
Clerk PROD now has the role=authenticated session claim, but this is **not**
a completed Clerk Third-Party Auth integration or live JWT acceptance test.
Supabase PROD has no deployed Edge Functions. Production app remains Convex.
Re-run scripts/migrations/verify_plp_snapshot_runtime_integrity.sql via the
Supabase SQL connector against each project to check historical parity, private
media registry integrity, dispatcher OFF and 11/11 cutover conditions. Passing
snapshot parity does **not** override blocked gates.
No source deletion, backend cutover, or scheduler handover is authorized.

## Remaining work

- Preserve the verified historical DEV/PROD import and full R2 snapshot; avoid a second import.
- Complete relational domain model, indexes, and all Convex query/mutation/realtime adapters.
- Configure and test Clerk Third-Party Auth in Supabase DEV and PROD with
  authentic user tokens; prove owner, non-owner, admin, unauthenticated access.
- Move Hermes/Guardian scheduler ownership with leases, deduplication and
  externally observable no-double-send tests; keep new dispatchers OFF until then.
- Take a fresh private Convex production export under a planned write freeze;
  reconcile INSERT/UPDATE/DELETE and media deltas idempotently.
- Run full production-like authenticated browser E2E, load checks, failback drill,
  and reversible release checklist before switching traffic.
- Only after all 11/11 gates passed, cut over behind a reversible release flag.
  Retain Convex data intact through the rollback window.

**Never push snapshot ZIPs, private CSVs, database credentials or member
identity documents into Git.**
