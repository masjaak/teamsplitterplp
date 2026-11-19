#!/usr/bin/env python3
"""Read-only Convex snapshot preflight. Prints schema metadata, never member data.

The ZIP stays on the user's machine. This script does not extract the ZIP,
access the network, or write any source data.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys
from zipfile import ZipFile, BadZipFile

TABLE_RE = re.compile(r"^  ([A-Za-z][A-Za-z0-9_]*): defineTable\(", re.M)
ARCHIVE_TABLE_RE = re.compile(r"^([A-Za-z_][A-Za-z0-9_]*)/documents[.]jsonl$")


def fingerprint(path):
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(4 * 1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def read_schema(path):
    blob = path.read_bytes()
    source = blob.decode("utf-8")
    names = set(TABLE_RE.findall(source))
    if not names:
        raise ValueError("No defineTable entries found in schema file")
    git_hash = hashlib.sha1(
        b"blob " + str(len(blob)).encode("ascii") + b"\0" + blob
    ).hexdigest()
    return names, git_hash


def summarize(snapshot, schema, inventory_path=None):
    expected, git_blob_sha = read_schema(schema)
    inventory = None
    if inventory_path is not None:
        inventory = json.loads(inventory_path.read_text(encoding="utf-8"))
        if inventory.get("format") != "plp-convex-snapshot-collection-inventory-v1":
            raise ValueError("Unsupported inventory format")
        if inventory.get("base_schema_git_blob_sha") != git_blob_sha:
            raise ValueError("Inventory base schema does not match selected schema file")
        allowed = inventory.get("collection_names")
        additional = inventory.get("additional_collections")
        if not isinstance(allowed, list) or not isinstance(additional, list):
            raise ValueError("Malformed collection inventory")
        if not all(isinstance(n, str) and n.isidentifier() for n in allowed + additional):
            raise ValueError("Inventory contains an invalid collection identifier")
        if (len(allowed) != len(set(allowed))
                or set(allowed) != expected | set(additional)
                or set(additional) & expected
                or len(allowed) != inventory.get("expected_exported_application_collections")):
            raise ValueError("Inventory allowlist is not an exact extension of reference schema")
        expected = set(allowed)
    counts = {}
    systems = {}
    other_zip_members = 0
    names_seen = set()
    with ZipFile(snapshot, "r") as archive:
        for info in archive.infolist():
            if info.filename in names_seen:
                raise ValueError("Duplicate archive member paths found")
            names_seen.add(info.filename)
            matched = ARCHIVE_TABLE_RE.fullmatch(info.filename)
            if not matched:
                other_zip_members += 1
                continue
            collection = matched.group(1)
            if collection.startswith("_"):
                # Convex system metadata (for example _tables) is not a
                # user document and is not guaranteed to carry an _id.
                # Keep an inventory count, but validate _id only for
                # application collections. No system rows are printed.
                with archive.open(info) as handle:
                    systems[collection] = sum(1 for raw in handle if raw.strip())
                continue
            count = 0
            with archive.open(info) as handle:
                for position, raw in enumerate(handle, 1):
                    if not raw.strip():
                        continue
                    try:
                        entry = json.loads(raw)
                    except (UnicodeDecodeError, ValueError) as exc:
                        raise ValueError(
                            f"Unreadable JSON in {collection} at row {position}"
                        ) from exc
                    if not isinstance(entry, dict) or not isinstance(entry.get("_id"), str):
                        raise ValueError(
                            f"Invalid _id in {collection} at row {position}"
                        )
                    count += 1
            counts[collection] = count
    unexpected = sorted(set(counts) - expected)
    not_exported = sorted(expected - set(counts))
    inventory_count_match = True
    if inventory is not None:
        inventory_count_match = (
            len(counts) == inventory.get("expected_exported_application_collections")
            and sum(counts.values()) == inventory.get("expected_exported_application_documents")
            and all(systems.get(name) == count for name, count in
                    inventory.get("expected_system_table_counts", {}).items())
        )
    return {
        "snapshot_size_bytes": snapshot.stat().st_size,
        "snapshot_sha256": fingerprint(snapshot),
        "reference_schema_git_blob_sha": git_blob_sha,
        "explicit_inventory_used": inventory is not None,
        "inventory_counts_match": inventory_count_match,
        "approved_additional_tables": sorted(inventory.get("additional_collections", [])) if inventory else [],
        "reference_schema_table_count": len(expected),
        "exported_user_table_count": len(counts),
        "exported_user_document_count": sum(counts.values()),
        "exported_system_table_counts": systems,
        "exported_user_table_counts": dict(sorted(counts.items())),
        "unexpected_tables": unexpected,
        "schema_tables_not_in_snapshot": not_exported,
        "non_document_zip_entries": other_zip_members,
        "ready_for_private_import": not unexpected and inventory_count_match and (inventory is None or not not_exported),
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--snapshot", type=Path, required=True)
    ap.add_argument("--schema", type=Path, required=True)
    ap.add_argument("--inventory", type=Path,
                    help="Explicit snapshot collection allowlist tied to this exact schema")
    ap.add_argument("--brief", action="store_true", help="Only print safe migration readiness fields")
    args = ap.parse_args()
    result = summarize(args.snapshot, args.schema, args.inventory)
    if args.brief:
        result = {
            "ready_for_private_import": result["ready_for_private_import"],
            "exported_user_table_count": result["exported_user_table_count"],
            "exported_user_document_count": result["exported_user_document_count"],
            "exported_system_table_counts": result["exported_system_table_counts"],
            "reference_schema_table_count": result["reference_schema_table_count"],
            "reference_schema_git_blob_sha": result["reference_schema_git_blob_sha"],
            "unexpected_tables": result["unexpected_tables"],
            "approved_additional_tables": result["approved_additional_tables"],
            "inventory_counts_match": result["inventory_counts_match"],
            "schema_tables_not_in_snapshot": result["schema_tables_not_in_snapshot"],
        }
    print(json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True))
    if not result["ready_for_private_import"]:
        print("BLOCKED: snapshot table inventory/counts mismatch the chosen schema allowlist",
              file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (OSError, ValueError, BadZipFile) as exc:
        print(f"PREFLIGHT FAILED: {exc}", file=sys.stderr)
        raise SystemExit(1)
