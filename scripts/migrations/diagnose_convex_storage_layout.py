#!/usr/bin/env python3
"""Offline, privacy-preserving diagnostic for a Convex file-storage ZIP.

Output only counts and fixed, non-identifying labels: never filenames,
storage IDs, metadata records, blob contents, passwords, or URLs.
Does not access the network or modify the snapshot.
"""
from __future__ import annotations
import argparse
import base64
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import re
import sys
import zipfile

METADATA = "_storage/documents.jsonl"
NON_BLOBS = {METADATA, "_storage/generated_schema.jsonl"}
SHA64 = re.compile(r"[0-9a-fA-F]{64}\Z")


def parse_sha(value):
    if not isinstance(value, str) or not value:
        return None
    if SHA64.fullmatch(value):
        return value.lower()
    try:
        data = base64.b64decode(value + ("=" * (-len(value) % 4)),
                                altchars=b"-_", validate=True)
        if len(data) == 32:
            return data.hex()
    except (ValueError, base64.binascii.Error):
        pass
    return None


def analyze(source):
    with zipfile.ZipFile(source, "r") as zf:
        infos = [item for item in zf.infolist() if not item.is_dir()]
        members = [item.filename for item in infos]
        if len(members) != len(set(members)):
            raise ValueError("DUPLICATE_ZIP_ENTRIES")
        if METADATA not in members:
            raise ValueError("STORAGE_METADATA_MISSING")
        metadata = []
        with zf.open(METADATA) as handle:
            for line in handle:
                if not line.strip():
                    continue
                record = json.loads(line)
                if not isinstance(record, dict) or not isinstance(record.get("_id"), str):
                    raise ValueError("INVALID_STORAGE_METADATA")
                metadata.append(record)
        ids = [row["_id"] for row in metadata]
        if len(ids) != len(set(ids)):
            raise ValueError("DUPLICATE_STORAGE_IDS")
        actual_paths = set(members)
        media = [info for info in infos if info.filename.startswith("_storage/")
                 and info.filename not in NON_BLOBS]
        media_paths = {item.filename for item in media}
        exact = 0
        suffix = 0
        prefix = 0
        ext = 0
        hashes = Counter()
        lengths = Counter()
        for row in metadata:
            ident = row["_id"]
            exact += int("_storage/" + ident in actual_paths)
            suffix += int(any(path.endswith("/" + ident) or path.endswith("/" + ident + ".")
                              for path in media_paths))
            prefix += int(any(path.startswith("_storage/" + ident) for path in media_paths))
            ext += int(any(path.startswith("_storage/" + ident + ".") for path in media_paths))
            sha = parse_sha(row.get("sha256"))
            if sha:
                hashes[sha] += 1
            size = row.get("size")
            if isinstance(size, int) and not isinstance(size, bool) and size >= 0:
                lengths[size] += 1
        # Validate actual file content against sha256 metadata (no content logged).
        match_digests = set()
        matching_by_sha = 0
        by_size = Counter()
        candidate_bytes = 0
        for item in media:
            candidate_bytes += item.file_size
            by_size[item.file_size] += 1
            if not hashes:
                continue
            dig = hashlib.sha256()
            with zf.open(item) as handle:
                for part in iter(lambda: handle.read(1024 * 1024), b""):
                    dig.update(part)
            if dig.hexdigest() in hashes:
                match_digests.add(dig.hexdigest())
                matching_by_sha += 1
        unique_size_records = sum(1 for s, n in lengths.items()
                                  if n == 1 and by_size[s] == 1)
        actual_size_candidates = sum(by_size.get(s, 0) for s in lengths)
        status = "LAYOUT_UNDETERMINED"
        if len(media) == len(metadata) and exact == len(metadata):
            status = "ALL_BLOBS_FOUND_BY_ID"
        elif hashes and len(match_digests) == len(hashes) and len(hashes) == len(metadata):
            status = "ALL_BLOBS_FOUND_BY_SHA256"
        elif not media:
            status = "NO_BLOB_FILES_IN_STORAGE_FOLDER"
        return {
            "diagnostic": "plp-convex-storage-layout-v1",
            "source_zip_integrity": "readable",
            "metadata_records": len(metadata),
            "metadata_with_valid_sha256": sum(hashes.values()),
            "metadata_distinct_sha256": len(hashes),
            "metadata_with_valid_size": sum(lengths.values()),
            "metadata_distinct_sizes": len(lengths),
            "storage_folder_binary_candidates": len(media),
            "storage_folder_binary_bytes_mib": round(candidate_bytes / (1024 * 1024), 2),
            "exact_id_filename_matches": exact,
            "id_prefix_filename_matches": prefix,
            "id_extension_filename_matches": ext,
            "metadata_hashes_found_in_zip_blob_bytes": len(match_digests),
            "blob_candidates_matching_metadata_hash": matching_by_sha,
            "metadata_sizes_with_unique_blob_size_match": unique_size_records,
            "blob_candidates_with_a_metadata_size": actual_size_candidates,
            "non_storage_files_count": sum(1 for i in infos
                 if not i.filename.startswith("_storage/")),
            "assessment": status,
            "safe_to_share": True,
        }


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--snapshot", type=Path, required=True)
    opts = ap.parse_args()
    try:
        result = analyze(opts.snapshot)
        print(json.dumps(result, sort_keys=True, indent=2))
    except Exception as exc:
        # Only fixed labels, never raw exception (might include private paths).
        kind = type(exc).__name__
        allowed = {"DUPLICATE_ZIP_ENTRIES", "STORAGE_METADATA_MISSING",
                   "INVALID_STORAGE_METADATA", "DUPLICATE_STORAGE_IDS"}
        message = str(exc) if isinstance(exc, ValueError) and str(exc) in allowed else (
            "ZIP_READ_FAILED" if kind in ("BadZipFile", "OSError", "FileNotFoundError")
            else "DIAGNOSIS_FAILED")
        print("PLP ZIP DIAGNOSTIC BLOCKED: " + message, file=sys.stderr)
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
