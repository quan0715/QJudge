"""RFC 7591 dynamic client registration for MCP clients."""
import json
import secrets
from urllib.parse import urlparse

from django.conf import settings
from django.http import JsonResponse
from drf_spectacular.utils import extend_schema
from oauth2_provider.models import Application
from rest_framework.permissions import AllowAny
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

SUPPORTED_GRANT_TYPES = ["authorization_code", "refresh_token"]
LOOPBACK_HOSTS = {"localhost", "127.0.0.1", "::1"}


class ClientRegistrationThrottle(AnonRateThrottle):
    # Hosted clients register each user's connection from a few shared addresses.
    scope = "oauth_register"


def _metadata_error(description: str) -> JsonResponse:
    return JsonResponse(
        {"error": "invalid_client_metadata", "error_description": description}, status=400
    )


def _redirect_uri_problem(uri) -> str | None:
    # Registered URIs are stored separated by spaces, so one may not contain any.
    if not isinstance(uri, str) or len(uri) > 2048 or uri.split() != [uri]:
        return "redirect_uris must be URLs of at most 2048 characters without spaces"
    invalid = f"Invalid redirect_uri: {uri}"
    try:
        parsed = urlparse(uri)
        host = parsed.hostname
    except ValueError:
        return invalid
    if (
        parsed.scheme not in settings.OAUTH2_PROVIDER["ALLOWED_REDIRECT_URI_SCHEMES"]
        or parsed.fragment
    ):
        return invalid
    # HTTPS may point at any host (ChatGPT, Notion AI). HTTP is for local clients only.
    if parsed.scheme in {"http", "https"} and (not host or parsed.username is not None):
        return invalid
    if parsed.scheme == "http" and host not in LOOPBACK_HOSTS:
        return f"http redirect_uris must use a loopback address (localhost, 127.0.0.1, [::1]): {uri}"
    return None


@extend_schema(exclude=True)
class ClientRegistrationView(APIView):
    """Register a public client. Authorizing it still takes a signed-in user."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ClientRegistrationThrottle]

    def post(self, request):
        try:
            body = json.loads(request.body)
        except ValueError:
            return _metadata_error("Invalid JSON body")
        if not isinstance(body, dict):
            return _metadata_error("The body must be a JSON object")

        grant_types = body.get("grant_types", ["authorization_code"])
        redirect_uris = body.get("redirect_uris")
        client_name = body.get("client_name", "QJudge OAuth Client")

        if not isinstance(grant_types, list) or "authorization_code" not in grant_types:
            return _metadata_error("authorization_code grant type is required")
        if body.get("token_endpoint_auth_method", "none") != "none":
            return _metadata_error("Only public clients (token_endpoint_auth_method=none) are supported")
        if not isinstance(client_name, str) or not client_name.strip() or len(client_name) > 255:
            return _metadata_error("client_name must be 1 to 255 characters")
        if not isinstance(redirect_uris, list) or not 1 <= len(redirect_uris) <= 20:
            return _metadata_error("redirect_uris is required and must be a list of 1 to 20 URLs")
        for uri in redirect_uris:
            problem = _redirect_uri_problem(uri)
            if problem:
                return _metadata_error(problem)

        application = Application.objects.create(
            name=client_name,
            client_id=secrets.token_hex(16),
            client_secret="",
            client_type=Application.CLIENT_PUBLIC,
            authorization_grant_type=Application.GRANT_AUTHORIZATION_CODE,
            redirect_uris=" ".join(redirect_uris),
            skip_authorization=False,
        )
        return JsonResponse(
            {
                "client_id": application.client_id,
                "client_name": client_name,
                "grant_types": SUPPORTED_GRANT_TYPES,
                "token_endpoint_auth_method": "none",
                "redirect_uris": redirect_uris,
            },
            status=201,
        )
