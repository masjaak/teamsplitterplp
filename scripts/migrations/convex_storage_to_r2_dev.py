#!/usr/bin/env python3
"""Private, resumable Convex ZIP -> Cloudflare R2 DEV media migration.

No secrets or file payloads are uploaded to GitHub/ChatGPT. Exact destination
is the PLP DEV bucket. Full SHA-256 verification by R2 readback is mandatory.
The Supabase migration ledger is updated only after ALL media are verified.

Python 3.9+; install 'boto3>=1.35,<2' into existing private pg-venv.
"""
from __future__ import annotations

import argparse
import base64
import getpass
import hashlib
import json
from pathlib import Path
import re
import sys
import zipfile

BUCKET = "plp-media-dev"
ACCOUNT_ID = "65fb03db407b74efcf6b3949a394becd"
RUN_ID = "9285d269-f05e-41c3-92d7-353559a62d1f"
EXPECTED_MEDIA = 137
EXPECTED_APP_DOCS = 63571
STORAGE_ID = re.compile(r"^[A-Za-z0-9_-]{1,256}$")
# Convex ZIPs can carry generated type metadata in collection folders.
# This is NOT a stored user file and must not be transferred to R2.
NON_BLOB_STORAGE_FILES = {
    "_storage/documents.jsonl",
    "_storage/generated_schema.jsonl",
}


class StoragePreflightError(ValueError):
    """A code-only failure. Never include a private storage ID/path."""
    def __init__(self, code):
        self.code = code
        super().__init__(code)


class R2CredentialShapeError(ValueError):
    """Static non-secret failure category for common R2 S3 input errors."""
    def __init__(self, code):
        self.code = code
        super().__init__(code)


def check_r2_credential_shape(access_key, secret_key):
    """Only test standard long-lived R2 S3 key formats, never print raw values.

    This importer intentionally does not support temporary session credentials.
    Cloudflare R2 account/user S3 keys normally have a 32-hex-character
    access-key ID and 64-hex-character secret.
    """
    a = access_key.strip()
    b = secret_key.strip()
    if not a or not b:
        return "CREDENTIAL_MISSING"
    if len(a) == 64 and len(b) == 32:
        return "ACCESS_AND_SECRET_KEYS_APPEAR_SWAPPED"
    if a.lower() == ACCOUNT_ID.lower():
        return "ACCOUNT_ID_USED_INSTEAD_OF_ACCESS_KEY"
    if re.fullmatch(r"[0-9a-fA-F]{32}", a) is None:
        return "ACCESS_KEY_NOT_32_HEX"
    if re.fullmatch(r"[0-9a-fA-F]{64}", b) is None:
        return "SECRET_KEY_NOT_64_HEX"
    if a == b:
        return "ACCESS_AND_SECRET_KEYS_IDENTICAL"
    return "STANDARD_R2_S3_KEY_SHAPE_OK"


class R2StepError(Exception):
    """Keep the S3 error object private; report only fixed phase and code."""
    def __init__(self, phase, original):
        self.phase = phase
        self.original = original
        super().__init__(phase)


def s3_call(phase, func, *args, **kwargs):
    try:
        return func(*args, **kwargs)
    except Exception as exc:
        raise R2StepError(phase, exc) from None


def safe_r2_error(exc):
    """Return only allowlisted stage, sanitized service code and HTTP status.

    No exception message, URL, storage key, key ID, password, or member data.
    """
    steps = {
        "LIST_OBJECTS", "HEAD_OBJECT", "UPLOAD_OBJECT",
        "READBACK_OBJECT", "LEDGER_WRITE",
    }
    stage = exc.phase if isinstance(exc, R2StepError) and exc.phase in steps else "UNKNOWN"
    underlying = exc.original if isinstance(exc, R2StepError) else exc
    response = getattr(underlying, "response", None)
    response = response if isinstance(response, dict) else {}
    error = response.get("Error", {})
    error = error if isinstance(error, dict) else {}
    code = error.get("Code", "unknown")
    if not isinstance(code, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,40}", code):
        code = "unknown"
    meta = response.get("ResponseMetadata", {})
    meta = meta if isinstance(meta, dict) else {}
    http = meta.get("HTTPStatusCode", 0)
    http = http if isinstance(http, int) and 100 <= http <= 599 else 0
    cls = type(underlying).__name__
    if cls not in {
        "ClientError", "EndpointConnectionError", "ConnectTimeoutError",
        "ReadTimeoutError", "SSLError", "NoCredentialsError",
        "PartialCredentialsError", "HTTPClientError",
    }:
        cls = "other"
    return f"R2_STAGE={stage} S3_CODE={code} HTTP={http} ERROR_CLASS={cls}"


