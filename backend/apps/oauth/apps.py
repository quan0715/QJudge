from django.apps import AppConfig


class OAuthConfig(AppConfig):
    name = "apps.oauth"

    def ready(self):
        from oauth2_provider.signals import app_authorized

        from .tasks import schedule_cleanup

        app_authorized.connect(schedule_cleanup, dispatch_uid="oauth-cleanup")
