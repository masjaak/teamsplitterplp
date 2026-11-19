#!/usr/bin/env python3
"""Privately load an already prepared PLP Convex snapshot into Supabase DEV.

Requires psql 14+ (Homebrew: brew install libpq). Uses one atomic transaction
for source records and media metadata, then verifies counts per collection.
This is NOT a production deployment, a relational transformation or R2 transfer.
"""
import argparse
import csv
from collections import Counter
import getpass
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from urllib.parse import unquote, urlsplit
from uuid import UUID

PROJECT_REF = "rlbyswuwtbhssbicgeao"
PINNED_INVENTORY_SHA = "042a1afb576c2c4d5a5876d393ca09ff5977e6f8"
EXPECTED_RUN_ID = "9285d269-f05e-41c3-92d7-353559a62d1f"
EXPECTED_SOURCE_DEPLOYMENT = "mellow-ermine-742"
EXPECTED_DOCS = 63571
EXPECTED_COLLECTIONS = 71
EXPECTED_MEDIA = 137
DOCUMENT_HEADER = ["run_id", "collection_name", "convex_id", "creation_time_ms", "payload"]
MEDIA_HEADER = ["run_id", "convex_storage_id", "mime_type", "byte_count", "status"]


def quoted(text):
    return "'" + str(text).replace("'", "''") + "'"


