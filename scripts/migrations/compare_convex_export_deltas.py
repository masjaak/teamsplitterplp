#!/usr/bin/env python3
"""Offline privacy-safe delta inventory for two Convex export ZIPs.

This DOES NOT apply a delta, write to Supabase, delete files, or enable
production cutover. It proves only aggregate ID/content differences
between a pinned snapshot and a fresh source export.
"""
import argparse
import hashlib
import json
import re
import sys
from pathlib import Path
from zipfile import ZipFile, BadZipFile

COLLECTION_PATH = re.compile(r"^([A-Za-z][A-Za-z0-9_]*)/documents\.jsonl$")
SCHEMA_PATH = re.compile(r"^([A-Za-z][A-Za-z0-9_]*)/generated_schema\.jsonl$")
SAFE_COLLECTION_NAME = re.compile(r"^[A-Za-z][A-Za-z0-9_]*$")
META_FILE = "_storage/documents.jsonl"


class DeltaError(ValueError):
    """Fixed code only. Never include IDs, ZIP paths or document values."""


def stable_fingerprint(document):
    def normalize_numbers(value):
        if isinstance(value, dict):
            return {key: normalize_numbers(item) for key, item in value.items()}
        if isinstance(value, list):
            return [normalize_numbers(item) for item in value]
        if isinstance(value, float) and value.is_integer():
            return int(value)
        return value

    canonical = json.dumps(normalize_numbers(document), sort_keys=True, ensure_ascii=False,
                           separators=(",", ":"), allow_nan=False)
    return hashlib.sha256(canonical.encode("utf-8")).digest()


def inventory(zip_path, expected_collections=None):
    if not zip_path.is_file():
        raise DeltaError("ZIP_NOT_FOUND")
    by_collection = {}
    with ZipFile(zip_path) as zf:
        paths = [name for name in zf.namelist() if not name.endswith("/")]
        if len(set(paths)) != len(paths):
            raise DeltaError("DUPLICATE_ZIP_MEMBERS")
        for name in paths:
            match = COLLECTION_PATH.fullmatch(name)
            if not match and name != META_FILE:
                continue
            collection = "_storage" if name == META_FILE else match.group(1)
            if collection in by_collection:
                raise DeltaError("DUPLICATE_COLLECTION")
            rows = {}
            with zf.open(name) as stream:
                for raw in stream:
                    if not raw.strip():
                        continue
                    try:
                        doc = json.loads(raw)
                        ident = doc.get("_id")
                        if not isinstance(ident, str) or not ident:
                            raise ValueError()
                        if ident in rows:
                            raise DeltaError("DUPLICATE_DOCUMENT_ID")
                        rows[ident] = stable_fingerprint(doc)
                    except (ValueError, TypeError, KeyError) as exc:
                        if isinstance(exc, DeltaError):
                            raise
                        raise DeltaError("UNREADABLE_DOCUMENT_ROW") from None
            by_collection[collection] = rows
    if expected_collections is not None:
        unknown = set(by_collection) - set(expected_collections) - {"_storage"}
        if unknown:
            raise DeltaError("UNKNOWN_COLLECTIONS_IN_ZIP")
        for c in expected_collections:
            by_collection.setdefault(c, {})
    return by_collection


def schema_inventory(zip_path, expected_collections=None):
    if not zip_path.is_file():
        raise DeltaError("ZIP_NOT_FOUND")
    schemas = {}
    with ZipFile(zip_path) as zf:
        paths = [name for name in zf.namelist() if not name.endswith("/")]
        if len(set(paths)) != len(paths):
            raise DeltaError("DUPLICATE_ZIP_MEMBERS")
        for name in paths:
            match = SCHEMA_PATH.fullmatch(name)
            if not match:
                continue
            collection = match.group(1)
            if collection in schemas:
                raise DeltaError("DUPLICATE_COLLECTION_SCHEMA")
            digest = hashlib.sha256()
            with zf.open(name) as stream:
                for raw in stream:
                    if not raw.strip():
                        continue
                    try:
                        schema = json.loads(raw)
                        canonical = json.dumps(
                            schema, sort_keys=True, ensure_ascii=False,
                            separators=(",", ":"), allow_nan=False,
                        )
                    except (ValueError, TypeError):
                        raise DeltaError("UNREADABLE_SCHEMA_ROW") from None
                    digest.update(canonical.encode("utf-8"))
                    digest.update(b"\n")
            schemas[collection] = digest.digest()
    if expected_collections is not None and set(schemas) != set(expected_collections):
        raise DeltaError("SOURCE_SCHEMA_COLLECTION_SET_MISMATCH")
    return schemas


