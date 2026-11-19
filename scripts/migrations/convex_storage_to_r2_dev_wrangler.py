#!/usr/bin/env python3
"""Transfer verified PLP Convex media to R2 DEV with Wrangler browser OAuth.

Avoids S3 keys. Performs full readback checksum before updating Supabase DEV
migration ledger. Source validation is shared with convex_storage_to_r2_dev.py.
Never writes to production.
"""
from __future__ import annotations
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import zipfile

from convex_storage_to_r2_dev import (
    ACCOUNT_ID, BUCKET, EXPECTED_APP_DOCS, EXPECTED_MEDIA, RUN_ID,
    StoragePreflightError, checksum_reader, zip_inventory,
    record_verified_in_supabase,
)

WRANGLER = ("npx", "--yes", "wrangler")
MISSING_PATTERNS = (
    "nosuchkey", "the specified key does not exist",
    "the specified object does not exist", "object not found",
    "r2 object not found",
)

class MigrationError(RuntimeError):
    pass

def exec_wrangler(*args, timeout=180, env=None):
    environment = os.environ.copy()
    environment["CLOUDFLARE_ACCOUNT_ID"] = ACCOUNT_ID
    if env:
        environment.update(env)
    try:
        return subprocess.run(WRANGLER + tuple(args), capture_output=True,
                              text=True, timeout=timeout, env=environment,
                              check=False)
    except FileNotFoundError:
        raise MigrationError("NODE_OR_NPX_NOT_INSTALLED") from None
    except subprocess.TimeoutExpired:
        raise MigrationError("CLOUDFLARE_CLI_TIMEOUT") from None

def require_authenticated_account():
    result = exec_wrangler("whoami")
    if result.returncode:
        raise MigrationError("WRANGLER_AUTH_REQUIRED_RUN_NPX_WRANGLER_LOGIN")
    if ACCOUNT_ID.lower() not in (result.stdout + result.stderr).lower():
        raise MigrationError("WRANGLER_WRONG_CLOUDFLARE_ACCOUNT")
    result = exec_wrangler("r2", "bucket", "info", BUCKET, "--json")
    if result.returncode or BUCKET not in result.stdout:
        raise MigrationError("WRANGLER_BUCKET_ACCESS_DENIED_OR_WRONG_ACCOUNT")

def missing_object(result):
    if result.returncode == 0:
        return False
    message = (result.stdout + "\n" + result.stderr).lower()
    return any(pattern in message for pattern in MISSING_PATTERNS)

def file_digest(path):
    with open(path, "rb") as f:
        return checksum_reader(f)

def verify_file(path, item):
    sha, size = file_digest(path)
    if sha != item["sha256"] or size != item["size"]:
        raise MigrationError("R2_READBACK_SHA256_OR_SIZE_MISMATCH")

def read_remote(key, destination):
    destination.unlink(missing_ok=True)
    result = exec_wrangler("r2", "object", "get", f"{BUCKET}/{key}",
                           "--remote", "--file", str(destination), timeout=300)
    if result.returncode == 0:
        if not destination.is_file():
            raise MigrationError("WRANGLER_GET_SUCCEEDED_WITHOUT_FILE")
        return True
    if missing_object(result):
        return False
    raise MigrationError("WRANGLER_R2_GET_ERROR_CHECK_AUTH_OR_NETWORK")

def transfer_verified(archive, item, temporary):
    """Resume verified objects, refuse conflicts, verify new uploads by readback."""
    key = item["r2_key"]
    source = temporary / "source.bin"
    readback = temporary / "readback.bin"
    source.unlink(missing_ok=True)
    readback.unlink(missing_ok=True)
    try:
        if read_remote(key, readback):
            verify_file(readback, item)
            return "already_verified"
        with archive.open(item["zip_path"]) as original, open(source, "wb") as target:
            os.chmod(source, 0o600)
            shutil.copyfileobj(original, target, 1024 * 1024)
        verify_file(source, item)
        result = exec_wrangler(
            "r2", "object", "put", f"{BUCKET}/{key}",
            "--remote", "--file", str(source),
            "--content-type", item["content_type"], timeout=900,
        )
        if result.returncode:
            raise MigrationError("WRANGLER_R2_UPLOAD_FAILED")
        if not read_remote(key, readback):
            raise MigrationError("R2_UPLOADED_OBJECT_NOT_READABLE")
        verify_file(readback, item)
        return "uploaded_and_verified"
    finally:
        source.unlink(missing_ok=True)
        readback.unlink(missing_ok=True)

def preflight(snapshot, prepared_dir):
    if not snapshot.is_file():
        raise MigrationError("SOURCE_ZIP_NOT_FOUND")
    try:
        manifest = json.loads((prepared_dir / "manifest.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise MigrationError("PREPARED_MANIFEST_MISSING_OR_INVALID") from None
    if (manifest.get("run_id") != RUN_ID
            or manifest.get("source_deployment") != "mellow-ermine-742"
            or manifest.get("total_documents") != EXPECTED_APP_DOCS
            or manifest.get("media_metadata_records") != EXPECTED_MEDIA):
        raise MigrationError("SOURCE_MANIFEST_MISMATCH")
    with snapshot.open("rb") as f:
        digest, _ = checksum_reader(f)
    if digest != manifest.get("snapshot_sha256"):
        raise MigrationError("SOURCE_ZIP_CHECKSUM_MISMATCH")
    entries, total = zip_inventory(snapshot)
    if len(entries) != EXPECTED_MEDIA or any(
            not x["r2_key"].startswith("convex/") for x in entries):
        raise MigrationError("SOURCE_INVENTORY_MISMATCH")
    return entries, total

def run(snapshot, prepared, execute):
    entries, total = preflight(snapshot, prepared)
    print(json.dumps({
        "environment": "PLP DEV ONLY", "bucket": BUCKET, "media": len(entries),
        "total_mib": round(total / 1048576, 2), "source_integrity": "PASS",
        "mode": "EXECUTE" if execute else "CHECK ONLY",
    }))
    if not execute:
        return
    require_authenticated_account()
    with tempfile.TemporaryDirectory(
            prefix="plp-r2-oauth-", dir=str(snapshot.parent)) as scratch:
        scratch_dir = Path(scratch)
        os.chmod(scratch_dir, 0o700)
        with zipfile.ZipFile(snapshot) as archive:
            for index, item in enumerate(entries, 1):
                status = transfer_verified(archive, item, scratch_dir)
                print(f"R2 DEV verified: {index}/{EXPECTED_MEDIA} ({status})",
                      flush=True)
    # No ledger update if any upload/readback failed.
    record_verified_in_supabase(entries)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--snapshot", type=Path, required=True)
    parser.add_argument("--prepared", type=Path)
    parser.add_argument("--execute", action="store_true")
    args = parser.parse_args()
    run(args.snapshot,
        args.prepared or args.snapshot.parent / "prepared-20261117",
        args.execute)

if __name__ == "__main__":
    try:
        main()
    except (MigrationError, StoragePreflightError) as exc:
        print(f"PLP DEV R2 CLI: {type(exc).__name__} {str(exc)}",
              file=sys.stderr)
        sys.exit(1)
    except Exception:
        print("PLP DEV R2 CLI: UNEXPECTED_FAILURE_NO_LEDGER_COMMIT_CONFIRMED",
              file=sys.stderr)
        sys.exit(1)
