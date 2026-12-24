"""Housekeeping for OAuth tokens and self-registered clients."""
import logging

from celery import shared_task
from django.core.cache import cache
from oauth2_provider.models import clear_expired

from .grants import delete_unused_clients

logger = logging.getLogger(__name__)

_CLEANUP_INTERVAL = 24 * 60 * 60


@shared_task(ignore_result=True)
def clean_up_oauth():
    clear_expired()
    delete_unused_clients()


def schedule_cleanup(**_signal):
    """Queue the cleanup at most once a day, when a token is issued.

    Rows only pile up while tokens are being issued, and the backend has no
    periodic scheduler. Cleanup must never get in the way of issuing a token.
    """
    try:
        if cache.add("oauth:cleanup-scheduled", 1, timeout=_CLEANUP_INTERVAL):
            clean_up_oauth.delay()
    except Exception:
        logger.warning("oauth_cleanup_not_scheduled", exc_info=True)
