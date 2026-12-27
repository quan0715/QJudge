import base64
from unittest.mock import patch

import pytest

from apps.contests.services import integrity_finalize


@pytest.mark.parametrize("invalid", [None, "Content-Length", "x-amz-checksum-sha256"])
def test_verify_stored_manifest_representation(invalid):
    digest = "aa" * 32
    headers = {
        "Content-Length": "1024",
        "x-amz-checksum-sha256": base64.b64encode(bytes.fromhex(digest)).decode(),
    }
    if invalid:
        headers[invalid] = "wrong"
    with patch.object(integrity_finalize, "get_s3_client"), \
            patch.object(integrity_finalize, "_archive_bucket", return_value="private"), \
            patch.object(integrity_finalize.httpx, "head") as head:
        head.return_value.headers = headers
        args = dict(object_key="archive.json", sha256=digest, byte_length=1024)
        if invalid:
            with pytest.raises(OSError):
                integrity_finalize.verify_candidate(**args)
        else:
            integrity_finalize.verify_candidate(**args)
        request_headers = head.call_args.kwargs["headers"]
        assert request_headers["Accept-Encoding"] == "identity"
        assert request_headers["x-amz-checksum-mode"] == "ENABLED"
