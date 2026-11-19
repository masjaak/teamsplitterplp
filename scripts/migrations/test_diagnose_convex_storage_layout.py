#!/usr/bin/env python3
"""Synthetic tests for privacy-preserving Convex export storage diagnosis."""
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile
import diagnose_convex_storage_layout as D


class StorageLayoutDiagnosticTests(unittest.TestCase):
    def create_zip(self, directory, name_mode="exact", include_blobs=True, include_hash=True):
        path = Path(directory) / "sample.zip"
        content = b"synthetic-test-only-no-personal-data"
        digest = hashlib.sha256(content).hexdigest()
        items = [
            {"_id": "fake_storage_id_1", "size": len(content)},
            {"_id": "fake_storage_id_2", "size": len(content)+1}
        ]
        blobs = [content, content + b"!"]
        for item, data in zip(items, blobs):
            if include_hash:
                item["sha256"] = hashlib.sha256(data).hexdigest()
        with ZipFile(path, "w") as zf:
            zf.writestr("_storage/documents.jsonl",
                        "".join(json.dumps(item)+"\n" for item in items))
            zf.writestr("_storage/generated_schema.jsonl", "{}\n")
            if include_blobs:
                for i, data in enumerate(blobs):
                    if name_mode == "exact":
                        filename = f"_storage/{items[i]['_id']}"
                    elif name_mode == "hash":
                        filename = "_storage/" + hashlib.sha256(data).hexdigest()
                    else:
                        filename = f"_storage/other_prefix_{i}"
                    zf.writestr(filename, data)
            zf.writestr("rooms/documents.jsonl", '{"_id":"example"}\n')
        return path

    def test_exact_id_archive_reports_full_match(self):
        with tempfile.TemporaryDirectory() as td:
            diag = D.analyze(self.create_zip(td))
            self.assertEqual(diag["metadata_records"], 2)
            self.assertEqual(diag["storage_folder_binary_candidates"], 2)
            self.assertEqual(diag["exact_id_filename_matches"], 2)
            self.assertEqual(diag["assessment"], "ALL_BLOBS_FOUND_BY_ID")
            self.assertTrue(diag["safe_to_share"])

    def test_alternate_content_addressed_archive_detected_by_sha(self):
        with tempfile.TemporaryDirectory() as td:
            diag = D.analyze(self.create_zip(td, name_mode="hash"))
            self.assertEqual(diag["exact_id_filename_matches"], 0)
            self.assertEqual(diag["metadata_hashes_found_in_zip_blob_bytes"], 2)
            self.assertEqual(diag["assessment"], "ALL_BLOBS_FOUND_BY_SHA256")

    def test_missing_binary_files_is_explicit(self):
        with tempfile.TemporaryDirectory() as td:
            diag = D.analyze(self.create_zip(td, include_blobs=False))
            self.assertEqual(diag["assessment"], "NO_BLOB_FILES_IN_STORAGE_FOLDER")
            self.assertEqual(diag["metadata_records"], 2)

    def test_diagnostic_output_contains_no_storage_ids(self):
        with tempfile.TemporaryDirectory() as td:
            diag = D.analyze(self.create_zip(td, name_mode="other"))
            output = json.dumps(diag)
            self.assertNotIn("fake_storage_id_1", output)
            self.assertNotIn("other_prefix_0", output)
            self.assertNotIn("synthetic-test-only-no-personal-data", output)

    def test_b64url_hash_supported(self):
        import base64
        digest = hashlib.sha256(b"synthetic").digest()
        value = base64.urlsafe_b64encode(digest).decode().rstrip("=")
        self.assertEqual(D.parse_sha(value), digest.hex())


if __name__ == "__main__":
    unittest.main()
