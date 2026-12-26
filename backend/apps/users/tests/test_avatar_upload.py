"""Tests for /api/v1/users/me/avatar endpoint."""

from io import BytesIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase
from PIL import Image
from rest_framework import status
from rest_framework.test import APIClient

from apps.users.models import UserProfile

User = get_user_model()


def _make_png_bytes() -> bytes:
    buffer = BytesIO()
    image = Image.new("RGB", (8, 8), color=(255, 0, 0))
    image.save(buffer, format="PNG")
    return buffer.getvalue()


class UserAvatarUploadViewTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="avatar_user",
            email="avatar@example.com",
            password="testpass123",
        )
        self.url = "/api/v1/users/me/avatar"

    def test_upload_avatar_requires_auth(self):
        payload = _make_png_bytes()
        file_obj = BytesIO(payload)
        file_obj.name = "avatar.png"
        response = self.client.post(self.url, {"file": file_obj}, format="multipart")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    @patch("apps.core.services.image_upload.store_markdown_image")
    @patch("apps.core.services.image_upload.build_markdown_image_object_key")
    def test_upload_avatar_success(self, mock_key, mock_store):
        self.client.force_authenticate(user=self.user)
        mock_key.return_value = "markdown/2026/03/0123456789abcdef0123456789abcdef.png"

        payload = _make_png_bytes()
        file_obj = BytesIO(payload)
        file_obj.name = "avatar.png"
        response = self.client.post(self.url, {"file": file_obj}, format="multipart")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(set(response.json()), {"data", "meta"})
        self.assertIn("/api/v1/markdown/images/markdown/2026/03/", response.json()["data"]["avatar_url"])
        self.assertEqual(response.json()["data"]["content_type"], "image/png")
        self.assertEqual(response.json()["data"]["size"], len(payload))
        mock_store.assert_called_once()

        profile = UserProfile.objects.get(user=self.user)
        self.assertEqual(profile.avatar_source, "manual")
        self.assertEqual(profile.avatar_url, response.json()["data"]["avatar_url"])

    def test_upload_avatar_rejects_non_image(self):
        self.client.force_authenticate(user=self.user)
        file_obj = BytesIO(b"not-image")
        file_obj.name = "avatar.txt"
        response = self.client.post(self.url, {"file": file_obj}, format="multipart")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.json()["errors"][0]["code"], 'unsupported_image')

    def test_upload_avatar_rejects_corrupt_png(self):
        self.client.force_authenticate(user=self.user)
        payload = bytearray(_make_png_bytes())
        payload[payload.index(b"IDAT") + 4] ^= 0xFF
        file_obj = BytesIO(bytes(payload))
        file_obj.name = "avatar.png"
        response = self.client.post(self.url, {"file": file_obj}, format="multipart")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.json()["errors"][0]["code"], 'unsupported_image')
