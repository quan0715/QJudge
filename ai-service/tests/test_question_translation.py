import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from application.question_translation import TranslationFormatError, translate_fields


@pytest.mark.asyncio
async def test_translation_round_trip_and_missing_literal():
    text = "請輸出 \x60Hello, \x60 與 $x^2$，最多 50 次。\n\n~~~cpp\nint answer = 2;\n~~~"
    client = SimpleNamespace(responses=SimpleNamespace(create=AsyncMock()))
    lose_literal = False

    async def complete(**request):
        assert request["model"] == "gpt-6-luna"
        assert request["store"] is False
        data = json.loads(request["input"])
        masked = data["fields"]["prompt"]
        assert "Hello" not in masked and "int answer" not in masked
        translated = masked if not lose_literal else masked.split(" ", 1)[0]
        return SimpleNamespace(
            status="completed",
            output_text=json.dumps({"prompt": translated}),
            usage=SimpleNamespace(input_tokens=30, output_tokens=12),
        )

    client.responses.create.side_effect = complete
    fields, usage = await translate_fields(client, "zh-TW", "en", {"prompt": text}, {})
    assert fields == {"prompt": text}
    assert usage == {"input_tokens": 30, "output_tokens": 12}
    lose_literal = True
    with pytest.raises(TranslationFormatError):
        await translate_fields(client, "zh-TW", "en", {"prompt": text}, {})


def test_translation_requires_dedicated_worker_scope():
    from api.routers.translations import translation_principal
    from unittest.mock import Mock

    verifier = Mock()
    translation_principal("signed-token", verifier)
    verifier.verify.assert_called_once_with(
        "signed-token", audience="ai-service", required_scopes=frozenset({"ai:translate"})
    )



def test_ascii_table_data_remains_literal_but_heading_can_be_translated():
    from application.question_translation import mask_literals, restore_literals, table_shape

    source = "| 字元 | 編碼 |\n| --- | --- |\n| A | 65 |\n| Z | 90 |"
    masked, literals = mask_literals(source, "test")
    assert "字元" in masked and "A" not in masked and "65" not in masked
    translated = restore_literals(masked.replace("字元", "Character"), "test", literals)
    assert "| A | 65 |" in translated and table_shape(translated) == table_shape(source)
