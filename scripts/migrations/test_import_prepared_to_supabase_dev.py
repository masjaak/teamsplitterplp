#!/usr/bin/env python3
"""Offline-only tests for the PLP DEV importer; no network or private records."""
import csv
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

SCRIPT = Path(__file__).with_name("import_prepared_to_supabase_dev.py")
SPEC = importlib.util.spec_from_file_location("plp_dev_loader", SCRIPT)
L = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(L)


class PLPDevImporterTests(unittest.TestCase):
    def setUp(self):
        self.originals = (L.EXPECTED_DOCS, L.EXPECTED_COLLECTIONS, L.EXPECTED_MEDIA)
        L.EXPECTED_DOCS = 2
        L.EXPECTED_COLLECTIONS = 2
        L.EXPECTED_MEDIA = 1

    def tearDown(self):
        L.EXPECTED_DOCS, L.EXPECTED_COLLECTIONS, L.EXPECTED_MEDIA = self.originals

    def fixture(self, root):
        root = Path(root)
        counts = {"rooms": 1, "profiles": 1}
        manifest = {
            "run_id": L.EXPECTED_RUN_ID,
            "environment": "production",
            "source_deployment": L.EXPECTED_SOURCE_DEPLOYMENT,
            "schema_git_blob_sha": L.PINNED_INVENTORY_SHA,
            "schema_sha256": "a" * 64,
            "snapshot_sha256": "b" * 64,
            "source_version_type": "snapshot_inventory",
            "total_documents": 2,
            "collections": 2,
            "media_metadata_records": 1,
            "table_counts": counts,
        }
        (root / "manifest.json").write_text(json.dumps(manifest))
        with (root / "documents.csv").open("w", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(L.DOCUMENT_HEADER)
            w.writerow([L.EXPECTED_RUN_ID, "rooms", "a1", 1, '{"_id":"a1"}'])
            w.writerow([L.EXPECTED_RUN_ID, "profiles", "b1", 2, '{"_id":"b1"}'])
        with (root / "storage_inventory.csv").open("w", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(L.MEDIA_HEADER)
            w.writerow([L.EXPECTED_RUN_ID, "fake_media", "image/png", 10, "pending"])
        return manifest

    def test_inspect_local_csv_and_prepare_atomic_sql(self):
        with tempfile.TemporaryDirectory() as directory:
            self.fixture(directory)
            manifest, documents, media, counts = L.inspect(Path(directory))
            self.assertEqual(counts, {"rooms": 1, "profiles": 1})
            sql = L.sql_for_import(manifest, documents, media, counts)
            self.assertIn(r"\copy plp_migration.documents", sql)
            self.assertIn(r"\copy plp_migration.media_objects", sql)
            self.assertIn("Per-collection counts do not match manifest", sql)
            self.assertIn("status='imported'", sql)
            self.assertNotIn("COMMIT;", sql)
            self.assertIn("reconciliation", sql)

    def test_refuses_wrong_target_project(self):
        good = ("postgresql://postgres." + L.PROJECT_REF +
                ":test@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres")
        env = L.postgres_env(good)
        self.assertEqual(env["PGHOST"], "aws-0-ap-southeast-1.pooler.supabase.com")
        self.assertEqual(env["PGUSER"], "postgres." + L.PROJECT_REF)
        self.assertEqual(env["PGSSLMODE"], "require")
        with self.assertRaisesRegex(ValueError, "NOT the PLP DEV"):
            L.postgres_env("postgresql://postgres.some_other_project:test@"
                           "aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres")
        with self.assertRaisesRegex(ValueError, "NOT the PLP DEV"):
            L.postgres_env("postgresql://postgres." + L.PROJECT_REF +
                           ":test@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres")

    def test_bad_counts_fail_closed(self):
        with tempfile.TemporaryDirectory() as directory:
            self.fixture(directory)
            path = Path(directory) / "manifest.json"
            obj = json.loads(path.read_text())
            obj["total_documents"] = 100
            path.write_text(json.dumps(obj))
            with self.assertRaisesRegex(ValueError, "Manifest does not match"):
                L.inspect(Path(directory))

    def test_rejects_malformed_document_csv(self):
        with tempfile.TemporaryDirectory() as directory:
            self.fixture(directory)
            docpath = Path(directory) / "documents.csv"
            lines = docpath.read_text().splitlines()
            docpath.write_text("\n".join(lines[:2]) + "\n")
            with self.assertRaisesRegex(ValueError, "Local CSV count mismatch"):
                L.inspect(Path(directory))


if __name__ == "__main__":
    unittest.main()
