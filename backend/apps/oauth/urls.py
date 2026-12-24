from django.urls import path
from oauth2_provider.views import RevokeTokenView, TokenView

from . import views
from .registration import ClientRegistrationView

urlpatterns = [
    path(
        ".well-known/oauth-authorization-server",
        views.oauth_authorization_server_metadata,
        name="oauth-as-metadata",
    ),
    path(
        ".well-known/jwks.json",
        views.oauth_jwks,
        name="oauth-jwks",
    ),
    path(
        ".well-known/mcp/server-card.json",
        views.mcp_server_card,
        name="mcp-server-card",
    ),
    path(
        "o/register/",
        ClientRegistrationView.as_view(),
        name="oauth-dcr",
    ),
    # Only the two library endpoints MCP clients need. The rest of
    # oauth2_provider.urls (client management pages, OIDC) stays unrouted.
    path("o/token/", TokenView.as_view(), name="oauth-token"),
    path("o/revoke/", RevokeTokenView.as_view(), name="oauth-revoke"),
    path(
        "o/authorize/",
        views.authorize_redirect,
        name="oauth-authorize-redirect",
    ),
    path(
        "api/oauth/approve/",
        views.ApproveAuthorizationView.as_view(),
        name="oauth-approve",
    ),
    path(
        "api/oauth/token-exchange/",
        views.TokenExchangeView.as_view(),
        name="oauth-token-exchange",
    ),
]
