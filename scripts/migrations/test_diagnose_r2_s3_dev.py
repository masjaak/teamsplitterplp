#!/usr/bin/env python3
"""Offline tests for read-only S3 diagnostic. No tokens or network required."""
import json
import unittest
import diagnose_r2_s3_dev as diag


class FakeS3Exception(Exception):
    def __init__(self, code="InvalidArgument", status=400, message="Invalid argument: Authorization", argument=None):
        self.response={
            "Error":{"Code":code, "Message":message,
                     "ArgumentName":argument},
            "ResponseMetadata":{"HTTPStatusCode":status},
        }


class FakeClient:
    def __init__(self, fail_first, fail_second, fail_head):
        self.fail_first=fail_first
        self.fail_second=fail_second
        self.fail_head=fail_head
        self.list_calls=[]
        self.head_calls=[]
    def list_objects_v2(self, **kwargs):
        self.list_calls.append(kwargs)
        ex=self.fail_first if len(self.list_calls)==1 else self.fail_second
        if ex: raise ex
        return {"Contents":[]}
    def head_object(self, **kwargs):
        self.head_calls.append(kwargs)
        if self.fail_head: raise self.fail_head
        return {"ContentLength":0}


class R2DiagnosticTests(unittest.TestCase):
    def test_fixed_safe_argument_category_from_private_error_message(self):
        ex=FakeS3Exception(message="Authorization malformed; ACCESS_KEY_SECRET_DONT_PRINT")
        result=diag.safe_result("LIST_MINIMAL",ex)
        self.assertEqual(result["s3_code"],"InvalidArgument")
        self.assertEqual(result["http_status"],400)
        self.assertEqual(result["argument_category"],"AUTHORIZATION")
        self.assertNotIn("ACCESS_KEY_SECRET_DONT_PRINT",json.dumps(result))

    def test_unknown_argument_not_exposed(self):
        ex=FakeS3Exception(message="something PRIVATE_URL_PRIVATE_ID",
                           argument="private data: abc")
        result=diag.safe_result("LIST_WITH_PREFIX",ex)
        self.assertEqual(result["argument_category"],"UNSPECIFIED")
        self.assertNotIn("abc",json.dumps(result))
        self.assertNotIn("PRIVATE_URL_PRIVATE_ID",json.dumps(result))

    def test_independent_read_only_operations_are_attempted(self):
        client=FakeClient(
            FakeS3Exception(message="Authorization invalid"),
            None,
            FakeS3Exception(code="404",status=404,message="Not found")
        )
        results=diag.probe(client)
        self.assertEqual(len(results),3)
        self.assertEqual(results[0]["s3_code"],"InvalidArgument")
        self.assertEqual(results[1]["outcome"],"SUCCESS")
        self.assertEqual(results[2]["http_status"],404)
        self.assertEqual(client.list_calls[0],{"Bucket":"plp-media-dev"})
        self.assertEqual(client.list_calls[1],{
            "Bucket":"plp-media-dev","Prefix":"convex/","MaxKeys":1,
        })
        self.assertEqual(len(client.head_calls),1)
        self.assertFalse(hasattr(client,"upload_fileobj"))

    def test_safe_session_token_hint(self):
        ex=FakeS3Exception(message="X-Amz-Security-Token invalid")
        self.assertEqual(diag.safe_result("LIST_MINIMAL",ex)["argument_category"],"SESSION_TOKEN")

    def test_swapped_key_detection_prevents_any_network_requests(self):
        from unittest import mock
        from contextlib import redirect_stdout
        import io
        out = io.StringIO()
        with mock.patch.object(diag.getpass, "getpass", side_effect=["b"*64, "a"*32]):
            with mock.patch.object(diag, "r2_client") as client:
                with redirect_stdout(out):
                    result = diag.main()
                client.assert_not_called()
        self.assertEqual(result, 0)
        parsed = json.loads(out.getvalue()[out.getvalue().index("{"):])
        self.assertEqual(parsed["credential_shape"], "ACCESS_AND_SECRET_KEYS_APPEAR_SWAPPED")
        self.assertEqual(parsed["network_requests_sent"], 0)
        self.assertNotIn("b"*64, out.getvalue())

    def test_server_access_key_length_hint_is_sanitized(self):
        error = FakeS3Exception(
            code="InvalidArgument", status=400,
            message="Credential access key has length 64, should be 32; PRIVATE_DATA"
        )
        safe = diag.safe_result("LIST_MINIMAL", error)
        self.assertEqual(safe["argument_category"], "ACCESS_KEY_LENGTH")
        self.assertNotIn("PRIVATE_DATA", json.dumps(safe))

    def test_unknown_exceptions_result_in_opaque_code(self):
        result=diag.safe_result("LIST_MINIMAL",RuntimeError("secret request headers"))
        self.assertEqual(result["s3_code"],"unknown")
        self.assertEqual(result["http_status"],0)
        self.assertNotIn("secret",json.dumps(result))


if __name__ == "__main__":
    unittest.main()
