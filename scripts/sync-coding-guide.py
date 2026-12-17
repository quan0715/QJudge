"""Bundle the UI's programming instructions for standalone backend PDF builds."""
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
locales = root / 'frontend/src/i18n/locales'
target = root / 'backend/apps/contests/exporters/locales/coding_guide.json'
guides = {
    lang: json.loads((locales / lang / 'contest.json').read_text(encoding='utf-8'))['codingGuide']
    for lang in ('zh-TW', 'en', 'ja', 'ko')
}
target.write_text(json.dumps(guides, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
