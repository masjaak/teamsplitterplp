# PLP Convex file storage → Cloudflare R2 DEV (no production cutover)

This workflow migrates **binary file bytes** from a validated private Convex
snapshot ZIP on the owner's Mac into the private **plp-media-dev** R2 bucket.

- It reads the ZIP without extracting it into a public directory.
- It requires exactly 137 metadata entries and a one-to-one mapping to blob filenames.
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

## 2026-11-18: real snapshot layout resolved

The owner's privacy-preserving diagnostic of the actual ZIP confirms:
- 137 metadata entries, all with size and SHA-256.
- 137 actual binary ZIP members (158.34 MiB total).
- 0 bare _storage/<id> paths; 137 names begin _storage/<id>.
- 137 contents match source hashes and sizes; 74 distinct hashes (duplicate
  binary content is expected and must not collapse separate storage IDs).

The uploader now resolves either exact _storage/<id> or exactly one
_storage/<id>.<extension> for each stored file. It refuses ambiguities, missing
or extra files, and validates the SHA-256 and size of every resolved blob.
R2 object keys deliberately remain extension-free convex/<id>, preserving
the original source ID independent of ZIP filename. Added synthetic tests
for extension names, duplicated content, hash mismatch and ambiguous suffixes.

Next: refresh both scripts locally, run all 11 offline synthetic tests and
then the real ZIP CHECK ONLY preflight. Only if local_integrity=PASS should
the owner run --execute to copy to the private DEV bucket. All secrets
remain hidden local inputs. Production must not be switched yet; backend
parity and final source delta sync remain mandatory release blockers.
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
