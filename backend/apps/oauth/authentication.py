"""DRF authentication for tokens held by MCP clients."""

from __future__ import annotations

import jwt
from django.contrib.auth import get_user_model
from oauth2_provider.contrib.rest_framework import OAuth2Authentication
from rest_framework import exceptions
from rest_framework.authentication import BaseAuthentication, get_authorization_header

from .resource_tokens import (
    RESOURCE_TOKEN_ALGORITHM,
    RESOURCE_TOKEN_KID,
    decode_resource_token,
)


class ExamInProgress(exceptions.PermissionDenied):
    default_code = "mcp_blocked_during_exam"
    default_detail = "MCP access is blocked until you submit the exam you are taking."


class NotTeachingStaff(exceptions.PermissionDenied):
    default_code = "mcp_teaching_staff_only"
    default_detail = "MCP is available to teachers, teaching assistants and administrators only."


def can_use_mcp(user) -> bool:
    """Teachers, admins, and anyone who teaches or assists in a classroom.

    Teaching assistants usually hold a student account, so the account role alone
    would lock them out.
    """
    if user.is_staff or user.is_superuser or user.role == "teacher":
        return True
    return user.classroom_memberships.filter(role__in=("teacher", "ta")).exists()


def _check_mcp_access(user) -> None:
    from apps.contests.services.anti_cheat_session import has_student_exam_in_progress

    if not can_use_mcp(user):
        raise NotTeachingStaff()
    # A teaching assistant can still be a student in another classroom.
    if has_student_exam_in_progress(user):
        raise ExamInProgress()


class MCPOAuthAuthentication(OAuth2Authentication):
    """Authenticate the opaque OAuth tokens issued to external MCP clients."""

    def authenticate(self, request):
        result = super().authenticate(request)
        if result is not None:
            _check_mcp_access(result[0])
        return result


class ResourceTokenAuthentication(BaseAuthentication):
    """Authenticate the signed MCP tokens issued to the AI worker."""

    def authenticate(self, request):
        parts = get_authorization_header(request).split()
        if len(parts) != 2 or parts[0].lower() != b"bearer":
            return None
        try:
            token = parts[1].decode("ascii")
        except UnicodeDecodeError:
            return None

        if token.count(".") != 2:
            return None
        try:
            header = jwt.get_unverified_header(token)
        except jwt.PyJWTError:
            return None
        if (
            header.get("alg") != RESOURCE_TOKEN_ALGORITHM
            or header.get("kid") != RESOURCE_TOKEN_KID
        ):
            return None

        try:
            claims = decode_resource_token(
                token,
                audience="qjudge-mcp",
                required_scopes=frozenset({"mcp"}),
            )
        except jwt.PyJWTError as exc:
            raise exceptions.AuthenticationFailed("Invalid resource token") from exc

        User = get_user_model()
        try:
            user = User.objects.get(pk=claims["sub"], is_active=True)
        except (User.DoesNotExist, ValueError, TypeError) as exc:
            raise exceptions.AuthenticationFailed("Invalid resource token subject") from exc
        _check_mcp_access(user)
        return user, claims

    def authenticate_header(self, request):
        return "Bearer"
