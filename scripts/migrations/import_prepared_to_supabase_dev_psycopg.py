#!/usr/bin/env python3
"""Private PLP snapshot loader using Python instead of Homebrew or psql.

Requires psycopg with a binary libpq adapter:
  python3 -m pip install "psycopg[binary]"

Only runs on the owner's machine, reads prevalidated local CSVs,
and writes raw records to the specifically allowlisted Supabase DEV project.
It does NOT switch the live PLP site, touch Supabase PROD, or upload files to R2.
"""
from __future__ import annotations

import argparse
import getpass
import json
import sys
from pathlib import Path
from urllib.parse import urlsplit, unquote

from import_prepared_to_supabase_dev import (
    inspect,
    postgres_env,
    PROJECT_REF,
    PINNED_INVENTORY_SHA,
    EXPECTED_DOCS,
    EXPECTED_COLLECTIONS,
    EXPECTED_MEDIA,
)


def verify_prepared(prepared):
    """Refuse anything except the previously validated PLP snapshot."""
    manifest, documents, storage, counts = inspect(prepared)
    if len(counts) != EXPECTED_COLLECTIONS or sum(counts.values()) != EXPECTED_DOCS:
        raise ValueError("Prepared data does not match the locked PLP inventory.")
    return manifest, documents, storage, counts


def verify_destination(cur):
    cur.execute("SELECT current_database(), current_user")
    database, db_user = cur.fetchone()
    if database != "postgres" or not (
        db_user == "postgres" or db_user == "postgres." + PROJECT_REF
    ):
        raise RuntimeError("Connection authenticated to unexpected database or user.")
    cur.execute(
        """SELECT count(*) FROM plp_migration.source_schema_collections
           WHERE git_blob_sha = %s""",
        (PINNED_INVENTORY_SHA,),
    )
    if cur.fetchone()[0] != EXPECTED_COLLECTIONS:
        raise RuntimeError("DEV snapshot registry missing or incomplete.")
    cur.execute(
        """SELECT expected_application_documents, expected_storage_metadata
           FROM plp_migration.snapshot_inventory_baselines
           WHERE git_blob_sha = %s""",
        (PINNED_INVENTORY_SHA,),
    )
    row = cur.fetchone()
    if row != (EXPECTED_DOCS, EXPECTED_MEDIA):
        raise RuntimeError("DEV pinned snapshot counts do not match.")


def stream_csv(cur, table, columns, csv_path):
    # Hardcoded target table/columns only. Never interpolate user input here.
    statement = (
        "COPY " + table + " (" + ",".join(columns) +
        ") FROM STDIN WITH (FORMAT csv, HEADER true)"
    )
    with csv_path.open("rb") as fh:
        with cur.copy(statement) as sink:
            for chunk in iter(lambda: fh.read(1024 * 1024), b""):
                sink.write(chunk)


def read_dev_connection():
    """Validate the dashboard URI without embedding or displaying its secret.

    Users may paste Supabase's template with [YOUR-PASSWORD] unchanged.
    The database password is always collected in a separate hidden prompt;
    special characters in that password do not need URL encoding.
    """
    uri = getpass.getpass(
        "Paste Supabase DEV Session pooler Connection string (hidden, keep [YOUR-PASSWORD]): "
    ).strip()
    if not uri:
        raise ValueError("URI_EMPTY: copy the upper Connection string field in Supabase DEV Connect.")
    try:
        # The dashboard template literally contains square brackets in the
        # password slot. urllib.parse.urlsplit may treat them as malformed
        # IPv6 brackets even though they are a password placeholder.
        parsed = urlsplit(uri.replace("[YOUR-PASSWORD]", "placeholder", 1))
        if parsed.scheme not in ("postgresql", "postgres"):
            raise ValueError("invalid scheme")
        if not parsed.hostname or not parsed.username:
            raise ValueError("missing host or username")
        if parsed.query or parsed.fragment:
            raise ValueError("URI has query or fragment; paste the untouched dashboard template")
        port = parsed.port or 5432
        # A dummy password makes target validation independent of whatever
        # password or placeholder was pasted in the dashboard URI.
        probe = (
            f"{parsed.scheme}://{parsed.username}:dummy@{parsed.hostname}:{port}"
            f"{parsed.path}"
        )
        env = postgres_env(probe)
    except (ValueError, TypeError):
        raise ValueError(
            "URI_INVALID_OR_WRONG_PROJECT: paste the exact Connection string from "
            "pakloginpak-dev > Connect > Session pooler (port 5432). "
            "Do not use the PROD URI, Copy all, or Direct connection."
        ) from None
    password = getpass.getpass("Enter the PLP DEV database password (hidden): ")
    if not password or "YOUR-PASSWORD" in password.upper():
        raise ValueError(
            "PASSWORD_MISSING: enter the real database password from pakloginpak-dev. "
            "If unknown, reset only the DEV project's database password."
        )
    env["PGPASSWORD"] = password
    return env


