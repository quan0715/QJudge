from io import BytesIO
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import RequestFactory
from PIL import Image

from apps.core.services import MarkdownImageStorageError, image_upload
from apps.core.views.markdown_images import MarkdownImageUploadView
from apps.users.views.avatar import UserAvatarUploadView


def image_bytes(fmt="PNG"):
    stream = BytesIO()
    Image.new("RGB", (8, 6)).save(stream, format=fmt)
    return stream.getvalue()


@pytest.fixture
def storage(monkeypatch, settings):
    settings.MARKDOWN_IMAGE_MAX_BYTES = 4096
    settings.MARKDOWN_IMAGE_PUBLIC_BASE_URL = ""
    store = Mock()
    monkeypatch.setattr(image_upload, "store_markdown_image", store)
    return store


@pytest.mark.parametrize("fmt,extension,mime", [
    ("JPEG", "jpg", "image/jpeg"), ("WEBP", "webp", "image/webp"),
    ("PNG", "png", "image/png"), ("GIF", "gif", "image/gif"),
])
def test_format_comes_from_bytes_and_alt_is_markdown_safe(storage, fmt, extension, mime):
    payload = image_bytes(fmt)
    request = RequestFactory().post("/", {"file": SimpleUploadedFile("[a](b).txt", payload)})
    image = image_upload.upload_image(request, fallback_alt="image")
    key = storage.call_args.kwargs["object_key"]
    storage.assert_called_once_with(content=payload, object_key=key, content_type=mime)
    assert key.endswith("." + extension)
    assert image.url.startswith("http://testserver/") and image.url.endswith(key)
    assert (image.alt, image.size, image.content_type) == ("ab", len(payload), mime)


@pytest.mark.parametrize("fallback", ["avatar", "image"])
def test_public_base_and_alt_fallback(storage, settings, fallback):
    settings.MARKDOWN_IMAGE_PUBLIC_BASE_URL = " https://media.example.org/site/ "
    request = RequestFactory().post("/", {"file": SimpleUploadedFile("[]().png", image_bytes())})
    image = image_upload.upload_image(request, fallback_alt=fallback)
    assert image.url.startswith("https://media.example.org/site/")
    assert image.alt == fallback


def test_size_is_checked_before_and_after_read(storage, settings):
    settings.MARKDOWN_IMAGE_MAX_BYTES = 4
    file = Mock(size=5)
    request = SimpleNamespace(FILES={"file": file})
    with pytest.raises(image_upload.ImageUploadError, match="max 4 bytes"):
        image_upload.upload_image(request, fallback_alt="avatar")
    file.read.assert_not_called()
    file.size = 1
    file.read.return_value = b"12345"
    with pytest.raises(image_upload.ImageUploadError, match="max 4 bytes"):
        image_upload.upload_image(request, fallback_alt="avatar")
    file.read.assert_called_once_with(5)
    storage.assert_not_called()


def test_avatar_pixel_limit_is_not_applied_to_markdown(storage, monkeypatch):
    monkeypatch.setattr(UserAvatarUploadView, "MAX_IMAGE_PIXELS", 47)
    def request():
        return RequestFactory().post("/", {"file": SimpleUploadedFile("a.png", image_bytes())})

    response = UserAvatarUploadView().post(request())
    assert response.status_code == 400
    assert response.data["errors"][0]["code"] == "image_too_large"
    storage.assert_not_called()
    assert MarkdownImageUploadView().post(request()).status_code == 201
    storage.assert_called_once()


@pytest.mark.parametrize("payload,code,status", [
    (None, "file_required", 400), (b"", "empty_file", 400),
    (b"not an image", "unsupported_image", 400),
    (image_bytes(), "upload_failed", 500),
])
def test_failures_keep_distinct_response_contracts(storage, payload, code, status):
    storage.side_effect = MarkdownImageStorageError("private storage error")
    def request():
        files = {} if payload is None else {"file": SimpleUploadedFile("a.png", payload)}
        return RequestFactory().post("/", files)

    avatar = UserAvatarUploadView().post(request())
    markdown = MarkdownImageUploadView().post(request())
    assert avatar.status_code == markdown.status_code == status
    error = avatar.data["errors"][0]
    assert error["code"] == code
    assert markdown.data == {"error": error["message"]}
    assert "private" not in error["message"]
    assert storage.call_count == (2 if status == 500 else 0)


def test_public_image_errors_never_render_exception_text(monkeypatch):
    error = image_upload.ImageUploadError("UNSUPPORTED_IMAGE")
    error.args = ("private diagnostic",)
    for module, view in [
        ("apps.users.views.avatar", UserAvatarUploadView),
        ("apps.core.views.markdown_images", MarkdownImageUploadView),
    ]:
        monkeypatch.setattr(module + ".upload_image", Mock(side_effect=error))
        response = view().post(RequestFactory().post("/"))
        assert response.status_code == 400
        assert "private diagnostic" not in str(response.data)
        assert "Unsupported image file" in str(response.data)
