import json
import hashlib
import base64
import secrets
from datetime import timedelta
from urllib.parse import parse_qs, urlparse
from unittest.mock import patch

from django.core.exceptions import ImproperlyConfigured
from django.test import TestCase, override_settings
from django.contrib.auth import get_user_model
from django.utils import timezone
from oauth2_provider.models import AccessToken, Application, Grant
from rest_framework.test import APIClient

User = get_user_model()


def _pkce_pair():
    """Generate a PKCE code_verifier + code_challenge."""
    verifier = secrets.token_urlsafe(64)
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    return verifier, challenge


@override_settings(
    OAUTH_ISSUER_URL="https://qjudge.com",
    FRONTEND_URL="https://qjudge.com",
)
class AuthorizeRedirectTest(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="teacher1",
            password="testpass123",
            email="teacher1@test.com",
        )
        self.app = Application.objects.create(
            name="Test MCP Client",
            client_id="test-client-id",
            client_secret="",
            client_type=Application.CLIENT_PUBLIC,
            authorization_grant_type=Application.GRANT_AUTHORIZATION_CODE,
            redirect_uris="http://localhost:3000/callback",
        )

    @patch("apps.oauth.views._get_user_from_jwt_cookie")
    def test_redirects_to_frontend_when_authenticated(self, mock_get_user):
        mock_get_user.return_value = self.user
        _, challenge = _pkce_pair()
        response = self.client.get(
            "/o/authorize/",
            {
                "response_type": "code",
                "client_id": "test-client-id",
                "redirect_uri": "http://localhost:3000/callback",
                "code_challenge": challenge,
                "code_challenge_method": "S256",
            },
        )
        self.assertEqual(response.status_code, 302)
        location = response["Location"]
        self.assertIn("/oauth/authorize", location)
        self.assertIn("client_id=test-client-id", location)
        self.assertIn("client_name=Test", location)

    @patch("apps.oauth.views._get_user_from_jwt_cookie")
    def test_redirect_drops_unrecognized_query_fields(self, mock_get_user):
        mock_get_user.return_value = self.user
        _, challenge = _pkce_pair()

        response = self.client.get(
            "/o/authorize/",
            {
                "response_type": "code",
                "client_id": "test-client-id",
                "redirect_uri": "http://localhost:3000/callback",
                "code_challenge": challenge,
                "code_challenge_method": "S256",
                "next": "https://evil.example/steal",
            },
        )

        location = urlparse(response["Location"])
        self.assertEqual(location.scheme, "https")
        self.assertEqual(location.netloc, "qjudge.com")
        self.assertNotIn("next", parse_qs(location.query))

    def test_redirects_to_login_when_not_authenticated(self):
        _, challenge = _pkce_pair()
        response = self.client.get(
            "/o/authorize/",
            {
                "response_type": "code",
                "client_id": "test-client-id",
                "redirect_uri": "http://localhost:3000/callback",
                "code_challenge": challenge,
                "code_challenge_method": "S256",
            },
        )
        self.assertEqual(response.status_code, 302)
        location = response["Location"]
        self.assertIn("https://qjudge.com/login", location)
        self.assertIn("next=", location)
        # next must be a relative path (not absolute) so the frontend accepts it
        self.assertNotIn("next=http", location)

    @override_settings(FRONTEND_URL="javascript:alert(1)")
    def test_rejects_unsafe_frontend_url_configuration(self):
        with self.assertRaises(ImproperlyConfigured):
            self.client.get("/o/authorize/")