def import_snapshot(conn, manifest, document_path, storage_path, source_counts):
    """One transaction. Any COPY/check error rolls back everything."""
    run_id = manifest["run_id"]
    with conn.cursor() as cur:
        cur.execute(
            "SELECT pg_advisory_xact_lock(hashtext(%s))",
            ("plp-convex-dev-import",),
        )
        verify_destination(cur)
        cur.execute(
            "SELECT 1 FROM plp_migration.import_runs WHERE run_id=%s::uuid",
            (run_id,),
        )
        if cur.fetchone() is not None:
            raise RuntimeError("This import run was already registered. Do not retry.")
        cur.execute(
            """INSERT INTO plp_migration.import_runs
               (run_id,source_deployment,source_environment,export_sha256,
                source_schema_sha,source_git_blob_sha,status,notes)
               VALUES (%s::uuid,%s,%s,%s,%s,%s,'importing',%s)""",
            (
                run_id,
                manifest["source_deployment"],
                manifest["environment"],
                manifest["snapshot_sha256"],
                manifest["schema_sha256"],
                manifest["schema_git_blob_sha"],
                "Raw-source import only; NOT a production data or R2 cutover.",
            ),
        )

        stream_csv(
            cur, "plp_migration.documents",
            ("run_id", "collection_name", "convex_id", "creation_time_ms", "payload"),
            document_path,
        )
        stream_csv(
            cur, "plp_migration.media_objects",
            ("run_id", "convex_storage_id", "mime_type", "byte_count", "status"),
            storage_path,
        )
        cur.execute(
            """SELECT collection_name, count(*)::bigint
               FROM plp_migration.documents
               WHERE run_id=%s::uuid
               GROUP BY collection_name""",
            (run_id,),
        )
        imported = dict(cur.fetchall())
        for table, expected in source_counts.items():
            if imported.get(table, 0) != expected:
                raise RuntimeError("Count mismatch for collection: " + table)
        if set(imported) - set(source_counts):
            raise RuntimeError("Unexpected source collections imported.")
        if sum(imported.values()) != EXPECTED_DOCS:
            raise RuntimeError("Total document count mismatch.")
        cur.execute(
            "SELECT count(*)::bigint FROM plp_migration.media_objects WHERE run_id=%s::uuid",
            (run_id,),
        )
        if cur.fetchone()[0] != EXPECTED_MEDIA:
            raise RuntimeError("Storage inventory count mismatch.")

        # One count ledger entry for each of the 71 collections (including empty ones).
        cur.executemany(
            """INSERT INTO plp_migration.reconciliation
               (run_id,collection_name,source_document_count,
                imported_document_count,status,verified_at)
               VALUES (%s::uuid,%s,%s,%s,'matched',now())""",
            [
                (run_id, name, count, count)
                for name, count in sorted(source_counts.items())
            ],
        )
        cur.execute(
            """UPDATE plp_migration.import_runs
               SET status='imported',completed_at=now(),
                   notes='Raw CSV records reconciled; typed domain and R2 data pending.'
               WHERE run_id=%s::uuid AND status='importing'""",
            (run_id,),
        )
        if cur.rowcount != 1:
            raise RuntimeError("Failed to finalize import run.")
    # The caller's connection context commits only after leaving cleanly.


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prepared", required=True, type=Path)
    parser.add_argument(
        "--execute", action="store_true", help="Connect and import into PLP DEV only"
    )
    args = parser.parse_args()
    manifest, documents, storage, counts = verify_prepared(args.prepared)
    print(json.dumps({
        "project": "pakloginpak-dev",
        "project_ref": PROJECT_REF,
        "run_id": manifest["run_id"],
        "documents": EXPECTED_DOCS,
        "collections": EXPECTED_COLLECTIONS,
        "media_metadata": EXPECTED_MEDIA,
        "mode": "EXECUTE" if args.execute else "CHECK ONLY",
    }, indent=2))
    if not args.execute:
        print("Local prepared snapshot matches the locked import manifest.")
        return

    try:
        import psycopg
    except ImportError as exc:
        raise RuntimeError(
            "Python PostgreSQL driver missing: install psycopg[binary] in a "
            "private virtual environment. No Homebrew required."
        ) from exc

    print("Check Convex dashboard: mellow-ermine-742 must be PLP PRODUCTION.")
    typed = input("Type the verified deployment name to continue: ").strip()
    if typed != "mellow-ermine-742":
        raise RuntimeError("Deployment identity not confirmed; import cancelled.")

    env = read_dev_connection()
    args_db = dict(
        host=env["PGHOST"],
        port=int(env["PGPORT"]),
        dbname=env["PGDATABASE"],
        user=env["PGUSER"],
        password=env["PGPASSWORD"],
        sslmode="require",
        connect_timeout=20,
    )
    del env
    # psycopg.Connection manages COMMIT/ROLLBACK on context exit. If any
    # step fails, the transaction rolls back; never auto-retry a partial run.
    with psycopg.connect(**args_db) as conn:
        import_snapshot(conn, manifest, documents, storage, counts)
    print(
        "DEV IMPORT COMMITTED: 63571 documents, 137 media metadata records, "
        "71 collections. Live PLP untouched."
    )


