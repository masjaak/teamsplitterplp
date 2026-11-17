#!/usr/bin/env python3
"""No-network regression tests for the Python-only PLP DEV loader."""
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest import mock

SCRIPTS = Path(__file__).resolve().parent
import sys
sys.path.insert(0, str(SCRIPTS))

import import_prepared_to_supabase_dev_psycopg as loader


class FakeCopy:
    def __init__(self):
        self.parts = []
    def __enter__(self):
        return self
    def __exit__(self, *args):
        return False
    def write(self, data):
        self.parts.append(data)


class FakeCursor:
    rowcount = 0
    def __init__(self, already_exists=False):
        self.executed = []
        self.already_exists = already_exists
        self.current_result = None
        self.reconciled = None
        self.copy_calls = []
        self.copy_content = FakeCopy()
    def __enter__(self):
        return self
    def __exit__(self, *args):
        return False
    def execute(self, query, params=None):
        self.executed.append((query, params))
        if "FROM plp_migration.import_runs WHERE run_id=" in query:
            self.current_result = (1,) if self.already_exists else None
        elif "SELECT collection_name, count(*)::bigint" in query:
            self.current_result = [("rooms", loader.EXPECTED_DOCS)]
        elif "SELECT count(*)::bigint FROM plp_migration.media_objects" in query:
            self.current_result = (loader.EXPECTED_MEDIA,)
        elif "UPDATE plp_migration.import_runs" in query:
            self.rowcount = 1
        else:
            self.current_result = None
    def fetchone(self):
        return self.current_result
    def fetchall(self):
        return self.current_result
    def executemany(self, query, rows):
        self.reconciled = rows
    def copy(self, statement):
        self.copy_calls.append(statement)
        return self.copy_content


class FakeConn:
    def __init__(self, cursor):
        self._cursor = cursor
    def cursor(self):
        return self._cursor


class PythonImporterTests(unittest.TestCase):
    def test_copy_streams_binary_csv_without_shelling_out(self):
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / "documents.csv"
            source = b"col1,col2\n1,test\n"
            file.write_bytes(source)
            cursor = FakeCursor()
            loader.stream_csv(cursor, "plp_migration.documents", ("col1", "col2"), file)
            self.assertEqual(b"".join(cursor.copy_content.parts), source)
            self.assertEqual(cursor.copy_calls,
                             ["COPY plp_migration.documents (col1,col2) FROM STDIN WITH (FORMAT csv, HEADER true)"])

    def test_transaction_builder_reconciles_counts(self):
        cursor = FakeCursor()
        fake_conn = FakeConn(cursor)
        manifest = {
            "run_id": "9285d269-f05e-41c3-92d7-353559a62d1f",
            "source_deployment": "mellow-ermine-742",
            "environment": "production",
            "snapshot_sha256": "a" * 64,
            "schema_sha256": "b" * 64,
            "schema_git_blob_sha": loader.PINNED_INVENTORY_SHA,
        }
        with mock.patch.object(loader, "verify_destination"), mock.patch.object(loader, "stream_csv"):
            loader.import_snapshot(fake_conn, manifest, Path("docs.csv"), Path("storage.csv"),
                                   {"rooms": loader.EXPECTED_DOCS})
        self.assertEqual(len(cursor.reconciled), 1)
        self.assertEqual(cursor.reconciled[0][0], manifest["run_id"])
        self.assertTrue(any("UPDATE plp_migration.import_runs" in q for q, _ in cursor.executed))

    def test_import_refuses_run_id_already_in_ledger(self):
        cursor = FakeCursor(already_exists=True)
        fake_conn = FakeConn(cursor)
        with mock.patch.object(loader, "verify_destination"):
            with self.assertRaisesRegex(RuntimeError, "already registered"):
                loader.import_snapshot(fake_conn, {"run_id": "9285d269-f05e-41c3-92d7-353559a62d1f"},
                                       Path("docs.csv"), Path("storage.csv"), {"rooms": loader.EXPECTED_DOCS})


if __name__ == "__main__":
    unittest.main()
