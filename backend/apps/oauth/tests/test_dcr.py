import json
from unittest.mock import patch

from django.core.cache import cache
from django.test import TestCase

from apps.oauth.registration import ClientRegistrationThrottle


class DynamicClientRegistrationTest(TestCase):
    def _register(self, body):
        return self.client.post(
            "/o/register/",
            data=json.dumps(body),
            content_type="application/json",
        )

    def test_register_public_client(self):
        response = self._register(
            {
                "client_name": "Claude Code",
                "grant_types": ["authorization_code"],
                "token_endpoint_auth_method": "none",
                "redirect_uris": ["http://localhost:3000/callback"],
            }
        )
        self.assertEqual(response.status_code, 201)
        data = response.json()
        self.assertIn("client_id", data)
        self.assertEqual(data["client_name"], "Claude Code")
        self.assertEqual(data["grant_types"], ["authorization_code", "refresh_token"])
        self.assertEqual(data["token_endpoint_auth_method"], "none")
        self.assertNotIn("client_secret", data)

    def test_register_creates_oauth_application(self):
        from oauth2_provider.models import Application

        self._register(
            {
                "client_name": "Test Client",
                "grant_types": ["authorization_code"],
                "token_endpoint_auth_method": "none",
                "redirect_uris": ["http://localhost:9999/callback"],
            }
        )
        app = Application.objects.get(name="Test Client")
        self.assertEqual(app.client_type, Application.CLIENT_PUBLIC)
        self.assertEqual(
            app.authorization_grant_type,
            Application.GRANT_AUTHORIZATION_CODE,
        )
        self.assertIn("http://localhost:9999/callback", app.redirect_uris)

    def test_reject_confidential_client(self):
        response = self._register(
            {
                "client_name": "Bad Client",
                "grant_types": ["authorization_code"],
                "token_endpoint_auth_method": "client_secret_post",
                "redirect_uris": ["http://localhost:3000/callback"],
            }
        )
        self.assertEqual(response.status_code, 400)
        data = response.json()
        self.assertIn("error", data)

    def test_accept_authorization_code_with_refresh_token(self):
        response = self._register(
            {
                "client_name": "Claude Code",
                "grant_types": ["authorization_code", "refresh_token"],
                "token_endpoint_auth_method": "none",
                "redirect_uris": ["http://localhost:3000/callback"],
            }
        )
        self.assertEqual(response.status_code, 201)

    def test_reject_non_authorization_code_grant(self):
        response = self._register(
            {
                "client_name": "Bad Client",
                "grant_types": ["client_credentials"],
                "token_endpoint_auth_method": "none",
                "redirect_uris": ["http://localhost:3000/callback"],
            }
        )
        self.assertEqual(response.status_code, 400)

    def test_reject_missing_redirect_uris(self):
        response = self._register(
            {
                "client_name": "Bad Client",
                "grant_types": ["authorization_code"],
                "token_endpoint_auth_method": "none",
            }
        )
        self.assertEqual(response.status_code, 400)

    def test_reject_get_method(self):
        response = self.client.get("/o/register/")
        self.assertEqual(response.status_code, 405)

    def test_accept_https_non_loopback_redirect_uri(self):
        """Third-party apps (ChatGPT, Notion AI) use non-loopback HTTPS URIs."""
        response = self._register(
            {
                "client_name": "ChatGPT",
                "grant_types": ["authorization_code"],
                "token_endpoint_auth_method": "none",
                "redirect_uris": ["https://chatgpt.com/aip/g-abc123/oauth/callback"],
            }
        )
        self.assertEqual(response.status_code, 201)
        data = response.json()
        self.assertEqual(data["client_name"], "ChatGPT")

    def test_reject_http_non_loopback_redirect_uri(self):
        """HTTP non-loopback is still rejected for security."""
        response = self._register(
            {
                "client_name": "Bad Client",
                "grant_types": ["authorization_code"],
                "token_endpoint_auth_method": "none",
                "redirect_uris": ["http://evil.com/callback"],
            }
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("loopback", response.json()["error_description"])

    def test_accept_omitted_grant_types(self):
        """RFC 7591: grant_types defaults to authorization_code when omitted."""
        response = self._register(
            {
                "client_name": "Minimal Client",
                "token_endpoint_auth_method": "none",
                "redirect_uris": ["http://localhost:3000/callback"],
            }
        )
        self.assertEqual(response.status_code, 201)

    def test_reject_invalid_redirect_uri_scheme(self):
        response = self._register(
            {
                "client_name": "Bad Client",
                "grant_types": ["authorization_code"],
                "token_endpoint_auth_method": "none",
                "redirect_uris": ["javascript:alert(1)"],
            }
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("error", response.json())

    def _with_uris(self, *uris, **extra):
        return self._register({"redirect_uris": list(uris), **extra})

    def test_accept_ipv6_loopback(self):
        self.assertEqual(self._with_uris("http://[::1]:3000/callback").status_code, 201)

    def test_reject_malformed_metadata(self):
        ok = "https://client.test/callback"
        cases = [
            self._register([]),
            self._register({"redirect_uris": ok}),
            self._with_uris(5),
            self._with_uris(f"{ok} https://evil.test/"),
            self._with_uris("https:///callback"),
            self._with_uris("http://[bad/callback"),
            self._with_uris(f"{ok}#fragment"),
            self._with_uris("https://claude.ai@evil.test/callback"),
            self._with_uris(*[ok] * 21),
            self._with_uris(ok, client_name=5),
            self._with_uris(ok, client_name="x" * 256),
            self._with_uris(ok, grant_types=5),
        ]
        self.assertEqual([response.status_code for response in cases], [400] * len(cases))

    def test_registration_is_rate_limited(self):
        cache.delete("throttle_oauth_register_203.0.113.9")
        body = json.dumps({"redirect_uris": ["https://client.test/callback"]})
        with patch.object(ClientRegistrationThrottle, "rate", "2/hour", create=True):
            codes = [
                self.client.post(
                    "/o/register/", body, content_type="application/json", REMOTE_ADDR="203.0.113.9"
                ).status_code
                for _ in range(3)
            ]
        self.assertEqual(codes, [201, 201, 429])
