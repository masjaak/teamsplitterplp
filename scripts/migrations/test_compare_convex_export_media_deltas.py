"""Synthetic no-private-data tests for Convex storage-blob deltas."""
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

import compare_convex_export_media_deltas as media_delta


def make_export(root, name, blobs, invalid_hash_for=None):
    path = Path(root) / name
    rows = []
    with ZipFile(path, "w") as archive:
        for storage_id, (content, content_type) in blobs.items():
            digest = hashlib.sha256(content).hexdigest()
            rows.append({
                "_id": storage_id,
                "size": len(content),
                "contentType": content_type,
                "sha256": "0" * 64 if storage_id == invalid_hash_for else digest,
            })
            archive.writestr(f"_storage/{storage_id}.bin", content)
        archive.writestr(
            "_storage/documents.jsonl",
            "".join(json.dumps(row, separators=(",", ":")) + "\n" for row in rows),
        )
    return path


class ConvexStorageDeltaTests(unittest.TestCase):
    def test_compares_by_storage_id_and_full_blob_digest(self):
        with tempfile.TemporaryDirectory() as tmp:
            baseline = make_export(tmp, "baseline.zip", {
                "storage_id_shared_1": (b"unchanged", "image/png"),
                "storage_id_updated_1": (b"old", "image/png"),
                "storage_id_deleted_1": (b"gone", "image/jpeg"),
                "storage_id_duplicate_content_a": (b"same", "image/png"),
            })
            fresh = make_export(tmp, "fresh.zip", {
                "storage_id_shared_1": (b"unchanged", "image/png"),
                "storage_id_updated_1": (b"new", "image/png"),
                "storage_id_inserted_1": (b"new object", "image/webp"),
                "storage_id_duplicate_content_b": (b"same", "image/png"),
            })

            result = media_delta.compare_exports(baseline, fresh)

        self.assertEqual(result["objects"], {
            "baseline": 4,
            "fresh": 4,
            "inserted": 2,
            "updated": 1,
            "deleted": 2,
            "unchanged": 1,
        })
        self.assertEqual(result["bytes"], {
            "baseline": len(b"unchanged") + len(b"old") + len(b"gone") + len(b"same"),
            "fresh": len(b"unchanged") + len(b"new") + len(b"new object") + len(b"same"),
        })
        rendered = json.dumps(result)
        for private_id in (
            "storage_id_shared_1",
            "storage_id_updated_1",
            "storage_id_deleted_1",
            "storage_id_inserted_1",
            "storage_id_duplicate_content_a",
            "storage_id_duplicate_content_b",
        ):
            self.assertNotIn(json.dumps(private_id), rendered)

    def test_refuses_blob_bytes_that_do_not_match_source_metadata(self):
        with tempfile.TemporaryDirectory() as tmp:
            bad = make_export(tmp, "bad.zip", {"mismatch": (b"actual", "image/png")}, "mismatch")
            good = make_export(tmp, "good.zip", {"mismatch": (b"actual", "image/png")})

            with self.assertRaisesRegex(media_delta.StoragePreflightError, "STORAGE_BLOB_HASH_MISMATCH"):
                media_delta.compare_exports(bad, good)

    def test_metadata_only_change_counts_as_an_update(self):
        with tempfile.TemporaryDirectory() as tmp:
            baseline = make_export(tmp, "baseline.zip", {"same_id": (b"same", "image/png")})
            fresh = make_export(tmp, "fresh.zip", {"same_id": (b"same", "image/jpeg")})

            result = media_delta.compare_exports(baseline, fresh)

        self.assertEqual(result["objects"]["updated"], 1)
        self.assertEqual(result["objects"]["unchanged"], 0)


if __name__ == "__main__":
    unittest.main()
