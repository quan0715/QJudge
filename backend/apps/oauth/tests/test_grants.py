"""Who holds access through OAuth, how it is revoked, and how it is cleaned up."""
from datetime import timedelta
from unittest.mock import patch

import pytest
from django.core.cache import cache
from django.utils import timezone
from oauth2_provider.models import AccessToken, Application, Grant, RefreshToken
from rest_framework.test import APIClient

from apps.oauth.tasks import clean_up_oauth, schedule_cleanup
from apps.users.models import User

pytestmark = pytest.mark.django_db

URL = "/api/v1/users/me/connected-apps"


def make_user(name):
    return User.objects.create_user(username=name, email=f"{name}@example.com", password="x")


def make_app(name="Claude", uris="https://claude.ai/callback cursor://anysphere/callback"):
    return Application.objects.create(
        name=name,
        client_secret="",
        client_type=Application.CLIENT_PUBLIC,
        authorization_grant_type=Application.GRANT_AUTHORIZATION_CODE,
        redirect_uris=uris,
    )


def connect(user, app, expires_in=timedelta(hours=1), refresh=True):
    value = f"{app.pk}-{user.pk}-{AccessToken.objects.count()}"
    access = AccessToken.objects.create(
        user=user, application=app, token=value, scope="mcp", expires=timezone.now() + expires_in
    )
    if refresh:
        RefreshToken.objects.create(user=user, application=app, token=value, access_token=access)
    return access


@pytest.fixture
def teacher():
    return make_user("grants-teacher")


@pytest.fixture
def client(teacher):
    api = APIClient()
    api.force_authenticate(teacher)
    return api


def test_lists_only_own_usable_apps(client, teacher):
    idle, gone = make_app("Idle"), make_app("Gone")
    connect(teacher, idle, expires_in=-timedelta(days=2))
    connect(teacher, gone, expires_in=-timedelta(days=2), refresh=False)
    connect(make_user("someone-else"), make_app("Not mine"))

    data = client.get(URL).json()["data"]

    assert [app["name"] for app in data] == ["Idle"]
    assert data[0]["hosts"] == ["claude.ai", "cursor://"]


def test_disconnect_removes_every_grant_of_that_app_only(client, teacher):
    app, other = make_app(), make_app("Other")
    colleague = make_user("colleague")
    connect(teacher, app)
    connect(teacher, app)
    connect(teacher, other)
    connect(colleague, app)
    Grant.objects.create(
        user=teacher, application=app, code="c", expires=timezone.now(), redirect_uri="x", scope="mcp"
    )

    assert client.delete(f"{URL}/{app.pk}").status_code == 200

    for model in (AccessToken, RefreshToken, Grant):
        assert not model.objects.filter(user=teacher, application=app).exists()
    assert AccessToken.objects.filter(user=teacher, application=other).exists()
    assert AccessToken.objects.filter(user=colleague, application=app).exists()
    assert client.delete(f"{URL}/{app.pk}").status_code == 404


def test_connected_app_cannot_manage_connections(teacher):
    app = make_app()
    token = connect(teacher, app)
    api = APIClient()
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {token.token}")

    assert api.get(URL).status_code in (401, 403)
    assert api.delete(f"{URL}/{app.pk}").status_code in (401, 403)
    assert AccessToken.objects.filter(pk=token.pk).exists()


def test_cleanup_ends_refresh_tokens_and_drops_unused_clients(teacher):
    stale, active, recent = make_app("Stale"), make_app("Active"), make_app("Recent")
    connect(teacher, stale, expires_in=-timedelta(days=31))
    connect(teacher, active)
    Application.objects.exclude(pk=recent.pk).update(updated=timezone.now() - timedelta(days=91))

    clean_up_oauth()

    assert set(Application.objects.values_list("name", flat=True)) == {"Active", "Recent"}
    assert RefreshToken.objects.get().application == active


def test_cleanup_is_queued_once_a_day_and_never_blocks_a_token():
    cache.delete("oauth:cleanup-scheduled")
    with patch("apps.oauth.tasks.clean_up_oauth.delay") as delay:
        schedule_cleanup()
        schedule_cleanup()
    assert delay.call_count == 1

    cache.delete("oauth:cleanup-scheduled")
    with patch("apps.oauth.tasks.clean_up_oauth.delay", side_effect=ConnectionError):
        schedule_cleanup()