def compare_schema_inventories(before, after):
    before_collections, after_collections = set(before), set(after)
    inserted = after_collections - before_collections
    deleted = before_collections - after_collections
    shared = before_collections & after_collections
    changed = sum(before[name] != after[name] for name in shared)
    return {
        "baseline": len(before),
        "fresh": len(after),
        "inserted": len(inserted),
        "changed": changed,
        "deleted": len(deleted),
        "unchanged": len(shared) - changed,
    }


def compare_collections(before, after):
    rows = []
    for name in sorted(set(before) | set(after)):
        old, new = before.get(name, {}), after.get(name, {})
        ids_old, ids_new = set(old), set(new)
        inserted_ids = ids_new - ids_old
        deleted_ids = ids_old - ids_new
        shared = ids_old & ids_new
        changed = sum(old[x] != new[x] for x in shared)
        rows.append({
            "collection": name,
            "old": len(ids_old),
            "new": len(ids_new),
            "inserted": len(inserted_ids),
            "updated": changed,
            "deleted": len(deleted_ids),
            "unchanged": len(shared) - changed,
        })
    return rows


def validate_manifest_collection_counts(baseline, expected_counts):
    for collection, expected in expected_counts.items():
        if len(baseline.get(collection, {})) != expected:
            raise DeltaError("BASELINE_COLLECTION_COUNT_MISMATCH")


def summarize_deltas(rows):
    application = [row for row in rows if row["collection"] != "_storage"]
    storage = next((row for row in rows if row["collection"] == "_storage"), {})
    count_fields = ("old", "new", "inserted", "updated", "deleted", "unchanged")
    return {
        "collections": len(application),
        "totals": {key: sum(row[key] for row in application) for key in count_fields},
        "storage_metadata": {key: storage.get(key, 0) for key in count_fields},
        "by_collection": application,
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--baseline", type=Path, required=True)
    p.add_argument("--fresh", type=Path, required=True)
    p.add_argument("--manifest", type=Path,
                   help="Pinned non-PII 71-collection manifest JSON")
    p.add_argument("--data-only", action="store_true",
                   help="Compare document contents without requiring generated_schema.jsonl baselines")
    opts = p.parse_args()
    try:
        expected = None
        expected_counts = None
        if opts.manifest:
            manifest = json.loads(opts.manifest.read_text("utf-8"))
            entries = manifest.get("collections") if isinstance(manifest, dict) else None
            if not isinstance(entries, list) or len(entries) != 71:
                raise DeltaError("SOURCE_MANIFEST_INVALID")
            expected_counts = {}
            for entry in entries:
                if not isinstance(entry, dict):
                    raise DeltaError("SOURCE_MANIFEST_INVALID")
                name, count = entry.get("name"), entry.get("sourceDocuments")
                if (not isinstance(name, str) or SAFE_COLLECTION_NAME.fullmatch(name) is None
                        or name in expected_counts or type(count) is not int or count < 0):
                    raise DeltaError("SOURCE_MANIFEST_INVALID")
                expected_counts[name] = count
            if (sum(expected_counts.values()) != 63571
                    or manifest.get("totalDocuments") != 63571):
                raise DeltaError("SOURCE_MANIFEST_INVALID")
            expected = set(expected_counts)
        original = inventory(opts.baseline, expected)
        latest = inventory(opts.fresh, expected)
        results = compare_collections(original, latest)
        if expected is not None:
            older_count = sum(len(original.get(x, {})) for x in expected)
            if older_count != 63571:
                raise DeltaError("BASELINE_SNAPSHOT_COUNT_MISMATCH")
            validate_manifest_collection_counts(original, expected_counts)
        if opts.data_only:
            summary = summarize_deltas([row for row in results if row["collection"] != "_storage"])
            summary["storage_metadata_comparison"] = "EXCLUDED"
        else:
            original_schemas = schema_inventory(opts.baseline, expected)
            latest_schemas = schema_inventory(opts.fresh, expected)
            summary = summarize_deltas(results)
            summary["source_schemas"] = compare_schema_inventories(original_schemas, latest_schemas)
        print(json.dumps({
            "mode": "READ_ONLY_DATA_ONLY" if opts.data_only else "READ_ONLY",
            "scope": "PLP Convex production snapshot deltas",
            **summary,
            "note": (
                "Content fingerprints include all fields. Schema and storage metadata are not compared in data-only mode. "
                "A new export must be taken under a write freeze. A delta report is not a completed sync."
                if opts.data_only else
                "Content fingerprints include all fields. _storage counts describe metadata only, not blob bytes. "
                "A new export must be taken under a write freeze. A delta report is not a completed sync."
            ),
        }, indent=2))
    except (DeltaError, OSError, BadZipFile, ValueError) as exc:
        code = str(exc) if isinstance(exc, DeltaError) else "ZIP_OR_MANIFEST_READ_ERROR"
        print("PLP CONVEX DELTA BLOCKED: " + code, file=sys.stderr)
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
