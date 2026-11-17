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

    def test_s3_diagnostic_is_stage_specific_and_redacts_private_input(self):
        class FakeS3Exception(Exception):
            response = {
                "Error": {"Code": "AccessDenied", "Message": "SECRET-NEVER-SHOW"},
                "ResponseMetadata": {"HTTPStatusCode": 403},
            }
        original = FakeS3Exception(
            "SECRET-NEVER-SHOW object=private-storage-id"
        )
        wrapped = migration.R2StepError("LIST_OBJECTS", original)
        diagnostic = migration.safe_r2_error(wrapped)
        self.assertEqual(
            diagnostic,
            "R2_STAGE=LIST_OBJECTS S3_CODE=AccessDenied HTTP=403 ERROR_CLASS=other",
        )
        self.assertNotIn("SECRET", diagnostic)
        self.assertNotIn("private-storage-id", diagnostic)

    def test_s3_operation_error_is_wrapped_with_phase(self):
        def denied(*args, **kwargs):
            raise RuntimeError("sensitive-member-file")
        with self.assertRaises(migration.R2StepError) as caught:
            migration.s3_call("LIST_OBJECTS", denied, Bucket=migration.BUCKET)
        self.assertEqual(caught.exception.phase, "LIST_OBJECTS")
        self.assertNotIn("sensitive-member-file",
                         migration.safe_r2_error(caught.exception))

    def test_r2_credential_validation_detects_swapped_key_and_secret(self):
        key = "a" * 32
        secret = "b" * 64
        self.assertEqual(
            migration.check_r2_credential_shape(secret, key),
            "ACCESS_AND_SECRET_KEYS_APPEAR_SWAPPED"
        )
        self.assertEqual(
            migration.check_r2_credential_shape(key, secret),
            "STANDARD_R2_S3_KEY_SHAPE_OK"
        )

    def test_r2_credential_validation_detects_wrong_account_id(self):
        self.assertEqual(
            migration.check_r2_credential_shape(migration.ACCOUNT_ID, "b"*64),
            "ACCOUNT_ID_USED_INSTEAD_OF_ACCESS_KEY"
        )

    def test_r2_credential_validation_rejects_bad_format_without_network(self):
        for access, secret, expected in (
            ("not-an-access-key", "b"*64, "ACCESS_KEY_NOT_32_HEX"),
            ("a"*32, "short-secret", "SECRET_KEY_NOT_64_HEX"),
            ("", "b"*64, "CREDENTIAL_MISSING"),
        ):
            with self.subTest(expected=expected):
                self.assertEqual(migration.check_r2_credential_shape(access, secret), expected)
                with self.assertRaises(migration.R2CredentialShapeError):
                    migration.r2_client(access, secret)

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

    def test_urlsafe_unpadded_source_sha256_is_supported(self):
        import base64
        from hashlib import sha256
        content = b"synthetic-digest-test"
        encoded = base64.urlsafe_b64encode(sha256(content).digest()).decode().rstrip("=")
        self.assertEqual(migration.expected_hash(encoded), sha256(content).hexdigest())

    def test_extension_filename_with_hash_is_valid(self):
        with tempfile.TemporaryDirectory() as folder:
            zip_file = Path(folder) / "with_extension.zip"
            payload = b"synthetic-photo-bytes"
            digest = hashlib.sha256(payload).hexdigest()
            with ZipFile(zip_file, "w") as archive:
                archive.writestr(
                    "_storage/documents.jsonl",
                    json.dumps({
                        "_id": "fake_blob_id",
                        "size": len(payload),
                        "sha256": digest,
                        "contentType": "image/jpeg",
                    }) + "\n")
                archive.writestr("_storage/fake_blob_id.jpg", payload)
            with mock.patch.object(migration, "EXPECTED_MEDIA", 1):
                items, length = migration.zip_inventory(zip_file)
            self.assertEqual(length, len(payload))
            self.assertEqual(items[0]["zip_path"], "_storage/fake_blob_id.jpg")
            self.assertEqual(items[0]["r2_key"], "convex/fake_blob_id")
            self.assertEqual(items[0]["sha256"], digest)

    def test_two_storage_ids_may_have_identical_file_bytes(self):
        with tempfile.TemporaryDirectory() as folder:
            zip_file = Path(folder) / "duplicate_content.zip"
            payload = b"same-image-bytes"
            digest = hashlib.sha256(payload).hexdigest()
            with ZipFile(zip_file, "w") as archive:
                archive.writestr(
                    "_storage/documents.jsonl",
                    "".join(json.dumps({
                        "_id": ident, "size": len(payload),
                        "sha256": digest, "contentType": "image/png",
                    }) + "\n" for ident in ("storage_a", "storage_b"))
                )
                archive.writestr("_storage/storage_a.png", payload)
                archive.writestr("_storage/storage_b.png", payload)
            with mock.patch.object(migration, "EXPECTED_MEDIA", 2):
                items, length = migration.zip_inventory(zip_file)
            self.assertEqual(len(items), 2)
            self.assertEqual(length, 2 * len(payload))
            self.assertEqual(len({item["r2_key"] for item in items}), 2)

    def test_extension_name_ambiguity_blocks_import(self):
        with tempfile.TemporaryDirectory() as folder:
            zip_file = Path(folder) / "ambiguous.zip"
            payload = b"synthetic-image"
            with ZipFile(zip_file, "w") as archive:
                archive.writestr("_storage/documents.jsonl",
                    json.dumps({"_id": "fake_blob_id", "size": len(payload)})+"\n")
                archive.writestr("_storage/fake_blob_id.png", payload)
                archive.writestr("_storage/fake_blob_id.jpg", payload)
            with mock.patch.object(migration, "EXPECTED_MEDIA", 1):
                with self.assertRaisesRegex(
                    migration.StoragePreflightError, "STORAGE_BLOB_FILENAME_AMBIGUOUS"
                ):
                    migration.zip_inventory(zip_file)

    def test_wrong_extension_file_content_is_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            zip_file = Path(folder) / "bad_hash.zip"
            expected = hashlib.sha256(b"correct").hexdigest()
            with ZipFile(zip_file, "w") as archive:
                archive.writestr("_storage/documents.jsonl",
                    json.dumps({"_id": "fake_blob_id", "size": 5,
                                "sha256": expected})+"\n")
                archive.writestr("_storage/fake_blob_id.bin", b"wrong")
            with mock.patch.object(migration, "EXPECTED_MEDIA", 1):
                with self.assertRaisesRegex(
                    migration.StoragePreflightError, "STORAGE_BLOB_HASH_MISMATCH"
                ):
                    migration.zip_inventory(zip_file)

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
