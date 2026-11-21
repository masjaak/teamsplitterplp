#!/usr/bin/env python3
"""Read-only, privacy-safe comparison of Convex storage blobs in two exports."""
import argparse
import json
from pathlib import Path
import sys
from zipfile import BadZipFile

from convex_storage_to_r2_dev import StoragePreflightError, zip_inventory


def compare_exports(baseline: Path, fresh: Path):
    before, before_bytes = zip_inventory(baseline, enforce_expected_media=False)
    after, after_bytes = zip_inventory(fresh, enforce_expected_media=False)
    before_by_id = {item["id"]: item for item in before}
    after_by_id = {item["id"]: item for item in after}
    before_ids, after_ids = set(before_by_id), set(after_by_id)
    inserted = after_ids - before_ids
    deleted = before_ids - after_ids
    shared = before_ids & after_ids
    updated = {
        ident for ident in shared
        if any(before_by_id[ident][field] != after_by_id[ident][field]
               for field in ("size", "sha256", "content_type"))
    }
    return {
        "mode": "READ_ONLY",
        "scope": "Convex storage blob deltas",
        "objects": {
            "baseline": len(before),
            "fresh": len(after),
            "inserted": len(inserted),
            "updated": len(updated),
            "deleted": len(deleted),
            "unchanged": len(shared) - len(updated),
        },
        "bytes": {"baseline": before_bytes, "fresh": after_bytes},
        "sha256_verified": {"baseline": len(before), "fresh": len(after)},
        "note": "Every blob was checked against its source size and SHA-256. A new export must be taken under a write freeze; this report does not upload or sync media.",
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", type=Path, required=True)
    parser.add_argument("--fresh", type=Path, required=True)
    args = parser.parse_args()
    try:
        print(json.dumps(compare_exports(args.baseline, args.fresh), indent=2))
    except StoragePreflightError as exc:
        print("PLP STORAGE DELTA BLOCKED: " + exc.code, file=sys.stderr)
        raise SystemExit(1) from None
    except (OSError, BadZipFile, ValueError):
        print("PLP STORAGE DELTA BLOCKED: ZIP_OR_SOURCE_READ_ERROR", file=sys.stderr)
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