def local_csv_check(path, required_columns, run_id):
    csv.field_size_limit(sys.maxsize)
    count = 0
    per_collection = Counter()
    with path.open("r", newline="", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        if reader.fieldnames != required_columns:
            raise ValueError(f"Incorrect CSV header: {path.name}")
        for row in reader:
            if None in row or row["run_id"] != run_id:
                raise ValueError(f"Malformed or mismatched run_id in {path.name}")
            if path.name == "documents.csv":
                if not row["collection_name"] or not row["convex_id"]:
                    raise ValueError("Invalid document collection or ID")
                per_collection[row["collection_name"]] += 1
            else:
                if not row["convex_storage_id"] or row["status"] != "pending":
                    raise ValueError("Invalid media inventory record")
            count += 1
    return count, per_collection


def inspect(prepared):
    manifest_path = prepared / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    run_id = str(UUID(manifest["run_id"]))
    checks = {
        "run_id": run_id == EXPECTED_RUN_ID,
        "environment": manifest.get("environment") == "production",
        "deployment": manifest.get("source_deployment") == EXPECTED_SOURCE_DEPLOYMENT,
        "schema_version": manifest.get("schema_git_blob_sha") == PINNED_INVENTORY_SHA,
        "source_type": manifest.get("source_version_type") == "snapshot_inventory",
        "document_count": manifest.get("total_documents") == EXPECTED_DOCS,
        "collection_count": manifest.get("collections") == EXPECTED_COLLECTIONS,
        "storage_count": manifest.get("media_metadata_records") == EXPECTED_MEDIA,
    }
    if not all(checks.values()):
        raise ValueError("Manifest does not match approved PLP source inventory: "
                         + ", ".join(k for k, v in checks.items() if not v))
    documents_path = prepared / "documents.csv"
    storage_path = prepared / "storage_inventory.csv"
    count, per_collection = local_csv_check(documents_path, DOCUMENT_HEADER, run_id)
    media_count, _ = local_csv_check(storage_path, MEDIA_HEADER, run_id)
    expected_counts = manifest.get("table_counts")
    if (not isinstance(expected_counts, dict)
            or len(expected_counts) != EXPECTED_COLLECTIONS
            or sum(expected_counts.values()) != EXPECTED_DOCS
            or any(not isinstance(k, str) or not k.isidentifier()
                   or not isinstance(v, int) or v < 0
                   for k, v in expected_counts.items())
            or set(per_collection) - set(expected_counts)
            or any(per_collection.get(k, 0) != v for k, v in expected_counts.items())
            or count != EXPECTED_DOCS or media_count != EXPECTED_MEDIA):
        raise ValueError("Local CSV count mismatch; refusing import")
    return manifest, documents_path, storage_path, expected_counts


def postgres_env(uri):
    u = urlsplit(uri.strip())
    if u.scheme not in ("postgres", "postgresql"):
        raise ValueError("Use a PostgreSQL connection URI from Supabase Connect")
    if not u.hostname or not u.username or not u.password:
        raise ValueError("Connection URI is missing host, username or password")
    if u.path != "/postgres":
        raise ValueError("Expected PostgreSQL database /postgres")
    host = u.hostname.lower()
    user = unquote(u.username)
    is_pooler = (host.endswith(".pooler.supabase.com")
                 and user == "postgres." + PROJECT_REF
                 and (u.port or 5432) == 5432)
    is_direct = (host == "db." + PROJECT_REF + ".supabase.co"
                 and user == "postgres"
                 and (u.port or 5432) == 5432)
    if not (is_pooler or is_direct):
        raise ValueError("Refusing connection: NOT the PLP DEV Session pooler/direct database. "
                         "Never use the production project.")
    env = os.environ.copy()
    env.update({
        "PGHOST": host,
        "PGPORT": "5432",
        "PGDATABASE": "postgres",
        "PGUSER": user,
        "PGPASSWORD": unquote(u.password),
        "PGSSLMODE": "require",
        "PGCONNECT_TIMEOUT": "20",
    })
    return env


def sql_for_import(manifest, documents_path, media_path, table_counts):
    run_id = manifest["run_id"]
    if any("'" in str(p) or "\n" in str(p) or "\r" in str(p)
           for p in (documents_path, media_path)):
        raise ValueError("File paths must not include apostrophes or newlines")
    expected_rows = ",\n".join(
        "(" + quoted(collection) + ", " + str(total) + "::bigint)"
        for collection, total in sorted(table_counts.items())
    )
    copy_docs = (
        "\\copy plp_migration.documents"
        "(run_id,collection_name,convex_id,creation_time_ms,payload) "
        f"FROM {quoted(str(documents_path.resolve()))} WITH (FORMAT csv, HEADER true)"
    )
    copy_media = (
        "\\copy plp_migration.media_objects"
        "(run_id,convex_storage_id,mime_type,byte_count,status) "
        f"FROM {quoted(str(media_path.resolve()))} WITH (FORMAT csv, HEADER true)"
    )
    return (
        "select pg_advisory_xact_lock(hashtext('plp-convex-dev-import'));\n"
        "do $plp$ begin\n"
        f" if exists(select 1 from plp_migration.import_runs where run_id={quoted(run_id)}::uuid) then\n"
        "  raise exception 'This import run already exists; refusing duplicate import';\n"
        " end if;\n"
        "end $plp$;\n"
        "insert into plp_migration.import_runs "
        "(run_id,source_deployment,source_environment,export_sha256,source_schema_sha,"
        "source_git_blob_sha,status,notes) values ("
        + ", ".join([
            quoted(run_id) + "::uuid",
            quoted(manifest["source_deployment"]),
            quoted(manifest["environment"]),
            quoted(manifest["snapshot_sha256"]),
            quoted(manifest["schema_sha256"]),
            quoted(manifest["schema_git_blob_sha"]),
            "'importing'",
            "'Raw Convex snapshot staging only; NOT a full domain/media migration'",
        ]) + ");\n"
        + copy_docs + "\n"
        + copy_media + "\n"
        + "create temp table plp_expected_counts "
          "(collection_name text primary key, expected_count bigint) on commit drop;\n"
        + "insert into plp_expected_counts(collection_name,expected_count) values\n"
        + expected_rows + ";\n"
        + "do $plp$ declare actual_docs bigint; actual_media bigint; begin\n"
        + f" select count(*) into actual_docs from plp_migration.documents where run_id={quoted(run_id)}::uuid;\n"
        + f" select count(*) into actual_media from plp_migration.media_objects where run_id={quoted(run_id)}::uuid;\n"
        + f" if actual_docs != {EXPECTED_DOCS} or actual_media != {EXPECTED_MEDIA} then\n"
        + " raise exception 'Import totals do not match pinned manifest'; end if;\n"
        + " if exists(\n"
        + " select 1 from plp_expected_counts e left join "
          "(select collection_name, count(*) as actual_count "
        + f"from plp_migration.documents where run_id={quoted(run_id)}::uuid "
        + "group by collection_name) d using (collection_name)\n"
        + " where coalesce(d.actual_count,0) != e.expected_count\n"
        + " ) then raise exception 'Per-collection counts do not match manifest'; end if;\n"
        + "end $plp$;\n"
        + "insert into plp_migration.reconciliation "
          "(run_id,collection_name,source_document_count,imported_document_count,status,verified_at)\n"
        + f" select {quoted(run_id)}::uuid, e.collection_name,e.expected_count,"
        + " e.expected_count,'matched',now() from plp_expected_counts e;\n"
        + "update plp_migration.import_runs set status='imported',"
          "notes='Raw source counts matched. Domain transformation and R2 bytes pending.',"
          "completed_at=now() "
        + f"where run_id={quoted(run_id)}::uuid and status='importing';\n"
        + "\\echo PLP DEV import counts verified. Transaction can commit.\n"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prepared", required=True, type=Path)
    parser.add_argument("--execute", action="store_true", help="Load into DEV only")
    args = parser.parse_args()
    manifest, doc_csv, media_csv, counts = inspect(args.prepared)
    print(json.dumps({
        "run_id": manifest["run_id"],
        "target_project": PROJECT_REF,
        "documents": EXPECTED_DOCS,
        "collections": EXPECTED_COLLECTIONS,
        "media_inventory": EXPECTED_MEDIA,
        "csv_total_mib": round((doc_csv.stat().st_size + media_csv.stat().st_size) / (1024 * 1024), 1),
        "mode": "EXECUTE" if args.execute else "CHECK ONLY",
    }, indent=2))
    if not args.execute:
        print("Local CSV validation PASS. Add --execute to perform DEV import.")
        return
    if not shutil.which("psql"):
        raise RuntimeError("psql is missing. Install PostgreSQL client first "
                           "(Homebrew: brew install libpq; then add $(brew --prefix libpq)/bin to PATH).")
    uri = getpass.getpass("Paste PLP DEV Session pooler URI from Supabase Connect (hidden): ")
    env = postgres_env(uri)
    del uri
    sql = sql_for_import(manifest, doc_csv, media_csv, counts)
    with tempfile.TemporaryDirectory(prefix="plp-dev-import-") as tmp:
        file = Path(tmp) / "transaction.sql"
        file.write_text(sql, encoding="utf-8")
        os.chmod(file, 0o600)
        command = ["psql", "-X", "-1", "-v", "ON_ERROR_STOP=1", "-f", str(file)]
        done = subprocess.run(command, env=env, check=False)
    if done.returncode != 0:
        raise RuntimeError("psql import failed and must be treated as uncommitted. "
                           "Review error; NEVER retry blindly with another project.")
    print(f"DEV IMPORT COMMITTED: {EXPECTED_DOCS} source documents and "
          f"{EXPECTED_MEDIA} media metadata rows, run {manifest['run_id']}")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, RuntimeError, OSError, KeyError, csv.Error) as exc:
        print(f"PLP DEV IMPORT BLOCKED: {exc}", file=sys.stderr)
        raise SystemExit(1)
