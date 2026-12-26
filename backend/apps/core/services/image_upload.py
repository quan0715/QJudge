"""Shared upload rules for inline images and user avatars."""
from dataclasses import dataclass
from pathlib import Path

from django.conf import settings
from django.urls import reverse

from .image_validation import InvalidImageError, inspect_image
from .markdown_image_storage import build_markdown_image_object_key, store_markdown_image

SUPPORTED_IMAGE_FORMATS = {
    "PNG": ("png", "image/png"),
    "JPEG": ("jpg", "image/jpeg"),
    "WEBP": ("webp", "image/webp"),
    "GIF": ("gif", "image/gif"),
}


_UPLOAD_MESSAGES = {
    "FILE_REQUIRED": "file is required",
    "EMPTY_FILE": "Uploaded file is empty",
    "UNSUPPORTED_IMAGE": "Unsupported image file",
    "IMAGE_TOO_LARGE": "Image dimensions exceed allowed pixel count",
    "UNSUPPORTED_IMAGE_FORMAT": "Unsupported image format. Use png/jpg/jpeg/webp/gif",
}


class ImageUploadError(ValueError):
    """Only known validation messages cross the API boundary."""

    def __init__(self, code: str, *, max_bytes: int | None = None):
        self.code = code
        if code == "FILE_TOO_LARGE" and max_bytes is not None:
            self.public_message = f"File is too large (max {max_bytes} bytes)"
        else:
            self.public_message = _UPLOAD_MESSAGES.get(code, "Invalid image file")
        super().__init__(self.public_message)


@dataclass(frozen=True)
class UploadedImage:
    url: str
    content_type: str
    size: int
    alt: str


def _alt_text(file_name: str, fallback: str) -> str:
    stem = Path(file_name).stem.strip()
    return stem.translate(str.maketrans("", "", "[]()"))[:80] or fallback


def _build_image_url(request, object_key: str) -> str:
    path = reverse("markdown-image-read", kwargs={"object_key": object_key})
    base_url = (settings.MARKDOWN_IMAGE_PUBLIC_BASE_URL or "").strip()
    if base_url:
        return f"{base_url.rstrip('/')}{path}"
    return request.build_absolute_uri(path)


def upload_image(request, *, fallback_alt: str, max_pixels: int | None = None) -> UploadedImage:
    uploaded = request.FILES.get("file")
    if not uploaded:
        raise ImageUploadError("FILE_REQUIRED")

    max_bytes = int(getattr(settings, "MARKDOWN_IMAGE_MAX_BYTES", 5 * 1024 * 1024))
    if uploaded.size > max_bytes:
        raise ImageUploadError("FILE_TOO_LARGE", max_bytes=max_bytes)
    payload = uploaded.read(max_bytes + 1)
    if not payload:
        raise ImageUploadError("EMPTY_FILE")
    if len(payload) > max_bytes:
        raise ImageUploadError("FILE_TOO_LARGE", max_bytes=max_bytes)

    try:
        image = inspect_image(payload)
    except InvalidImageError as exc:
        raise ImageUploadError("UNSUPPORTED_IMAGE") from exc
    if max_pixels is not None and image.width * image.height > max_pixels:
        raise ImageUploadError("IMAGE_TOO_LARGE")
    if image.format not in SUPPORTED_IMAGE_FORMATS:
        raise ImageUploadError("UNSUPPORTED_IMAGE_FORMAT")

    extension, content_type = SUPPORTED_IMAGE_FORMATS[image.format]
    key = build_markdown_image_object_key(extension)
    store_markdown_image(content=payload, object_key=key, content_type=content_type)
    return UploadedImage(
        url=_build_image_url(request, key),
        content_type=content_type,
        size=len(payload),
        alt=_alt_text(uploaded.name, fallback_alt),
    )
