#!/usr/bin/env python3
"""Offline-only R2 media migration tests using fake files and fake S3 clients."""
import hashlib
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest import mock
from zipfile import ZipFile

import convex_storage_to_r2_dev as migration


class MissingObject(Exception):
    response = {"Error": {"Code": "404"}}


class FakeClient:
    def __init__(self):
        self.objects = {}
        self.uploads = 0

    def head_object(self, Bucket, Key):
        if (Bucket, Key) not in self.objects:
            raise MissingObject()
        content, metadata = self.objects[Bucket, Key]
        return {"ContentLength": len(content), "Metadata": metadata}

    def upload_fileobj(self, file, bucket, key, ExtraArgs, Config):
        self.uploads += 1
        self.objects[bucket, key] = (file.read(), ExtraArgs["Metadata"])

    def get_object(self, Bucket, Key):
        content, _ = self.objects[Bucket, Key]
        return {"Body": io.BytesIO(content)}


class ConvexStorageToR2Tests(unittest.TestCase):
    def fixture(self, folder):
        zip_file = Path(folder) / "sample.zip"
        contents = b"fake-private-binary-data"
        digest = hashlib.sha256(contents).hexdigest()
        metadata = {
            "_id": "fake_blob_id",
            "size": len(contents),
            "contentType": "image/jpeg",
            "sha256": digest,
        }
        with ZipFile(zip_file, "w") as file:
            file.writestr("_storage/documents.jsonl", json.dumps(metadata) + "\n")
            file.writestr("_storage/fake_blob_id", contents)
        return zip_file

    def test_inventory_verifies_zip_bytes_and_checksums(self):
        with tempfile.TemporaryDirectory() as folder:
            zip_file = self.fixture(folder)
            with mock.patch.object(migration, "EXPECTED_MEDIA", 1):
                items, total = migration.zip_inventory(zip_file)
            self.assertEqual(total, len(b"fake-private-binary-data"))
            self.assertEqual(items[0]["r2_key"], "convex/fake_blob_id")
            self.assertEqual(items[0]["content_type"], "image/jpeg")

    def test_upload_resumes_and_verifies_remote_bytes(self):
        with tempfile.TemporaryDirectory() as folder:
            zip_file = self.fixture(folder)
            with mock.patch.object(migration, "EXPECTED_MEDIA", 1):
                items, _ = migration.zip_inventory(zip_file)
            client = FakeClient()
            migration.ensure_r2_files(client, zip_file, items)
            migration.ensure_r2_files(client, zip_file, items)
            self.assertEqual(client.uploads, 1)

    def test_conflicting_existing_r2_object_fails_closed(self):
        with tempfile.TemporaryDirectory() as folder:
            zip_file = self.fixture(folder)
            with mock.patch.object(migration, "EXPECTED_MEDIA", 1):
                items, _ = migration.zip_inventory(zip_file)
            client = FakeClient()
            client.objects[(migration.BUCKET, items[0]["r2_key"])] = (
                b"wrong content", {"sha256": "invalid"})
            with self.assertRaisesRegex(RuntimeError, "conflicts with snapshot"):
                migration.ensure_r2_files(client, zip_file, items)
            self.assertEqual(client.uploads, 0)

    def test_storage_directory_entry_does_not_count_as_blob(self):
        with tempfile.TemporaryDirectory() as folder:
            zip_file = self.fixture(folder)
            with ZipFile(zip_file, "a") as file:
                file.writestr("_storage/", b"")
            with mock.patch.object(migration, "EXPECTED_MEDIA", 1):
                items, _ = migration.zip_inventory(zip_file)
            self.assertEqual(len(items), 1)

    def test_generated_schema_is_not_a_storage_blob(self):
        with tempfile.TemporaryDirectory() as folder:
            zip_file = self.fixture(folder)
            with ZipFile(zip_file, "a") as file:
                file.writestr("_storage/generated_schema.jsonl", "[]\n")
            with mock.patch.object(migration, "EXPECTED_MEDIA", 1):
                items, _ = migration.zip_inventory(zip_file)
            self.assertEqual(len(items), 1)

    def test_unexpected_storage_blob_fails_closed(self):
        with tempfile.TemporaryDirectory() as folder:
            zip_file = self.fixture(folder)
            with ZipFile(zip_file, "a") as file:
                file.writestr("_storage/unlisted_blob", b"not in metadata")
            with mock.patch.object(migration, "EXPECTED_MEDIA", 1):
                with self.assertRaisesRegex(migration.StoragePreflightError, "STORAGE_BLOB_INVENTORY_MISMATCH"):
                    migration.zip_inventory(zip_file)

    def test_source_metadata_mismatch_blocks_upload(self):
        with tempfile.TemporaryDirectory() as folder:
            zip_file = self.fixture(folder)
            with ZipFile(zip_file, "w") as file:
                file.writestr("_storage/documents.jsonl",
                              json.dumps({"_id": "fake_blob_id", "size": 999}) + "\n")
                file.writestr("_storage/fake_blob_id", b"fake-private-binary-data")
            with mock.patch.object(migration, "EXPECTED_MEDIA", 1):
                with self.assertRaisesRegex(migration.StoragePreflightError, "STORAGE_BLOB_SIZE_MISMATCH"):
                    migration.zip_inventory(zip_file)


if __name__ == "__main__":
    unittest.main()
