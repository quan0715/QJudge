"""Queries over the OAuth grants a user or an unattended client holds."""
from datetime import timedelta
from urllib.parse import urlparse

from django.db import transaction
from django.db.models import Exists, OuterRef, Q
from django.utils import timezone
from oauth2_provider.models import AccessToken, Application, Grant, RefreshToken

# Refresh tokens live 30 days, so by then a client without tokens has long
# stopped working and has to ask the user again anyway.
UNUSED_CLIENT_AGE = timedelta(days=90)


def redirect_host(uri: str) -> str:
    """Where an authorization result is sent: the host, or the scheme of a desktop app."""
    parsed = urlparse(uri)
    return parsed.hostname if parsed.scheme in {"http", "https"} else f"{parsed.scheme}://"


def connected_apps(user) -> list[dict]:
    """Applications that can currently act as *user*, most recently active first."""
    # Revoking a refresh token detaches it, so an attached one still works.
    usable = Q(expires__gt=timezone.now()) | Q(refresh_token__isnull=False)
    tokens = (
        AccessToken.objects.filter(usable, user=user, application__isnull=False)
        .select_related("application")
        .order_by("-created")
    )
    apps: dict = {}
    for token in tokens:
        application = token.application
        if application.pk not in apps:
            apps[application.pk] = {
                "id": application.pk,
                "name": application.name,
                "hosts": sorted({redirect_host(uri) for uri in application.redirect_uris.split()}),
                # Clients renew hourly while in use, so this is close to the last use.
                "last_active_at": token.created,
            }
    return list(apps.values())


@transaction.atomic
def disconnect_app(user, application_id: int) -> bool:
    """Delete every grant *application_id* holds for *user*. False when it held none."""
    deleted = 0
    for model in (RefreshToken, AccessToken, Grant):
        deleted += model.objects.filter(user=user, application_id=application_id).delete()[0]
    return deleted > 0


def delete_unused_clients() -> int:
    """Remove self-registered clients nobody has authorized for a long time."""
    held = [
        ~Exists(model.objects.filter(application=OuterRef("pk")))
        for model in (RefreshToken, AccessToken, Grant)
    ]
    return Application.objects.filter(
        *held,
        user__isnull=True,
        client_type=Application.CLIENT_PUBLIC,
        updated__lt=timezone.now() - UNUSED_CLIENT_AGE,
    ).delete()[0]
