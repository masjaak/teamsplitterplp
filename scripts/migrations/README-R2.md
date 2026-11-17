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
## 18 Nov 2026: S3 connection blocker isolated

Cloudflare connected account API confirmed the `plp-media-dev` bucket
exists in APAC; a non-personal probe object was created, read and deleted
successfully through the connected Cloudflare REST API. Listing
`convex/` objects found **zero** migrated objects. Supabase DEV media
ledger still lists **137 pending**.

The local user's previous boto3 uploader gave `R2_S3_OPERATION` after
entering S3 credentials, before printing the first uploaded/verified object.
This **does not imply** the bucket is broken: connector REST access and
independent local S3 credentials use separate auth. The prior error reporter
suppressed the exact phase and Cloudflare S3 error code.

The updated uploader now tests S3 Object Read access via the supported
`ListObjectsV2` call (not the older `HeadBucket` probe), and on
failure reports only `R2_STAGE`, sanitized `S3_CODE`, HTTP status and
exception class. It never prints credentials, private storage IDs, URLs or
member data. It still targets only `plp-media-dev` and verifies every
byte by SHA-256 readback.

If this stage fails, diagnose the **R2 S3 credential pair**:
- `LIST_OBJECTS` with `InvalidAccessKeyId` or `SignatureDoesNotMatch`
  means wrong/revoked/mismatched credentials.
- `AccessDenied` generally means incorrect token permissions or bucket
  scope. It must have Object Read & Write restricted to `plp-media-dev`.
- `NoSuchBucket` means the S3 request is not reaching the intended
  bucket/account. The bucket's existence was independently verified.
- `HEAD_OBJECT` after successful LIST_OBJECTS indicates a different
  object operation failure. Do not broadly reset credentials until
  the exact code is known.

The local ZIP remains necessary: the connected Cloudflare API can administer
R2, but it cannot read the owner's private file bytes on the Mac. Do not
upload the ZIP, secret tokens or private member data to GitHub/ChatGPT.

## 18 Nov 2026: S3 ListObjectsV2 HTTP 400

The owner's local boto3 SDK returned
`R2_STAGE=LIST_OBJECTS S3_CODE=InvalidArgument HTTP=400`
for `ListObjectsV2(Bucket=plp-media-dev,Prefix=convex/,MaxKeys=1)`.
Cloudflare documents support for all three parameters, and account REST
checks show the DEV bucket exists and is empty. **Do not assume the key
pair is invalid**, overwrite the bucket, or bypass checksum checks.

Run the added **read-only** `diagnose_r2_s3_dev.py` with local hidden S3
credentials. It tries (1) minimal ListObjectsV2, (2) list with prefix/maxkeys,
and (3) HEAD on a guaranteed diagnostic-only absent object. It never uploads,
deletes, reads the source ZIP, or attempts Supabase writes. It prints only
the allowlisted S3 error code, HTTP status and argument category derived
without showing the raw, potentially sensitive server error message.

If the sanitized category is `AUTHORIZATION` or `CREDENTIAL`, verify that
the user copied actual Cloudflare R2 S3 Access Key ID and corresponding Secret
Access Key (not a Cloudflare account API token). `SESSION_TOKEN` indicates
temporary S3 credentials needing a third session token. These are possible
interpretations, not diagnoses until the local probe returns results.

Use the diagnostic before the next --execute attempt; do not repeatedly try
the upload without changing the identified cause.

## 18 Nov 2026: three read-only S3 operations all reject with HTTP 400

Local diagnostic output (sanitized) confirmed LIST_MINIMAL,
LIST_WITH_PREFIX and HEAD_MISSING_SENTINEL all failed with HTTP 400;
both listing requests returned InvalidArgument. That rules out Prefix and
MaxKeys as sole causes. No objects were uploaded.

Cloudflare R2 long-lived S3 API token credentials use a 32-character
hex Access Key ID (token ID) and a 64-character hex Secret Access Key
(SHA-256 of the token value). The account ID is NOT the S3 Access Key ID.
Entering the 64-char secret at the Access Key prompt can produce
InvalidArgument on all S3 operations. Another possibility is pasting a
Cloudflare general API token or temporary S3 credentials (session-token
required) instead of the two long-lived S3 values.

The uploader and diagnostic now check the key/secret **shapes locally,
without printing values or issuing network requests**. Failure categories
include ACCESS_AND_SECRET_KEYS_APPEAR_SWAPPED,
ACCOUNT_ID_USED_INSTEAD_OF_ACCESS_KEY, ACCESS_KEY_NOT_32_HEX and
SECRET_KEY_NOT_64_HEX. Correct shapes do not prove token validity;
Cloudflare policy, token pairing and account scope still must be verified.

Important: Do not auto-swap credentials or weaken server-side authentication.
If the shape checks pass but InvalidArgument persists, investigate the
Cloudflare S3 service error using the sanitized argument-category classifier;
do not copy raw response headers or credentials to chat/GitHub.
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
