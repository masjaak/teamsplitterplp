#!/usr/bin/env python3
"""Read-only PLP DEV R2 S3 diagnostic (no file upload, deletion, or private data).

Used only for bucket plp-media-dev in the pinned Cloudflare account.
Prints allowlisted S3 error code, HTTP status, argument category; never
prints cloud credentials, Cloudflare URLs, object names or raw messages.
"""
from __future__ import annotations
import getpass
import json
import re
import sys

from convex_storage_to_r2_dev import (
    BUCKET, r2_client, check_r2_credential_shape,
)

KNOWN_ERROR_HINTS = (
    ("credential access key has length", "ACCESS_KEY_LENGTH"),
    ("access key has length", "ACCESS_KEY_LENGTH"),
    ("access key length", "ACCESS_KEY_LENGTH"),
    ("access key id", "ACCESS_KEY_ID"),
    ("invalid argument: credential", "CREDENTIAL"),
    ("x-amz-security-token", "SESSION_TOKEN"),
    ("authorization", "AUTHORIZATION"),
    ("x-amz-credential", "CREDENTIAL"),
    ("max-keys", "MAX_KEYS"),
    ("maxkeys", "MAX_KEYS"),
    ("list-type", "LIST_TYPE"),
    ("prefix", "PREFIX"),
    ("endpoint", "ENDPOINT"),
    ("bucket", "BUCKET"),
    ("region", "REGION"),
)

def safe_result(stage, exception=None):
    if exception is None:
        return {"operation": stage, "outcome": "SUCCESS"}
    response = getattr(exception, "response", None)
    response = response if isinstance(response, dict) else {}
    error = response.get("Error", {})
    error = error if isinstance(error, dict) else {}
    code = error.get("Code", "unknown")
    if not isinstance(code, str) or re.fullmatch(r"[a-zA-Z0-9_-]{1,40}", code) is None:
        code = "unknown"
    status = response.get("ResponseMetadata", {}).get("HTTPStatusCode")
    if not isinstance(status, int) or not 100 <= status <= 599:
        status = 0
    raw_arg = error.get("ArgumentName", "")
    raw_msg = error.get("Message", "")
    # This is only inspected in local memory and NEVER printed. It may contain
    # private request details, signed headers, IDs or credential fragments.
    raw = " ".join(x for x in (raw_arg, raw_msg) if isinstance(x, str)).lower()
    hint = next((label for needle, label in KNOWN_ERROR_HINTS if needle in raw), "UNSPECIFIED")
    return {
        "operation": stage,
        "outcome": "S3_ERROR",
        "s3_code": code,
        "http_status": status,
        "argument_category": hint,
    }


def probe(client):
    results = []
    for label, method, kwargs in (
        ("LIST_MINIMAL", client.list_objects_v2, {"Bucket": BUCKET}),
        ("LIST_WITH_PREFIX", client.list_objects_v2, {
            "Bucket": BUCKET, "Prefix": "convex/", "MaxKeys": 1,
        }),
        ("HEAD_MISSING_SENTINEL", client.head_object, {
            "Bucket": BUCKET,
            "Key": "__plp_migration_diagnostic__/must-not-be-uploaded",
        }),
    ):
        try:
            method(**kwargs)
            results.append(safe_result(label))
        except Exception as exc:
            results.append(safe_result(label, exc))
    return results


def main():
    print("Cloudflare R2 S3 read-only diagnostic; bucket plp-media-dev only.")
    access = getpass.getpass("R2 DEV S3 Access Key ID (hidden): ").strip()
    secret = getpass.getpass("R2 DEV S3 Secret Access Key (hidden): ").strip()
    if not access or not secret or "://" in access or "://" in secret or "\n" in access or "\n" in secret:
        print("DIAGNOSTIC_BLOCKED: INPUT_MISSING_OR_NOT_S3_CREDENTIALS",file=sys.stderr)
        return 1
    shape = check_r2_credential_shape(access, secret)
    if shape != "STANDARD_R2_S3_KEY_SHAPE_OK":
        print(json.dumps({
            "project": "PLP DEV",
            "bucket": BUCKET,
            "read_only": True,
            "credential_shape": shape,
            "network_requests_sent": 0,
            "note": "Use the R2 S3 Access Key ID (32 hex) and Secret Access Key (64 hex) from the SAME token; never paste credentials into chat.",
        }, indent=2))
        return 0
    client = r2_client(access, secret)
    results = probe(client)
    print(json.dumps({
        "project": "PLP DEV",
        "bucket": "plp-media-dev",
        "read_only": True,
        "results": results,
        "note": "HEAD_MISSING_SENTINEL with S3 404 or NoSuchKey is an expected response",
    },indent=2))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception:
        print("DIAGNOSTIC_BLOCKED: CLIENT_INITIALIZATION_OR_LOCAL_EXCEPTION",
              file=sys.stderr)
        raise SystemExit(1) from None
