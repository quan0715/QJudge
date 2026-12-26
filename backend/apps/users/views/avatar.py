"""Current-user avatar upload views."""

from django.core.cache import cache
from rest_framework import serializers, status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from apps.core.api.envelope import contract_error_response

from apps.core.services.image_upload import ImageUploadError, upload_image
from apps.core.services import MarkdownImageStorageError

from .common import SchemaAPIView


class UserAvatarUploadView(SchemaAPIView):
    """POST /api/v1/users/me/avatar - upload current user's avatar and return public URL."""

    permission_classes = [IsAuthenticated]
    serializer_class = serializers.Serializer
    parser_classes = [MultiPartParser, FormParser]

    MAX_IMAGE_PIXELS = 24_000_000

    def post(self, request):
        try:
            image = upload_image(request, fallback_alt="avatar", max_pixels=self.MAX_IMAGE_PIXELS)
        except ImageUploadError as exc:
            return contract_error_response(request, exc.code, exc.public_message, status=status.HTTP_400_BAD_REQUEST)
        except MarkdownImageStorageError:
            return contract_error_response(
                request, "UPLOAD_FAILED", "Failed to upload image", status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        from ..models import UserProfile

        profile, _ = UserProfile.objects.get_or_create(user=request.user)
        profile.avatar_url = image.url
        profile.avatar_source = "manual"
        profile.save(update_fields=["avatar_url", "avatar_source", "updated_at"])
        cache.delete(f"user_preferences:v2:{request.user.id}")

        return Response(
            {"avatar_url": image.url, "content_type": image.content_type, "size": image.size, "alt": image.alt},
            status=status.HTTP_201_CREATED,
        )