def checksum_reader(reader):
    digest = hashlib.sha256()
    size = 0
    for chunk in iter(lambda: reader.read(1024 * 1024), b""):
        digest.update(chunk)
        size += len(chunk)
    return digest.hexdigest(), size


def expected_hash(value):
    if not value:
        return None
    if not isinstance(value, str):
        raise StoragePreflightError("STORAGE_HASH_FIELD_WRONG_TYPE")
    if re.fullmatch(r"[a-fA-F0-9]{64}", value):
        return value.lower()
    try:
        # Convex metadata hashes can be standard Base64 or URL-safe Base64.
        # Normalize absent padding without changing the decoded digest.
        padded = value + "=" * (-len(value) % 4)
        decoded = base64.b64decode(padded, altchars=b"-_", validate=True)
    except (ValueError, base64.binascii.Error) as exc:
        raise StoragePreflightError("STORAGE_HASH_ENCODING_INVALID") from exc
    if len(decoded) != 32:
        raise StoragePreflightError("STORAGE_HASH_LENGTH_INVALID")
    return decoded.hex()


def resolve_storage_blob_path(storage_id, archive_members):
    """Resolve the exact or extension-bearing Convex ZIP entry, fail-closed.

    Production diagnostics confirmed 137/137 files are prefixed with
    '_storage/<storage_id>.' (not bare IDs). Never guess by hash alone:
    duplicated byte content across IDs is legitimate (74 unique digests).
    """
    base = "_storage/" + storage_id
    candidates = [name for name in archive_members
                  if name == base or (
                      name.startswith(base + ".")
                      and "/" not in name[len(base) + 1:]
                      and len(name) > len(base) + 1
                  )]
    if len(candidates) == 0:
        raise StoragePreflightError("STORAGE_BLOB_MISSING")
    if len(candidates) != 1:
        raise StoragePreflightError("STORAGE_BLOB_FILENAME_AMBIGUOUS")
    return candidates[0]


def zip_inventory(snapshot, enforce_expected_media=True):
    with zipfile.ZipFile(snapshot) as archive:
        names = archive.namelist()
        if len(names) != len(set(names)):
            raise StoragePreflightError("ZIP_DUPLICATE_ENTRIES")
        metadata_path = "_storage/documents.jsonl"
        if metadata_path not in names:
            raise StoragePreflightError("ZIP_STORAGE_METADATA_MISSING")
        entries = []
        ids = set()
        with archive.open(metadata_path) as file:
            for raw in file:
                if not raw.strip():
                    continue
                m = json.loads(raw)
                if not isinstance(m, dict) or not isinstance(m.get("_id"), str):
                    raise StoragePreflightError("STORAGE_METADATA_DOCUMENT_INVALID")
                ident = m["_id"]
                if not STORAGE_ID.fullmatch(ident) or ident in ids:
                    raise StoragePreflightError("STORAGE_ID_INVALID_OR_DUPLICATE")
                ids.add(ident)
                entry_path = resolve_storage_blob_path(ident, names)
                size = m.get("size")
                if size is not None and (isinstance(size, bool)
                                         or not isinstance(size, int) or size < 0):
                    raise StoragePreflightError("STORAGE_SIZE_FIELD_INVALID")
                content_type = m.get("contentType") or "application/octet-stream"
                if not isinstance(content_type, str) or "\r" in content_type or "\n" in content_type:
                    raise StoragePreflightError("STORAGE_CONTENT_TYPE_INVALID")
                entries.append({
                    "id": ident,
                    "zip_path": entry_path,
                    "expected_size": size,
                    "expected_sha256": expected_hash(m.get("sha256")),
                    "content_type": content_type,
                })
        if enforce_expected_media and len(entries) != EXPECTED_MEDIA:
            raise StoragePreflightError("STORAGE_METADATA_COUNT_NOT_137")
        known_blobs = {entry["zip_path"] for entry in entries}
        observed_blobs = {
            name for name in names
            if name.startswith("_storage/") and not name.endswith("/")
            and name not in NON_BLOB_STORAGE_FILES
        }
        if len(known_blobs) != len(entries) or known_blobs != observed_blobs:
            raise StoragePreflightError("STORAGE_BLOB_INVENTORY_MISMATCH")
        total_bytes = 0
        for item in entries:
            with archive.open(item["zip_path"]) as f:
                actual_sha, actual_size = checksum_reader(f)
            if item["expected_size"] is not None and item["expected_size"] != actual_size:
                raise StoragePreflightError("STORAGE_BLOB_SIZE_MISMATCH")
            if item["expected_sha256"] and item["expected_sha256"] != actual_sha:
                raise StoragePreflightError("STORAGE_BLOB_HASH_MISMATCH")
            item["size"] = actual_size
            item["sha256"] = actual_sha
            item["r2_key"] = f"convex/{item['id']}"
            total_bytes += actual_size
    return entries, total_bytes


