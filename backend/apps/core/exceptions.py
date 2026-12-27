"""Use the JSON contract of the action selected by DRF for errors and successes."""
from django.db import OperationalError
from django.http import Http404
from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from rest_framework.exceptions import NotFound, PermissionDenied
from django.utils import timezone
from rest_framework.views import exception_handler
from rest_framework.response import Response
from rest_framework import status

from apps.core.api.envelope import contract_validation_error_response, envelope_error


def _build_envelope_error_payload(exc, *, request_id, now):
    """Translate a DRF response payload into the envelope error shape."""
    code = getattr(exc, "default_code", "unknown_error")
    message = str(exc)
    detail = getattr(exc, "detail", None)

    errors = []
    if isinstance(detail, dict):
        for field, msgs in detail.items():
            msgs_list = msgs if isinstance(msgs, (list, tuple)) else [msgs]
            for m in msgs_list:
                errors.append({
                    "code": getattr(m, "code", None) or "validation_error",
                    "message": str(m),
                    "field": field,
                    "details": {},
                })
    elif isinstance(detail, (list, tuple)):
        for m in detail:
            errors.append({
                "code": getattr(m, "code", None) or code,
                "message": str(m),
                "field": None,
                "details": {},
            })

    if not errors:
        errors = [{
            "code": code,
            "message": message,
            "field": None,
            "details": {},
        }]

    return {
        "errors": errors,
        "meta": {
            "request_id": request_id,
            "timestamp": now,
        },
    }


def custom_exception_handler(exc, context):
    response = exception_handler(exc, context)
    request = context.get("request")
    request_id = getattr(request, "request_id", None)
    now = timezone.now().isoformat()
    envelope_mode = getattr(context.get("view"), "api_contract_enabled", False)

    if response is None:
        if not isinstance(exc, OperationalError) or "too many clients" not in str(exc).lower():
            return None
        message = "Database is temporarily overloaded. Please retry."
        meta = {"request_id": request_id, "timestamp": now}
        if envelope_mode:
            response = envelope_error("db_overloaded", message, status=status.HTTP_503_SERVICE_UNAVAILABLE, meta=meta)
        else:
            response = Response(
                {"success": False, "error": {"code": "DB_OVERLOADED", "message": message, **meta}},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        response["Retry-After"] = "2"
        response["X-QJudge-Retryable"] = "true"
        return response

    if envelope_mode:
        # DRF normalizes these in its handler, but does not replace our exc.
        if isinstance(exc, Http404):
            exc = NotFound()
        elif isinstance(exc, DjangoPermissionDenied):
            exc = PermissionDenied()
        if getattr(request, "api_contract_enabled", False) and isinstance(getattr(exc, "detail", None), dict):
            response.data = contract_validation_error_response(
                request, str(exc), exc.detail,
            ).data
            return response
        response.data = _build_envelope_error_payload(
            exc, request_id=request_id, now=now,
        )
        return response

    error_code = getattr(exc, 'default_code', 'UNKNOWN_ERROR').upper()

    custom_response_data = {
        'success': False,
        'error': {
            'code': error_code,
            'message': str(exc),
            'request_id': request_id,
            'timestamp': now,
        }
    }

    if hasattr(exc, 'detail'):
        if isinstance(exc.detail, dict):
            custom_response_data['error']['details'] = exc.detail
        elif isinstance(exc.detail, list):
            custom_response_data['error']['details'] = {'errors': exc.detail}

    response.data = custom_response_data

    return response