if __name__ == "__main__":
    try:
        main()
    except ValueError as exc:
        # Only curated categories can be printed. Never echo URI/password.
        reason = str(exc)
        allowed_codes = ("URI_EMPTY:", "URI_INVALID_OR_WRONG_PROJECT:", "PASSWORD_MISSING:")
        category = reason if reason.startswith(allowed_codes) else "INPUT_VALIDATION_FAILED"
        print("PLP DEV IMPORT BLOCKED: " + category, file=sys.stderr)
        raise SystemExit(1) from None
    except Exception as exc:
        # Psycopg exceptions may embed connection strings, sensitive JSON,
        # database names, or private member records. Never print raw details.
        code = str(getattr(exc, "sqlstate", "") or "")
        if code == "28P01":
            category = "AUTH_FAILED: database password rejected. Check/reset ONLY the DEV password."
        elif code in ("08001", "08006", "08000"):
            category = "CONNECT_FAILED: check Session pooler host, network, or project status."
        elif code == "42501":
            category = "PERMISSION_DENIED: database role cannot write to the private import schema."
        elif code == "23505":
            category = "DUPLICATE_KEY: import run or original Convex document ID already exists."
        else:
            category = "DB_OR_IMPORT_FAILURE: connection/import validation failed; no success confirmed."
        print("PLP DEV IMPORT BLOCKED: " + category
              + (f" [SQLSTATE={code}]" if code.isalnum() and len(code) == 5 else ""),
              file=sys.stderr)
        raise SystemExit(1) from None
