"""Shared request parsing and existing HTTP error contracts for contest exports."""
import logging
from typing import Literal

from rest_framework.exceptions import APIException, ValidationError
from rest_framework.response import Response

from ..services.export_service import ExportValidationError, parse_scale

logger = logging.getLogger(__name__)


def export_options(params):
    return {
        "language": params.get("language", "zh-TW"),
        "scale": parse_scale(params.get("scale")),
    }


def export_failure(exc: Exception, artifact: Literal["file", "paper exam sheet", "report"]) -> Response:
    # Reports have no renderer validation contract. Their failures stay server errors.
    validation = artifact != "report" and isinstance(exc, ExportValidationError)
    if validation:
        logger.warning("Invalid %s export: %s", artifact, exc)
        message = "Export validation failed"
    else:
        logger.exception("Failed to generate %s", artifact)
        message = f"Failed to generate {artifact}"

    # The paper endpoint uses the DRF exception handler. Contest endpoints return
    # their original single error field, including for clients reading PDFs.
    if artifact == "paper exam sheet":
        if validation:
            raise ValidationError(message) from exc
        raise APIException(message) from exc
    return Response({"error": message}, status=400 if validation else 500)
