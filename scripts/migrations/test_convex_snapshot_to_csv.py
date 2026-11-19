#!/usr/bin/env python3
"""Self-contained tests; never use production member data."""
import csv
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from zipfile import ZipFile

SCRIPT = Path(__file__).with_name("convex_snapshot_to_csv.py")


class SnapshotPreparationTests(unittest.TestCase):
    def fixture(self, root, table="rooms"):
        schema = root / "schema.ts"
        schema.write_text('import { defineTable } from "convex/server";\n'
                          'export default {\n  rooms: defineTable({ title: v.string() }),\n};\n')
        archive = root / "source.zip"
        with ZipFile(archive, "w") as zf:
            zf.writestr(f"{table}/documents.jsonl",
                        json.dumps({"_id": "fixture-1", "_creationTime": 42,
                                    "title": "Example"}) + "\n")
            zf.writestr("_storage/documents.jsonl",
                        json.dumps({"_id": "blob-1", "size": 12,
                                    "contentType": "image/png"}) + "\n")
        return schema, archive

    def execute(self, schema, archive, output, inventory=None):
        cmd = [
            sys.executable, str(SCRIPT),
            "--schema", str(schema), "--snapshot", str(archive),
            "--output", str(output), "--source-environment", "development",
            "--source-deployment", "synthetic-test"
        ]
        if inventory is not None:
            cmd.extend(["--inventory", str(inventory)])
        return subprocess.run(cmd, capture_output=True, text=True, check=False)

    def test_csv_and_storage_manifest(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            schema, archive = self.fixture(root)
            output = root / "private-output"
            run = self.execute(schema, archive, output)
            self.assertEqual(run.returncode, 0, run.stderr)
            with (output / "documents.csv").open(newline="") as fh:
                rows = list(csv.DictReader(fh))
            self.assertEqual(len(rows), 1)
            self.assertEqual(rows[0]["convex_id"], "fixture-1")
            self.assertEqual(rows[0]["creation_time_ms"], "42")
            self.assertEqual(json.loads(rows[0]["payload"])["title"], "Example")
            with (output / "storage_inventory.csv").open(newline="") as fh:
                blobs = list(csv.DictReader(fh))
            self.assertEqual(blobs[0]["convex_storage_id"], "blob-1")
            manifest = json.loads((output / "manifest.json").read_text())
            self.assertEqual(manifest["total_documents"], 1)
            self.assertEqual(manifest["media_metadata_records"], 1)
            self.assertIn(manifest["run_id"], (output / "register_run.sql").read_text())

    def test_pinned_inventory_includes_extra_table_and_correct_git_blob_sha(self):
        import hashlib
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            schema, archive = self.fixture(root)
            with ZipFile(archive, "a") as zf:
                zf.writestr("newTable/documents.jsonl",
                            json.dumps({"_id": "fixture-new", "_creationTime": 99,
                                        "name": "synthetic"}) + "\n")
            b = schema.read_bytes()
            sha = hashlib.sha1(
                b"blob " + str(len(b)).encode("ascii") + b"\0" + b
            ).hexdigest()
            inventory = root / "inventory.json"
            inventory.write_text(json.dumps({
                "format": "plp-convex-snapshot-collection-inventory-v1",
                "base_schema_git_blob_sha": sha,
                "collection_names": ["rooms", "newTable"],
                "additional_collections": ["newTable"],
                "expected_exported_application_collections": 2,
                "expected_exported_application_documents": 2,
                "expected_system_table_counts": {"_storage": 1}
            }))
            output = root / "output"
            result = self.execute(schema, archive, output, inventory)
            self.assertEqual(result.returncode, 0, result.stderr)
            with (output / "documents.csv").open(newline="") as fh:
                rows = list(csv.DictReader(fh))
            self.assertEqual({row["collection_name"] for row in rows},
                             {"rooms", "newTable"})
            prepared = json.loads((output / "manifest.json").read_text())
            inv_blob = inventory.read_bytes()
            expected_sha = hashlib.sha1(
                b"blob " + str(len(inv_blob)).encode("ascii") + b"\0" + inv_blob
            ).hexdigest()
            self.assertEqual(prepared["schema_git_blob_sha"], expected_sha)
            self.assertEqual(prepared["source_version_type"], "snapshot_inventory")

    def test_pinned_inventory_rejects_wrong_document_count(self):
        import hashlib
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            schema, archive = self.fixture(root)
            blob = schema.read_bytes()
            base_sha = hashlib.sha1(
                b"blob " + str(len(blob)).encode("ascii") + b"\0" + blob
            ).hexdigest()
            inventory = root / "inventory.json"
            inventory.write_text(json.dumps({
                "format": "plp-convex-snapshot-collection-inventory-v1",
                "base_schema_git_blob_sha": base_sha,
                "collection_names": ["rooms"],
                "additional_collections": [],
                "expected_exported_application_collections": 1,
                "expected_exported_application_documents": 3,
                "expected_system_table_counts": {"_storage": 1}
            }))
            result = self.execute(schema, archive, root / "private-output", inventory)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("mismatches pinned inventory", result.stderr)

    def test_unrecognized_table_fails_closed(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            schema, archive = self.fixture(root, table="unauthorizedUnknown")
            result = self.execute(schema, archive, root / "private-output")
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("Unknown source table", result.stderr)

    def test_refuses_to_overwrite_existing_output(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            schema, archive = self.fixture(root)
            output = root / "private-output"
            output.mkdir()
            (output / "sentinel.txt").write_text("preserve me")
            result = self.execute(schema, archive, output)
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual((output / "sentinel.txt").read_text(), "preserve me")


if __name__ == "__main__":
    unittest.main()
