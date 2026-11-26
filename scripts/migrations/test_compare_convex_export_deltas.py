"""Synthetic, no-private-data tests for full PLP snapshot delta inventory."""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile
import compare_convex_export_deltas as delta


def make_export(root, name, collections, schemas=None):
    path = Path(root) / name
    with ZipFile(path, "w") as archive:
        for collection, docs in collections.items():
            archive.writestr(
                f"{collection}/documents.jsonl",
                "".join(json.dumps(doc, separators=(",", ":")) + "\n" for doc in docs),
            )
        for collection, schema in (schemas or {}).items():
            archive.writestr(
                f"{collection}/generated_schema.jsonl",
                json.dumps(schema, separators=(",", ":")) + "\n",
            )
    return path


class ConvexFullSnapshotDeltaTests(unittest.TestCase):
    def test_generated_schema_deltas_are_aggregate_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            baseline = make_export(
                tmp, "baseline.zip", {"rooms": [], "profiles": []},
                {"rooms": {"fields": ["title"]}, "profiles": {"fields": ["name"]}},
            )
            fresh = make_export(
                tmp, "fresh.zip", {"rooms": [], "profiles": [], "tournaments": []},
                {"rooms": {"fields": ["title"]}, "tournaments": {"fields": ["status"]}},
            )

            result = delta.compare_schema_inventories(
                delta.schema_inventory(baseline), delta.schema_inventory(fresh),
            )

        self.assertEqual(result, {
            "baseline": 2,
            "fresh": 2,
            "inserted": 1,
            "changed": 0,
            "deleted": 1,
            "unchanged": 1,
        })
        self.assertNotIn("rooms", json.dumps(result))

    def test_same_schema_content_with_different_json_key_order_is_unchanged(self):
        with tempfile.TemporaryDirectory() as tmp:
            baseline = make_export(tmp, "baseline.zip", {"rooms": []}, {"rooms": {"a": 1, "b": 2}})
            fresh = make_export(tmp, "fresh.zip", {"rooms": []}, {"rooms": {"b": 2, "a": 1}})

            result = delta.compare_schema_inventories(
                delta.schema_inventory(baseline), delta.schema_inventory(fresh),
            )

        self.assertEqual(result["unchanged"], 1)
        self.assertEqual(result["changed"], 0)

    def test_storage_metadata_is_separate_from_application_collection_totals(self):
        rows = [
            {"collection": f"collection_{index}", "old": 1, "new": 1,
             "inserted": 0, "updated": 0, "deleted": 0, "unchanged": 1}
            for index in range(71)
        ]
        rows.append({
            "collection": "_storage", "old": 137, "new": 139,
            "inserted": 3, "updated": 0, "deleted": 1, "unchanged": 136,
        })

        summary = delta.summarize_deltas(rows)

        self.assertEqual(summary["collections"], 71)
        self.assertEqual(summary["totals"]["old"], 71)
        self.assertEqual(summary["totals"]["new"], 71)
        self.assertEqual(summary["storage_metadata"], {
            "old": 137, "new": 139, "inserted": 3,
            "updated": 0, "deleted": 1, "unchanged": 136,
        })

    def test_insert_update_delete_and_unchanged_detected(self):
        with tempfile.TemporaryDirectory() as tmp:
            original = make_export(tmp, "old.zip", {
                "rooms": [
                    {"_id": "room_a", "value": 1},
                    {"_id": "room_b", "value": 2},
                    {"_id": "room_deleted", "value": 3}
                ],
            })
            fresh = make_export(tmp, "new.zip", {
                "rooms": [
                    {"_id": "room_a", "value": 1},
                    {"_id": "room_b", "value": 20},
                    {"_id": "room_added", "value": 4},
                ],
            })
            rows = delta.compare_collections(
                delta.inventory(original), delta.inventory(fresh),
            )
            self.assertEqual(rows, [{
                "collection": "rooms", "old": 3, "new": 3,
                "inserted": 1, "updated": 1, "deleted": 1, "unchanged": 1,
            }])

    def test_same_content_with_different_json_key_order_is_unchanged(self):
        a = {"_id": "x", "createdAt": 2, "value": {"b": 1, "a": 2}}
        b = {"value": {"a": 2, "b": 1}, "_id": "x", "createdAt": 2}
        self.assertEqual(delta.stable_fingerprint(a), delta.stable_fingerprint(b))

    def test_integer_and_integral_float_fingerprints_match(self):
        self.assertEqual(
            delta.stable_fingerprint({"updatedAt": 1783773712159}),
            delta.stable_fingerprint({"updatedAt": 1783773712159.0}),
        )
        self.assertEqual(
            delta.stable_fingerprint({"nested": [{"portalUpdatedAt": 42.0}]}),
            delta.stable_fingerprint({"nested": [{"portalUpdatedAt": 42}]}),
        )

    def test_data_only_cli_compares_compat_snapshot_without_schema_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            baseline = make_export(tmp, "baseline.zip", {
                "rooms": [{"_id": "room_a", "value": 1}],
            })
            fresh = make_export(tmp, "fresh.zip", {
                "rooms": [
                    {"_id": "room_a", "value": 2},
                    {"_id": "room_b", "value": 3},
                ],
            })
            result = subprocess.run(
                [sys.executable, str(Path(delta.__file__)), "--baseline", str(baseline),
                 "--fresh", str(fresh), "--data-only"],
                check=True, capture_output=True, text=True,
            )

        report = json.loads(result.stdout)
        self.assertEqual(report["mode"], "READ_ONLY_DATA_ONLY")
        self.assertEqual(report["totals"]["inserted"], 1)
        self.assertEqual(report["totals"]["updated"], 1)
        self.assertEqual(report["totals"]["deleted"], 0)
        self.assertEqual(report["storage_metadata_comparison"], "EXCLUDED")

    def test_duplicate_ids_fail_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = make_export(tmp, "duplicated.zip", {
                "rooms": [{"_id": "same"}, {"_id": "same"}],
            })
            with self.assertRaisesRegex(delta.DeltaError, "DUPLICATE_DOCUMENT_ID"):
                delta.inventory(path)

    def test_missing_collections_are_zero_count_only_with_manifest(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = make_export(tmp, "partial.zip", {"rooms": [{"_id": "a"}]})
            result = delta.inventory(path, {"rooms", "profiles"})
            self.assertEqual(len(result["profiles"]), 0)
            self.assertEqual(len(result["rooms"]), 1)

    def test_baseline_counts_match_each_manifest_collection(self):
        baseline = {
            "rooms": {"room_a": b"a", "room_b": b"b"},
            "profiles": {"profile_a": b"p"},
        }
        delta.validate_manifest_collection_counts(baseline, {"rooms": 2, "profiles": 1})

    def test_collection_count_mismatch_fails_even_when_total_matches(self):
        baseline = {
            "rooms": {"room_a": b"a"},
            "profiles": {"profile_a": b"p", "profile_b": b"q"},
        }
        with self.assertRaisesRegex(delta.DeltaError, "BASELINE_COLLECTION_COUNT_MISMATCH"):
            delta.validate_manifest_collection_counts(baseline, {"rooms": 2, "profiles": 1})

    def test_unknown_collection_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = make_export(tmp, "unknown.zip", {"surprise": [{"_id": "a"}]})
            with self.assertRaisesRegex(delta.DeltaError, "UNKNOWN_COLLECTIONS_IN_ZIP"):
                delta.inventory(path, {"rooms"})

    def test_snapshot_diff_output_has_aggregates_not_private_ids(self):
        rows = delta.compare_collections(
            {"rooms": {"private_id": b"abc"}},
            {"rooms": {"private_id": b"xyz", "new_private_id": b"def"}},
        )
        printed = json.dumps(rows)
        self.assertNotIn("private_id", printed)
        self.assertEqual(rows[0]["updated"], 1)
        self.assertEqual(rows[0]["inserted"], 1)


if __name__ == "__main__":
    unittest.main()
