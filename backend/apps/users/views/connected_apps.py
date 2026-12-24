"""Applications the current user has authorized through OAuth."""

from rest_framework.exceptions import NotFound
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.oauth.grants import connected_apps, disconnect_app

from ..authentication import CookieJWTAuthentication
from ..serializers import ConnectedAppSerializer
from .common import SchemaAPIView


class ConnectedAppListView(SchemaAPIView):
    """GET /api/v1/users/me/connected-apps — applications that can act as the user."""

    # A connected application may not inspect or cut off the others.
    authentication_classes = [CookieJWTAuthentication]
    permission_classes = [IsAuthenticated]
    serializer_class = ConnectedAppSerializer

    def get(self, request):
        return Response(ConnectedAppSerializer(connected_apps(request.user), many=True).data)


class ConnectedAppDetailView(SchemaAPIView):
    """DELETE /api/v1/users/me/connected-apps/{id} — revoke its access at once."""

    authentication_classes = [CookieJWTAuthentication]
    permission_classes = [IsAuthenticated]

    def delete(self, request, pk):
        if not disconnect_app(request.user, pk):
            raise NotFound()
        return Response(None)


__all__ = ["ConnectedAppListView", "ConnectedAppDetailView"]
