#!/usr/bin/env python3
"""Offline unit tests for Convex snapshot preflight (synthetic records only)."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile

MODULE_PATH = Path(__file__).with_name("convex_snapshot_preflight.py")
SPEC = importlib.util.spec_from_file_location("convex_snapshot_preflight", MODULE_PATH)
MOD = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MOD)


class ConvexSnapshotPreflightTest(unittest.TestCase):
    def build(self, directory, collection="rooms", broken=False):
        root = Path(directory)
        schema = root / "schema.ts"
        schema.write_text(
            "import { defineTable } from 'convex/server';\n"
            "export default {\n"
            "  rooms: defineTable({ title: v.string() }),\n"
            "  profiles: defineTable({ name: v.string() }),\n"
            "};\n",
            encoding="utf8",
        )
        snapshot = root / "export.zip"
        record = {"_id": "synthetic123", "_creationTime": 123, "title": "Fake room"}
        if broken:
            record.pop("_id")
        with ZipFile(snapshot, "w") as archive:
            archive.writestr(
                f"{collection}/documents.jsonl",
                json.dumps(record) + "\n",
            )
            archive.writestr("_storage/documents.jsonl",
                             json.dumps({"_id": "synthetic_blob", "size": 1}) + "\n")
            # Convex _tables contains internal metadata, not application
            # documents, and can legitimately omit _id.
            archive.writestr("_tables/documents.jsonl",
                             json.dumps({"name": "rooms", "tableNumber": 1}) + "\n")
            archive.writestr("manifest.json", "{}")
        return snapshot, schema

    def test_valid_snapshot_reports_counts_without_private_fields(self):
        with tempfile.TemporaryDirectory() as directory:
            snapshot, schema = self.build(directory)
            result = MOD.summarize(snapshot, schema)
            self.assertTrue(result["ready_for_private_import"])
            self.assertEqual(result["exported_user_table_counts"]["rooms"], 1)
            self.assertEqual(result["exported_system_table_counts"]["_storage"], 1)
            self.assertEqual(result["exported_system_table_counts"]["_tables"], 1)
            self.assertEqual(result["schema_tables_not_in_snapshot"], ["profiles"])
            self.assertNotIn("Fake room", json.dumps(result))
            self.assertEqual(result["reference_schema_table_count"], 2)

    def test_internal_metadata_without_id_is_not_a_validation_failure(self):
        with tempfile.TemporaryDirectory() as directory:
            snapshot, schema = self.build(directory)
            result = MOD.summarize(snapshot, schema)
            self.assertTrue(result["ready_for_private_import"])
            self.assertEqual(result["exported_user_document_count"], 1)
            self.assertEqual(result["exported_system_table_counts"]["_tables"], 1)

    def test_schema_mismatch_stops_import(self):
        with tempfile.TemporaryDirectory() as directory:
            snapshot, schema = self.build(directory, collection="notPLP")
            result = MOD.summarize(snapshot, schema)
            self.assertFalse(result["ready_for_private_import"])
            self.assertEqual(result["unexpected_tables"], ["notPLP"])

    def test_explicit_inventory_accepts_only_exact_known_drift(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            snapshot, schema = self.build(directory)
            with ZipFile(snapshot, "a") as archive:
                archive.writestr("newThing/documents.jsonl",
                                 json.dumps({"_id": "fake-extra"}) + "\n")
            _, sha = MOD.read_schema(schema)
            inventory = root / "inventory.json"
            inventory.write_text(json.dumps({
                "format": "plp-convex-snapshot-collection-inventory-v1",
                "base_schema_git_blob_sha": sha,
                "collection_names": ["rooms", "profiles", "newThing"],
                "additional_collections": ["newThing"],
                "expected_exported_application_collections": 2,
                "expected_exported_application_documents": 2,
                "expected_system_table_counts": {"_storage": 1, "_tables": 1}
            }))
            with self.assertRaisesRegex(ValueError, "exact extension"):
                MOD.summarize(snapshot, schema, inventory)
            approved = json.loads(inventory.read_text())
            approved["expected_exported_application_collections"] = 3
            inventory.write_text(json.dumps(approved))
            result = MOD.summarize(snapshot, schema, inventory)
            self.assertFalse(result["ready_for_private_import"])
            self.assertEqual(result["schema_tables_not_in_snapshot"], ["profiles"])

    def test_inventory_detects_document_count_change(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            snapshot, schema = self.build(directory)
            _, sha = MOD.read_schema(schema)
            inventory = root / "inventory.json"
            inventory.write_text(json.dumps({
                "format": "plp-convex-snapshot-collection-inventory-v1",
                "base_schema_git_blob_sha": sha,
                "collection_names": ["rooms", "profiles"],
                "additional_collections": [],
                "expected_exported_application_collections": 2,
                "expected_exported_application_documents": 99,
                "expected_system_table_counts": {"_storage": 1, "_tables": 1}
            }))
            result = MOD.summarize(snapshot, schema, inventory)
            self.assertFalse(result["inventory_counts_match"])

    def test_rejects_invalid_convex_records(self):
        with tempfile.TemporaryDirectory() as directory:
            snapshot, schema = self.build(directory, broken=True)
            with self.assertRaisesRegex(ValueError, "Invalid _id"):
                MOD.summarize(snapshot, schema)


if __name__ == "__main__":
    unittest.main()