def r2_client(access_key, secret):
    shape = check_r2_credential_shape(access_key, secret)
    if shape != "STANDARD_R2_S3_KEY_SHAPE_OK":
        raise R2CredentialShapeError(shape)
    import boto3
    from botocore.config import Config
    return boto3.client(
        "s3",
        endpoint_url=f"https://{ACCOUNT_ID}.r2.cloudflarestorage.com",
        aws_access_key_id=access_key,
        aws_secret_access_key=secret,
        region_name="auto",
        config=Config(signature_version="s3v4", s3={"addressing_style": "path"},
                      retries={"max_attempts": 3, "mode": "standard"}),
    )


def verify_r2_bytes(client, item):
    with_client = s3_call("READBACK_OBJECT", client.get_object,
                          Bucket=BUCKET, Key=item["r2_key"])
    stream = with_client["Body"]
    try:
        sha, size = checksum_reader(stream)
    finally:
        stream.close()
    if sha != item["sha256"] or size != item["size"]:
        raise RuntimeError("Remote R2 file checksum/size mismatch")
    return True


def ensure_r2_files(client, snapshot, entries):
    from boto3.s3.transfer import TransferConfig
    transfer = TransferConfig(use_threads=False)
    with zipfile.ZipFile(snapshot) as archive:
        for position, item in enumerate(entries, start=1):
            key = item["r2_key"]
            try:
                head = s3_call("HEAD_OBJECT", client.head_object,
                               Bucket=BUCKET, Key=key)
            except R2StepError as err:
                response = getattr(err.original, "response", {})
                response = response if isinstance(response, dict) else {}
                code = response.get("Error", {}).get("Code", "")
                if code in ("404", "NoSuchKey", "NotFound"):
                    head = None
                else:
                    raise
            if head is not None:
                if (int(head["ContentLength"]) != item["size"]
                        or head.get("Metadata", {}).get("sha256") != item["sha256"]):
                    raise RuntimeError("Existing R2 object conflicts with snapshot; refusing overwrite")
            else:
                with archive.open(item["zip_path"]) as file:
                    s3_call(
                        "UPLOAD_OBJECT", client.upload_fileobj,
                        file, BUCKET, key,
                        ExtraArgs={
                            "ContentType": item["content_type"],
                            "Metadata": {"sha256": item["sha256"]},
                        },
                        Config=transfer,
                    )
            verify_r2_bytes(client, item)
            print(f"Verified R2 objects: {position}/{len(entries)}", flush=True)


