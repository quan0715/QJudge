import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from django.test import override_settings
from rest_framework.test import APIClient

from apps.oauth.resource_tokens import decode_resource_token, issue_resource_token
from apps.users.models import User

pytestmark = pytest.mark.django_db


@pytest.fixture
def api_client():
    return APIClient()


@pytest.fixture
def signing_key_file(tmp_path):
    private_key = Ed25519PrivateKey.generate()
    path = tmp_path / "ai-oauth-private.pem"
    path.write_bytes(
        private_key.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.PKCS8,
            encryption_algorithm=serialization.NoEncryption(),
        )
    )
    with override_settings(
        OAUTH_ISSUER_URL="https://issuer.test",
        AI_OAUTH_SIGNING_PRIVATE_KEY_FILE=path,
    ):
        yield private_key


@pytest.fixture
def teacher():
    return User.objects.create_user(
        username="oauth-teacher",
        email="oauth-teacher@example.com",
        password="test-password",
        role="teacher",
    )


def _decode(token: str, private_key: Ed25519PrivateKey, audience: str) -> dict:
    return jwt.decode(
        token,
        private_key.public_key(),
        algorithms=["EdDSA"],
        audience=audience,
        issuer="https://issuer.test",
    )


def test_ai_token_claims_and_lifetime(teacher, signing_key_file):
    token = issue_resource_token(teacher, "ai-service", frozenset({"ai:chat"}))

    claims = _decode(token, signing_key_file, "ai-service")
    assert claims["aud"] == "ai-service"
    assert claims["scope"] == "ai:chat"
    assert claims["sub"] == str(teacher.pk)
    assert set(claims) == {"iss", "sub", "aud", "scope", "iat", "nbf", "exp", "jti"}
    assert claims["exp"] - claims["iat"] == 300


def test_ai_token_exchanges_to_distinct_mcp_audience(
    api_client, teacher, signing_key_file
):
    ai_token = issue_resource_token(
        teacher, "ai-service", frozenset({"ai:chat"})
    )

    response = api_client.post(
        "/api/oauth/token-exchange/",
        {"audience": "qjudge-mcp", "scope": "mcp"},
        format="json",
        HTTP_AUTHORIZATION=f"Bearer {ai_token}",
    )

    assert response.status_code == 200
    claims = _decode(response.data["access_token"], signing_key_file, "qjudge-mcp")
    assert claims["aud"] == "qjudge-mcp"
    assert claims["scope"] == "mcp"
    assert claims["iss"] == "https://issuer.test"
    assert claims["sub"] == str(teacher.pk)


def test_mcp_token_lives_eight_hours(api_client, teacher, signing_key_file):
    ai_token = issue_resource_token(teacher, "ai-service", frozenset({"ai:chat"}))

    response = api_client.post(
        "/api/oauth/token-exchange/",
        {"audience": "qjudge-mcp", "scope": "mcp"},
        format="json",
        HTTP_AUTHORIZATION=f"Bearer {ai_token}",
    )

    assert response.status_code == 200
    assert response.data["expires_in"] == 28800
    claims = _decode(response.data["access_token"], signing_key_file, "qjudge-mcp")
    assert claims["exp"] - claims["iat"] == 28800


def test_token_exchange_response_disables_caching(
    api_client, teacher, signing_key_file
):
    ai_token = issue_resource_token(
        teacher, "ai-service", frozenset({"ai:chat"})
    )

    response = api_client.post(
        "/api/oauth/token-exchange/",
        {"audience": "qjudge-mcp", "scope": "mcp"},
        format="json",
        HTTP_AUTHORIZATION=f"Bearer {ai_token}",
    )

    assert response.status_code == 200
    assert response["Cache-Control"] == "no-store"
    assert response["Pragma"] == "no-cache"


@override_settings(OAUTH_ISSUER_URL="https://issuer.test/")
def test_trailing_slash_issuer_is_canonical_in_metadata_and_token(
    api_client, teacher, signing_key_file
):
    token = issue_resource_token(teacher, "ai-service", frozenset({"ai:chat"}))
    metadata_response = api_client.get(
        "/.well-known/oauth-authorization-server"
    )

    claims = _decode(token, signing_key_file, "ai-service")
    assert claims["iss"] == "https://issuer.test"
    assert metadata_response.json()["issuer"] == "https://issuer.test"
    assert metadata_response.json()["token_endpoint"] == (
        "https://issuer.test/o/token/"
    )


def test_token_exchange_rejects_non_ai_resource_token(
    api_client, teacher, signing_key_file
):
    mcp_token = issue_resource_token(teacher, "qjudge-mcp", frozenset({"mcp"}))

    response = api_client.post(
        "/api/oauth/token-exchange/",
        {"audience": "qjudge-mcp", "scope": "mcp"},
        format="json",
        HTTP_AUTHORIZATION=f"Bearer {mcp_token}",
    )

    assert response.status_code == 401


def test_jwks_exposes_public_ed25519_key(signing_key_file, client):
    response = client.get("/.well-known/jwks.json")

    assert response.status_code == 200
    keys = response.json()["keys"]
    assert len(keys) == 1
    assert keys[0]["kty"] == "OKP"
    assert keys[0]["crv"] == "Ed25519"
    assert keys[0]["alg"] == "EdDSA"
    assert keys[0]["use"] == "sig"
    assert keys[0]["kid"] == "qjudge-ai-ed25519-v1"


def test_edu_receives_pre_cutover_tokens_only_on_managed_site(signing_key_file, teacher):
    scope = frozenset({"mcp"})
    with override_settings(OAUTH_ISSUER_URL="https://q-judge.com"):
        token = issue_resource_token(teacher, "qjudge-mcp", scope)
    with override_settings(OAUTH_ISSUER_URL="https://edu.q-judge.com"):
        new = issue_resource_token(teacher, "qjudge-mcp", scope)
        for value, host in [(token, "q-judge.com"), (new, "edu.q-judge.com")]:
            claims = decode_resource_token(value, audience="qjudge-mcp", required_scopes=scope)
            assert claims["iss"] == "https://" + host
    with pytest.raises(jwt.InvalidTokenError):
        decode_resource_token(token, audience="qjudge-mcp", required_scopes=scope)