@override_settings(
    OAUTH_ISSUER_URL="https://qjudge.com",
    FRONTEND_URL="https://qjudge.com",
)
class ApproveAuthorizationTest(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="teacher2",
            password="testpass123",
            email="teacher2@test.com",
            role="teacher",
        )
        self.app = Application.objects.create(
            name="Test MCP Client",
            client_id="test-client-id-2",
            client_secret="",
            client_type=Application.CLIENT_PUBLIC,
            authorization_grant_type=Application.GRANT_AUTHORIZATION_CODE,
            redirect_uris="http://localhost:3000/callback",
        )
        self.verifier, self.challenge = _pkce_pair()
        # Use DRF APIClient for authenticated requests
        self.api_client = APIClient()
        self.api_client.force_authenticate(user=self.user)

    def test_approve_returns_redirect_url_with_code(self):
        response = self.api_client.post(
            "/api/oauth/approve/",
            data={
                "client_id": "test-client-id-2",
                "redirect_uri": "http://localhost:3000/callback",
                "response_type": "code",
                "code_challenge": self.challenge,
                "code_challenge_method": "S256",
                "scope": "mcp",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("redirect_uri", data)
        self.assertIn("code=", data["redirect_uri"])

    def _approve_with_scope(self, scope):
        return self.api_client.post(
            "/api/oauth/approve/",
            data={
                "client_id": "test-client-id-2",
                "redirect_uri": "http://localhost:3000/callback",
                "response_type": "code",
                "code_challenge": self.challenge,
                "code_challenge_method": "S256",
                "scope": scope,
            },
            format="json",
        )

    def test_approve_normalizes_scope_whitespace(self):
        response = self._approve_with_scope(" mcp ")
        self.assertEqual(response.status_code, 200)
        grant = Grant.objects.get(application=self.app, user=self.user)
        self.assertEqual(grant.scope, "mcp")

    def test_approve_rejects_any_scope_besides_mcp(self):
        response = self._approve_with_scope("mcp qjudge.paper")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["error"], "invalid_scope")

    def test_student_cannot_approve_but_can_still_deny(self):
        self.user.role = "student"
        self.user.save()

        response = self._approve_with_scope("mcp")

        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["error"], "mcp_teaching_staff_only")
        self.assertFalse(Grant.objects.filter(user=self.user).exists())
        self.test_deny_returns_error_redirect()

    def test_approve_requires_authentication(self):
        # Use default client (not authenticated)
        response = self.client.post(
            "/api/oauth/approve/",
            data=json.dumps(
                {
                    "client_id": "test-client-id-2",
                    "redirect_uri": "http://localhost:3000/callback",
                    "response_type": "code",
                    "code_challenge": self.challenge,
                    "code_challenge_method": "S256",
                }
            ),
            content_type="application/json",
        )
        self.assertIn(response.status_code, [401, 403])

    def test_deny_returns_error_redirect(self):
        response = self.api_client.post(
            "/api/oauth/approve/",
            data={
                "client_id": "test-client-id-2",
                "redirect_uri": "http://localhost:3000/callback",
                "response_type": "code",
                "code_challenge": self.challenge,
                "code_challenge_method": "S256",
                "deny": True,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("redirect_uri", data)
        self.assertIn("error=access_denied", data["redirect_uri"])

    def test_redirect_uri_with_query_keeps_its_parameters(self):
        self.app.redirect_uris = "https://client.test/callback?tenant=1"
        self.app.save()
        for deny, field in [(True, "error"), (False, "code")]:
            response = self.api_client.post(
                "/api/oauth/approve/",
                data={
                    "client_id": "test-client-id-2",
                    "redirect_uri": "https://client.test/callback?tenant=1",
                    "response_type": "code",
                    "code_challenge": self.challenge,
                    "code_challenge_method": "S256",
                    "deny": deny,
                },
                format="json",
            )
            query = parse_qs(urlparse(response.json()["redirect_uri"]).query)
            self.assertEqual(query["tenant"], ["1"])
            self.assertIn(field, query)

    def test_connected_app_cannot_approve_another_app(self):
        AccessToken.objects.create(
            user=self.user,
            application=self.app,
            token="opaque-token",
            scope="mcp",
            expires=timezone.now() + timedelta(hours=1),
        )
        self.api_client.force_authenticate(user=None)
        self.api_client.credentials(HTTP_AUTHORIZATION="Bearer opaque-token")
        self.assertIn(self._approve_with_scope("mcp").status_code, [401, 403])
        self.assertFalse(Grant.objects.exists())

    def _token(self, **data):
        return self.client.post("/o/token/", {"client_id": "test-client-id-2", **data})

    def test_approved_client_gets_renews_and_revokes_its_token(self):
        redirect = self._approve_with_scope("mcp").json()["redirect_uri"]
        code = parse_qs(urlparse(redirect).query)["code"][0]
        issued = self._token(
            grant_type="authorization_code",
            code=code,
            code_verifier=self.verifier,
            redirect_uri="http://localhost:3000/callback",
        )
        self.assertEqual(issued.status_code, 200)

        renewed = self._token(
            grant_type="refresh_token", refresh_token=issued.json()["refresh_token"]
        )
        self.assertEqual(renewed.status_code, 200)

        refresh_token = renewed.json()["refresh_token"]
        revoked = self.client.post(
            "/o/revoke/", {"client_id": "test-client-id-2", "token": refresh_token}
        )
        self.assertEqual(revoked.status_code, 200)
        rejected = self._token(grant_type="refresh_token", refresh_token=refresh_token)
        self.assertEqual(rejected.status_code, 400)
