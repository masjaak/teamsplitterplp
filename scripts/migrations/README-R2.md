# PLP Convex file storage → Cloudflare R2 DEV (no production cutover)

This workflow migrates **binary file bytes** from a validated private Convex
snapshot ZIP on the owner's Mac into the private **plp-media-dev** R2 bucket.

- It reads the ZIP without extracting it into a public directory.
- It requires exactly 137 metadata entries and matching actual blob filenames.
- It verifies Convex source metadata size/SHA-256 where present.
- It uploads under \`convex/<original storage id>\` to preserve stable mappings.
- It downloads each R2 object to verify actual SHA-256 and byte count.
- Existing, matching objects are reused; conflicting objects stop the run
  without overwriting them.
- Only after **all** files verify does it update the 137 Supabase DEV media
  ledger entries to \`status='verified'\` inside one transaction.
- It NEVER changes \`plp-media-prod\` or the production PLP website.

## Prepare Cloudflare S3 credentials (owner action)

In Cloudflare Dashboard → R2 Object Storage → Manage R2 API Tokens:

1. Create an R2 S3-compatible API token with **Object Read & Write**.
2. Restrict the token to the single bucket **plp-media-dev**.
3. Copy the generated **Access Key ID** and **Secret Access Key** into a
   password manager. These credentials are shown at issuance and should not
   be sent to GitHub, chats, or committed in env files.
4. This is *not* the same as the main Cloudflare account API token.

Official guide: https://developers.cloudflare.com/r2/get-started/s3/

## 2026-11-18: storage ZIP source preflight blocker

The real ZIP is known to contain 137 _storage metadata records. The previous
script raised STORAGE_BLOB_MISSING on the first attempted mapping, before any
R2 credentials, upload or backend ledger change. The prior guess that
generated_schema.jsonl caused this particular error was **incorrect**:
STORAGE_BLOB_MISSING occurs before unrelated member-inventory checks.

Official Convex backup documentation generally specifies _storage/<id> for
storage file bytes, but the real ZIP layout has not yet been inspected.
Do not guess paths, copy storage metadata without bytes, or skip checks.

A dedicated offline, privacy-safe `diagnose_convex_storage_layout.py`
reports ONLY aggregate counts of storage files, direct-ID filename matches,
metadata SHA-256 vs actual ZIP member-byte matches, unique size matches,
and whether blobs appear absent. It **never** outputs real ZIP filenames,
storage IDs, member data, hashes, passwords, or URLs. This is the next action.

Copy and test this diagnostic on the owner's Mac, then run it on the private
ZIP with NO --execute and NO credentials. If all binary bytes are present but
named differently, fix the uploader using verified cryptographic mapping;
if absent, obtain a fresh complete backup. Do not run the R2 uploader until
the source mapping is resolved, and preserve the existing source ZIP.

## Run in private local environment

Run on the Mac that already holds the validated Convex snapshot:

    ROOT="$HOME/Developer/teamsplitterplp-hermes-release"
    PRIVATE="$HOME/.plp-secure-export"
    git -C "$ROOT" fetch origin 'refs/heads/migration/plp-supabase-r2:refs/remotes/origin/migration/plp-supabase-r2'
    git -C "$ROOT" show 'origin/migration/plp-supabase-r2:scripts/migrations/convex_storage_to_r2_dev.py' > "$PRIVATE/convex_storage_to_r2_dev.py"
    git -C "$ROOT" show 'origin/migration/plp-supabase-r2:scripts/migrations/test_convex_storage_to_r2_dev.py' > "$PRIVATE/test_convex_storage_to_r2_dev.py"
    "$PRIVATE/pg-venv/bin/python" -m pip install --disable-pip-version-check 'boto3>=1.35,<2'
    "$PRIVATE/pg-venv/bin/python" "$PRIVATE/test_convex_storage_to_r2_dev.py"
    "$PRIVATE/pg-venv/bin/python" "$PRIVATE/convex_storage_to_r2_dev.py" --snapshot "$PRIVATE/plp-convex-prod.zip"
    "$PRIVATE/pg-venv/bin/python" "$PRIVATE/convex_storage_to_r2_dev.py" --snapshot "$PRIVATE/plp-convex-prod.zip" --execute

If all tests and preflight checks are successful, the final command asks:

- Verified Convex deployment name: enter \`mellow-ermine-742\` only if it
  really is PLP production.
- R2 DEV Access Key ID: paste in the hidden input.
- R2 DEV Secret Access Key: paste in the hidden input.
- After verifying all R2 objects, paste the upper Supabase DEV Session Pooler
  connection URI template unchanged (including [YOUR-PASSWORD]).
- Enter the Supabase **pakloginpak-dev** database password at the separate
  hidden input.

The project refs are: DEV \`rlbyswuwtbhssbicgeao\`, PROD
\`suvtgnqkjbafvaqcnpes\`. Only DEV may be used.

Note: the R2 stage makes network uploads and readback GETs of the file bytes.
For a partially successful R2 transfer, rerunning the same script is designed
to resume verified objects without overwriting mismatched files. Recheck the
private Supabase ledger afterwards. Do not run production cutover here.

## Database verification (read-only)

Execute on Supabase DEV:

    select status, count(*)
    from plp_migration.media_objects
    where run_id='9285d269-f05e-41c3-92d7-353559a62d1f'::uuid
    group by status;

Expect \`verified | 137\` only after this migration, not merely after CSV import.

**This does not migrate current/latest writes after the Convex snapshot,
set up browser/public file access or replace Convex storage APIs.** Those are
separate release gates. Never delete the original ZIP or Convex deployment yet.
