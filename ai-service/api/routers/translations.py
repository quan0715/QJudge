"""Internal, scoped endpoint used by the contest translation worker."""
import logging
import os
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, StringConstraints, model_validator

from api.dependencies import current_bearer_token, get_verifier
from application.question_translation import translate_fields
from domain.model_catalog import ModelConfigInvalid, ModelNotAvailable
from infrastructure.agent.model_factory import ModelFactory
from infrastructure.oauth.jwt_verifier import JwtVerifier

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/v1", tags=["translations"])
Locale = Annotated[str, StringConstraints(pattern=r"^[a-z]{2,3}(?:-[a-zA-Z]{2,8}){0,2}$")]
FieldKey = Annotated[str, StringConstraints(min_length=1, max_length=100)]
FieldText = Annotated[str, StringConstraints(max_length=60000)]


class TranslationRequest(BaseModel):
    source_language: Locale
    target_language: Locale
    fields: dict[FieldKey, FieldText] = Field(min_length=1, max_length=100)
    context: dict[FieldKey, FieldText] = Field(default_factory=dict, max_length=100)

    @model_validator(mode="after")
    def check_size(self):
        if self.source_language == self.target_language:
            raise ValueError("Source and target must differ")
        if sum(map(len, self.fields.values())) + sum(map(len, self.context.values())) > 150000:
            raise ValueError("Question too long")
        return self


def translation_principal(
    token: str = Depends(current_bearer_token), verifier: JwtVerifier = Depends(get_verifier)
):
    return verifier.verify(token, audience="ai-service", required_scopes=frozenset({"ai:translate"}))


@router.post("/translations", dependencies=[Depends(translation_principal)])
async def translate_question(request: TranslationRequest):
    try:
        # Keep exam content on the designated provider even if the chat default changes.
        model_id = os.getenv("QUESTION_TRANSLATION_MODEL", "").strip() or "gpt-6-luna"
        model = ModelFactory.create_model(model_id)
    except (ModelConfigInvalid, ModelNotAvailable) as error:
        raise HTTPException(status_code=503, detail="Question translation model is unavailable") from error
    try:
        fields, usage = await translate_fields(
            model, request.source_language, request.target_language, request.fields, request.context
        )
    except Exception as error:  # Provider errors and invalid replies look the same to the worker.
        logger.warning("Question translation failed: %s", type(error).__name__)
        raise HTTPException(
            status_code=502, detail="Question translation failed validation or is unavailable"
        ) from error
    return {"fields": fields, "usage": usage}
