"""Markdown image upload/read APIs."""
from __future__ import annotations

from django.http import HttpResponse
from rest_framework import permissions, status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.services.image_upload import ImageUploadError, upload_image
from apps.core.services import (
    MarkdownImageNotFoundError,
    MarkdownImageStorageError,
    fetch_markdown_image,
    is_valid_markdown_image_object_key,
)


class MarkdownImageUploadView(APIView):
    """Upload image and return markdown-ready URL."""

    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        try:
            image = upload_image(request, fallback_alt="image")
        except ImageUploadError as exc:
            return Response({"error": exc.public_message}, status=status.HTTP_400_BAD_REQUEST)
        except MarkdownImageStorageError:
            return Response({"error": "Failed to upload image"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        return Response(
            {
                "url": image.url,
                "markdown": f"![{image.alt}]({image.url})",
                "content_type": image.content_type,
                "size": image.size,
            },
            status=status.HTTP_201_CREATED,
        )


class MarkdownImageReadView(APIView):
    """Read markdown image through backend proxy."""

    permission_classes = [permissions.AllowAny]
    authentication_classes: list = []

    def get(self, request, object_key: str):
        if not is_valid_markdown_image_object_key(object_key):
            return Response({"error": "Image not found"}, status=status.HTTP_404_NOT_FOUND)

        try:
            image = fetch_markdown_image(object_key)
        except MarkdownImageNotFoundError:
            return Response({"error": "Image not found"}, status=status.HTTP_404_NOT_FOUND)
        except MarkdownImageStorageError:
            return Response(
                {"error": "Failed to read image"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        response = HttpResponse(image.content, content_type=image.content_type)
        response["Content-Length"] = str(image.size)
        response["Cache-Control"] = "public, max-age=31536000, immutable"
        return response