def record_verified_in_supabase(entries):
    import psycopg
    from import_prepared_to_supabase_dev_psycopg import read_dev_connection
    env = read_dev_connection()
    with psycopg.connect(
        host=env["PGHOST"],
        port=int(env["PGPORT"]),
        dbname=env["PGDATABASE"],
        user=env["PGUSER"],
        password=env["PGPASSWORD"],
        sslmode="require",
        connect_timeout=20,
    ) as conn:
        with conn.cursor() as cur:
            cur.execute("select pg_advisory_xact_lock(hashtext(%s))",
                        ("plp-media-dev-verification",))
            cur.execute(
                "select count(*),count(*) filter (where status='verified') "
                "from plp_migration.media_objects where run_id=%s::uuid",
                (RUN_ID,))
            count, already_verified = cur.fetchone()
            if count != EXPECTED_MEDIA:
                raise ValueError("Supabase DEV media ledger count mismatch")
            for item in entries:
                cur.execute(
                    """UPDATE plp_migration.media_objects
                       SET r2_bucket=%s, r2_object_key=%s, mime_type=%s,
                           byte_count=%s, sha256=%s, status='verified',
                           error_detail=NULL, updated_at=now()
                       WHERE run_id=%s::uuid AND convex_storage_id=%s
                         AND (status='pending' OR
                              (status='verified' AND r2_bucket=%s
                               AND r2_object_key=%s AND sha256=%s))""",
                    (BUCKET, item["r2_key"], item["content_type"], item["size"],
                     item["sha256"], RUN_ID, item["id"], BUCKET,
                     item["r2_key"], item["sha256"]),
                )
                if cur.rowcount != 1:
                    raise ValueError("Supabase media entry missing/conflicting")
            cur.execute(
                "select count(*) from plp_migration.media_objects "
                "where run_id=%s::uuid and status='verified' and r2_bucket=%s",
                (RUN_ID, BUCKET),
            )
            if cur.fetchone()[0] != EXPECTED_MEDIA:
                raise ValueError("Not all Supabase media records reconciled")
    print("R2 DEV MEDIA VERIFIED: 137/137 source files uploaded and readback-verified.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--snapshot", type=Path, required=True)
    parser.add_argument("--prepared", type=Path,
                        help="Prepared private CSV folder (default: next to ZIP)")
    parser.add_argument("--execute", action="store_true")
    args = parser.parse_args()
    if not args.snapshot.is_file():
        raise FileNotFoundError("Local Convex snapshot ZIP not found")
    prepared_dir = args.prepared or args.snapshot.parent / "prepared-20261117"
    manifest = json.loads((prepared_dir / "manifest.json").read_text(encoding="utf-8"))
    if (manifest.get("run_id") != RUN_ID
            or manifest.get("source_deployment") != "mellow-ermine-742"
            or manifest.get("total_documents") != EXPECTED_APP_DOCS
            or manifest.get("media_metadata_records") != EXPECTED_MEDIA):
        raise StoragePreflightError("SOURCE_MANIFEST_MISMATCH")
    with args.snapshot.open("rb") as file:
        source_sha256, _ = checksum_reader(file)
    if source_sha256 != manifest.get("snapshot_sha256"):
        raise StoragePreflightError("SOURCE_ARCHIVE_HASH_MISMATCH")
    entries, total_bytes = zip_inventory(args.snapshot)
    print(json.dumps({
        "destination": BUCKET,
        "source_storage_files": len(entries),
        "total_mib": round(total_bytes / 1024 / 1024, 2),
        "local_integrity": "PASS",
        "mode": "EXECUTE" if args.execute else "CHECK ONLY",
    }, indent=2))
    if not args.execute:
        return
    print("PLP source ZIP checksum matches previously imported verified snapshot.")
    key = getpass.getpass("Cloudflare R2 DEV Access Key ID (hidden): ").strip()
    secret = getpass.getpass("Cloudflare R2 DEV Secret Access Key (hidden): ").strip()
    if not key or not secret:
        raise ValueError("Missing R2 S3 API credentials")
    client = r2_client(key, secret)
    # Bucket was independently verified through Cloudflare's account API.
    # Use an S3 operation that tests the *local* S3 credentials plus the
    # Object Read permission required by the migration. ListObjectsV2
    # is supported by R2 and is safer than relying on HeadBucket semantics.
    s3_call("LIST_OBJECTS", client.list_objects_v2,
            Bucket=BUCKET, Prefix="convex/", MaxKeys=1)
    ensure_r2_files(client, args.snapshot, entries)
    record_verified_in_supabase(entries)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # Never print a secret, URL, source payload or untrusted exception text.
        if isinstance(exc, R2StepError):
            print("PLP MEDIA MIGRATION BLOCKED: " + safe_r2_error(exc)
                  + ". No production changes; do not share credentials.",
                  file=sys.stderr)
            raise SystemExit(1) from None
        name = type(exc).__name__
        s3_code = getattr(exc, "response", {}).get("Error", {}).get("Code", "")
        safe_s3_codes = {
            "AccessDenied", "InvalidAccessKeyId", "SignatureDoesNotMatch",
            "NoSuchBucket", "ExpiredToken", "InvalidToken", "RequestTimeTooSkewed",
        }
        if s3_code in safe_s3_codes:
            category = "R2_" + s3_code
        elif name in ("OSError", "FileNotFoundError", "BadZipFile"):
            category = "SNAPSHOT_IO_OR_FORMAT"
        elif isinstance(exc, StoragePreflightError):
            category = exc.code
        elif isinstance(exc, R2CredentialShapeError):
            category = "R2_S3_CREDENTIALS_" + exc.code
        elif isinstance(exc, ValueError):
            category = "SNAPSHOT_OR_INPUT_VALIDATION"
        elif name in ("OperationalError", "InterfaceError"):
            category = "DEV_DATABASE_CONNECTION"
        elif name == "ClientError":
            category = "R2_S3_OPERATION"
        else:
            category = "TRANSFER_OR_CHECKSUM_FAILURE"
        print("PLP MEDIA MIGRATION BLOCKED: " + category
              + ". Keep ZIP safe; never retry using PROD.", file=sys.stderr)
        raise SystemExit(1) from None
