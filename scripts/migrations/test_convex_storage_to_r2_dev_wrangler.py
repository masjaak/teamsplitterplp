"""Offline safety tests for Wrangler OAuth R2 DEV importer."""
import hashlib
import io
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import zipfile
import convex_storage_to_r2_dev_wrangler as m

class TestWranglerMigration(unittest.TestCase):
    @staticmethod
    def item():
        content = b"plp-test-media"
        return {
            "zip_path": "_storage/abc.webp",
            "r2_key": "convex/abc",
            "sha256": hashlib.sha256(content).hexdigest(),
            "size": len(content),
            "content_type": "image/webp",
        }

    @staticmethod
    def archive():
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as archive:
            archive.writestr("_storage/abc.webp", b"plp-test-media")
        buffer.seek(0)
        return zipfile.ZipFile(buffer)

    def test_missing_does_not_confuse_generic_auth_or_npm_error(self):
        self.assertFalse(m.missing_object(subprocess.CompletedProcess([], 1, "", "401 Access denied")))
        self.assertFalse(m.missing_object(subprocess.CompletedProcess([], 1, "", "npm 404 package not found")))
        self.assertTrue(m.missing_object(subprocess.CompletedProcess([], 1, "", "NoSuchKey")))
        self.assertTrue(m.missing_object(subprocess.CompletedProcess([], 1, "", "object not found")))

    def test_wrong_cloudflare_account_aborts(self):
        with patch.object(m, "exec_wrangler", return_value=subprocess.CompletedProcess([], 0, "different-account", "")):
            with self.assertRaisesRegex(m.MigrationError, "WRANGLER_WRONG"):
                m.require_authenticated_account()

    def test_existing_matching_object_is_reused_without_upload(self):
        with self.archive() as archive, tempfile.TemporaryDirectory() as scratch:
            def mock_read(key, dest):
                dest.write_bytes(b"plp-test-media")
                return True
            with patch.object(m, "read_remote", side_effect=mock_read), patch.object(m, "exec_wrangler") as cli:
                self.assertEqual(m.transfer_verified(archive, self.item(), Path(scratch)), "already_verified")
                cli.assert_not_called()

    def test_existing_conflicting_object_refuses_overwrite(self):
        with self.archive() as archive, tempfile.TemporaryDirectory() as scratch:
            def mock_read(key, dest):
                dest.write_bytes(b"wrong data")
                return True
            with patch.object(m, "read_remote", side_effect=mock_read), patch.object(m, "exec_wrangler") as cli:
                with self.assertRaisesRegex(m.MigrationError, "SHA256"):
                    m.transfer_verified(archive, self.item(), Path(scratch))
                cli.assert_not_called()

    def test_upload_is_followed_by_full_remote_readback(self):
        with self.archive() as archive, tempfile.TemporaryDirectory() as scratch:
            reads = []
            def mock_read(key, dest):
                reads.append("get")
                if len(reads) == 1:
                    return False
                dest.write_bytes(b"plp-test-media")
                return True
            with patch.object(m, "read_remote", side_effect=mock_read), patch.object(m, "exec_wrangler", return_value=subprocess.CompletedProcess([],0,"")) as cli:
                self.assertEqual(m.transfer_verified(archive, self.item(), Path(scratch)), "uploaded_and_verified")
                self.assertEqual(reads, ["get", "get"])
                self.assertEqual(cli.call_count, 1)
                self.assertIn("--remote", cli.call_args.args)

    def test_failed_upload_never_commits_supabase_ledger(self):
        with tempfile.TemporaryDirectory() as scratch:
            with patch.object(m, "preflight", return_value=([self.item()], 12)), patch.object(m, "require_authenticated_account"), patch.object(m, "transfer_verified", side_effect=m.MigrationError("UPLOAD")), patch.object(m, "record_verified_in_supabase") as ledger, patch("zipfile.ZipFile"):
                with self.assertRaises(m.MigrationError):
                    m.run(Path(scratch) / "source.zip", Path(scratch), True)
                ledger.assert_not_called()

if __name__ == "__main__":
    unittest.main()
