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

    def execute(self, schema, archive, output):
        return subprocess.run(
            [sys.executable, str(SCRIPT),
             "--schema", str(schema), "--snapshot", str(archive),
             "--output", str(output), "--source-environment", "development",
             "--source-deployment", "synthetic-test"],
            capture_output=True, text=True, check=False)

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
