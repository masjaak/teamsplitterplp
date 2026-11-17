#!/usr/bin/env python3
"""Prepare a PRIVATE Convex snapshot as CSV for the PLP Supabase import schema.

This script does not connect to Convex or Supabase and never uploads data.
It reads only files inside an official Convex ZIP export, without extraction.
Python 3.10+ standard library only.
"""
import argparse
import csv
import hashlib
import os
import json
from pathlib import Path
import re
import sys
import uuid
import zipfile

SCHEMA_PATTERN = re.compile(r"^  ([A-Za-z][A-Za-z0-9_]*): defineTable\(", re.M)
DOC_PATTERN = re.compile(r"^([^/]+)/documents\.jsonl$")


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def documents(archive, name):
    with archive.open(name) as fh:
        for line_no, line in enumerate(fh, 1):
            if not line.strip():
                continue
            item = json.loads(line)
            if not isinstance(item, dict) or not isinstance(item.get("_id"), str):
                raise ValueError(f"Invalid Convex document in {name}:{line_no}")
            yield item


def sql_string(text):
    return "'" + text.replace("'", "''") + "'"


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--snapshot", required=True, type=Path)
    ap.add_argument("--schema", type=Path, default=Path("convex/schema.ts"))
    ap.add_argument("--output", required=True, type=Path)
    ap.add_argument("--source-deployment", required=True)
    ap.add_argument("--source-environment", required=True,
                    choices=["production", "development"])
    ap.add_argument("--run-id", default=None)
    args = ap.parse_args()
    os.umask(0o077)  # Snapshot CSV may contain private member data.
    run_id = str(uuid.UUID(args.run_id)) if args.run_id else str(uuid.uuid4())

    if args.output.exists() and any(args.output.iterdir()):
        raise RuntimeError("Output directory is not empty; refusing to overwrite")
    schema_bytes = args.schema.read_bytes()
    allowed = set(SCHEMA_PATTERN.findall(schema_bytes.decode("utf-8")))
    if not allowed:
        raise RuntimeError("No Convex tables found in source schema")
    if not args.snapshot.is_file():
        raise FileNotFoundError(args.snapshot)

    args.output.mkdir(mode=0o700, parents=True, exist_ok=True)
    args.output.chmod(0o700)
    totals = {name: 0 for name in sorted(allowed)}
    media_count = 0
    with zipfile.ZipFile(args.snapshot) as zf:
        names = zf.namelist()
        if len(set(names)) != len(names):
            raise ValueError("ZIP contains duplicate names")
        with (args.output / "documents.csv").open("w", newline="", encoding="utf8") as out_docs, \
             (args.output / "storage_inventory.csv").open("w", newline="", encoding="utf8") as out_media:
            writer = csv.writer(out_docs)
            media_writer = csv.writer(out_media)
            writer.writerow(["run_id", "collection_name", "convex_id",
                             "creation_time_ms", "payload"])
            media_writer.writerow(["run_id", "convex_storage_id",
                                   "mime_type", "byte_count", "status"])
            for name in sorted(names):
                match = DOC_PATTERN.match(name)
                if not match:
                    continue
                collection = match.group(1)
                if collection == "_storage":
                    for entry in documents(zf, name):
                        media_writer.writerow([run_id, entry["_id"],
                                                entry.get("contentType") or "",
                                                entry.get("size") or "", "pending"])
                        media_count += 1
                    continue
                if collection.startswith("_"):
                    continue
                if collection not in allowed:
                    raise ValueError(f"Unknown source table {collection}")
                for entry in documents(zf, name):
                    writer.writerow([run_id, collection, entry["_id"],
                                     entry.get("_creationTime", ""),
                                     json.dumps(entry, ensure_ascii=False, separators=(",", ":"))])
                    totals[collection] += 1

    schema_git_blob_sha = hashlib.sha1(
        b"blob " + str(len(schema_bytes)).encode("ascii") + b"\0" + schema_bytes
    ).hexdigest()
    manifest = {
        "run_id": run_id,
        "environment": args.source_environment,
        "source_deployment": args.source_deployment,
        "snapshot_sha256": sha256(args.snapshot),
        "schema_sha256": hashlib.sha256(schema_bytes).hexdigest(),
        "schema_git_blob_sha": schema_git_blob_sha,
        "collections": len(allowed),
        "total_documents": sum(totals.values()),
        "media_metadata_records": media_count,
        "table_counts": totals,
        "status": "Prepared locally only; not yet imported or reconciled",
    }
    (args.output / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
    query = (
        "insert into plp_migration.import_runs "
        "(run_id,source_deployment,source_environment,export_sha256,source_schema_sha,source_git_blob_sha,status) "
        "values ("
        + ", ".join([sql_string(run_id), sql_string(args.source_deployment),
                     sql_string(args.source_environment), sql_string(manifest["snapshot_sha256"]),
                     sql_string(manifest["schema_sha256"]), sql_string(schema_git_blob_sha), "'prepared'"])
        + ") on conflict (run_id) do nothing;\n"
    )
    (args.output / "register_run.sql").write_text(query, encoding="utf8")
    print(json.dumps({"run_id": run_id, "documents": manifest["total_documents"],
                      "media_metadata": media_count, "output": str(args.output)}))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        sys.exit(1)
