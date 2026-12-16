from types import SimpleNamespace
from unittest.mock import Mock, patch

import json
import pytest
from fastapi import HTTPException

from application.question_translation import (
    TranslationFormatError, mask_literals, restore_literals, table_shape, translate_fields,
)


class FakeModel:
    """Stands in for a catalog chat model; ``answer`` maps the masked fields to the reply."""

    def __init__(self, answer):
        self.answer = answer
        self.calls = []

    def with_structured_output(self, schema, **kwargs):
        self.calls.append((schema, kwargs))
        model = self

        class Runnable:
            async def ainvoke(self, messages):
                model.messages = messages
                masked = json.loads(messages[-1].content)["fields"]
                return {
                    "parsed": model.answer(masked),
                    "raw": SimpleNamespace(usage_metadata={"input_tokens": 30, "output_tokens": 12}),
                }

        return Runnable()


TEXT = "請輸出 \x60Hello, \x60 與 $x^2$，最多 50 次。\n\n~~~cpp\nint answer = 2;\n~~~"


@pytest.mark.asyncio
async def test_round_trip_preserves_literals_and_reports_usage():
    model = FakeModel(lambda masked: masked)
    fields, usage = await translate_fields(model, "zh-TW", "en", {"prompt": TEXT}, {"hint": "提示"})
    assert fields == {"prompt": TEXT}
    assert usage == {"input_tokens": 30, "output_tokens": 12}
    sent = json.loads(model.messages[-1].content)
    assert "Hello" not in sent["fields"]["prompt"] and "int answer" not in sent["fields"]["prompt"]
    assert sent["context"] == {"hint": "提示"}
    schema, kwargs = model.calls[0]
    assert schema["required"] == ["prompt"] and kwargs["method"] == "function_calling"


@pytest.mark.asyncio
async def test_missing_literal_raises():
    model = FakeModel(lambda masked: {"prompt": masked["prompt"].split(" ", 1)[0]})
    with pytest.raises(TranslationFormatError):
        await translate_fields(model, "zh-TW", "en", {"prompt": TEXT}, {})


@pytest.mark.asyncio
async def test_missing_field_raises():
    model = FakeModel(lambda masked: {"prompt": masked["prompt"]})
    with pytest.raises(TranslationFormatError):
        await translate_fields(model, "zh-TW", "en", {"prompt": TEXT, "hint": "想一想"}, {})


def test_table_data_stays_literal_but_heading_can_be_translated():
    source = "| 字元 | 編碼 |\n| --- | --- |\n| A | 65 |\n| Z | 90 |"
    masked, literals = mask_literals(source, "test")
    assert "字元" in masked and "A" not in masked and "65" not in masked
    translated = restore_literals(masked.replace("字元", "Character"), "test", literals)
    assert "| A | 65 |" in translated and table_shape(translated) == table_shape(source)


def test_indented_code_block_stays_literal():
    for indent in ("    ", "\t"):
        source = f"請輸出：\n\n{indent}Hello World\n{indent}再見\n\n其餘說明"
        masked, literals = mask_literals(source, "test")
        assert "Hello World" not in masked and "再見" not in masked and "其餘說明" in masked
        translated = restore_literals(masked.replace("請輸出", "Print").replace("其餘說明", "Notes"), "test", literals)
        assert f"\n\n{indent}Hello World\n{indent}再見\n" in translated


def test_requires_dedicated_translate_scope():
    from api.routers.translations import translation_principal

    verifier = Mock()
    translation_principal("signed-token", verifier)
    verifier.verify.assert_called_once_with(
        "signed-token", audience="ai-service", required_scopes=frozenset({"ai:translate"})
    )


@pytest.mark.asyncio
async def test_no_configured_model_returns_503():
    from api.routers.translations import TranslationRequest, translate_question
    from domain.model_catalog import ModelConfigInvalid

    request = TranslationRequest(source_language="zh-TW", target_language="en", fields={"prompt": "題目"})
    with patch("api.routers.translations.ModelFactory.create_model", side_effect=ModelConfigInvalid(("none",))):
        with pytest.raises(HTTPException) as error:
            await translate_question(request)
    assert error.value.status_code == 503


@pytest.mark.asyncio
@pytest.mark.parametrize(("configured", "expected"), [(None, "gpt-6-luna"), ("local-model", "local-model")])
async def test_question_translation_model_is_independent_of_chat_default(monkeypatch, configured, expected):
    from api.routers.translations import TranslationRequest, translate_question

    request = TranslationRequest(source_language="zh-TW", target_language="en", fields={"prompt": "題目"})
    if configured is None:
        monkeypatch.delenv("QUESTION_TRANSLATION_MODEL", raising=False)
    else:
        monkeypatch.setenv("QUESTION_TRANSLATION_MODEL", configured)
    model = FakeModel(lambda _: {"prompt": "Question"})
    with patch("api.routers.translations.ModelFactory.create_model", return_value=model) as create:
        result = await translate_question(request)
    create.assert_called_once_with(expected)
    assert result["fields"] == {"prompt": "Question"}


@pytest.mark.asyncio
async def test_unavailable_luna_does_not_retry_with_chat_default(monkeypatch):
    from api.routers.translations import TranslationRequest, translate_question
    from domain.model_catalog import ModelNotAvailable

    request = TranslationRequest(source_language="zh-TW", target_language="ja", fields={"prompt": "題目"})
    monkeypatch.setenv("QUESTION_TRANSLATION_MODEL", " ")
    with patch(
        "api.routers.translations.ModelFactory.create_model",
        side_effect=ModelNotAvailable("gpt-6-luna"),
    ) as create:
        with pytest.raises(HTTPException) as error:
            await translate_question(request)
    create.assert_called_once_with("gpt-6-luna")
    assert error.value.status_code == 503
