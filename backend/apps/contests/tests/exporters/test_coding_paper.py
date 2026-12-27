"""Database-free checks using the same HTML and pagination engine as downloads."""
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import Mock, patch

import pytest
from weasyprint import HTML

from apps.contests.exporters.data_service import ContestDataService
from apps.contests.services.export_service import ExportValidationError
from apps.contests.services.question_translations import hashes

from apps.contests.exporters.dto import ContestDTO, ContestProblemDTO, ProblemDTO, SampleCaseDTO
from apps.contests.exporters.renderers.pdf import PDFRenderer


def paper(count=2, language='zh-TW', description='', course='Course', languages=(), problem=None, policy='normal', **options):
    renderer = PDFRenderer(SimpleNamespace(individual_duration_minutes=None), language)
    renderer._data_service = Mock()
    renderer.data_service.get_contest_dto.return_value = ContestDTO('id', 'Quiz & Test', **options)
    renderer.data_service.get_contest_problems.return_value = [
        ContestProblemDTO(str(i), str(i), i, label, problem or ProblemDTO(
            str(i), label, f'Sum {label}', time_limit=200, description=description,
            sample_cases=[SampleCaseDTO('1 2', '3')],
        ), max_score=10, score_policy=policy)
        for i in range(count) for label in [chr(65 + i)]
    ]
    with patch('apps.contests.services.participation.get_contest_classroom') as lookup, \
            patch('apps.contests.exporters.renderers.pdf.LanguageConfig.objects.filter') as configs:
        lookup.return_value = SimpleNamespace(name=course) if course else None
        configs.return_value.values_list.return_value = languages
        return renderer.render_html()


@pytest.mark.parametrize("policy", ["normal", "excluded", "full_marks"])
def test_printed_maximum_comes_from_the_binding_not_the_nested_problem(policy):
    problem = ProblemDTO("p", "A", "Sum", max_score=99)
    cover = paper(count=1, problem=problem, policy=policy).split("</main>")[0]
    assert "滿分 10 分" in cover


def test_dynamic_cover_and_limits():
    html = paper(languages=[('0', 'cpp'), ('1', 'cpp')],
                 start_time=datetime(2026, 12, 22, 5, 20, tzinfo=timezone.utc),
                 end_time=datetime(2026, 12, 22, 8, 20, tzinfo=timezone.utc))
    cover, body = html.split('</main>')
    assert 'Course' in cover and 'Quiz &amp; Test' in cover
    assert '13:20–16:20' in cover and '180 分鐘' in cover
    assert '共 2 題' in cover and '滿分 20 分' in cover and 'C++' in cover
    assert '頁次' not in cover and '時間限制' not in cover and '教師版' not in html
    assert body.count('時間限制 0.2 秒') == 2 and '記憶體限制 128 MB' in body
    assert 'href="#q1"' in cover and body.count('id="q1"') == 1


def test_optional_metadata_and_mixed_languages():
    cover, body = paper(course=None, languages=[('0', 'c'), ('1', 'python')]).split('</main>')
    assert 'class="course"' not in cover and 'class="schedule"' not in cover
    assert '1 question ' in paper(count=1, language='en').replace('　', ' ')
    assert '作答語言' not in cover and 'Python' in body and 'None' not in body


def test_printed_page_numbers_exclude_cover():
    pages = HTML(string=paper()).render().pages
    assert len(pages) == 4
    assert 'q1' in pages[2].anchors and 'q2' in pages[3].anchors
    for i, page in enumerate(pages):
        texts = [getattr(box, 'text', '') for box in page._page_box.descendants()]
        assert '試題卷' not in texts
        if i >= 2:
            assert f'{i - 1:02}' in texts and 'Course' not in texts
        else:
            assert '試題卷' not in texts and '00' not in texts


def test_continuation_does_not_repeat_question_heading():
    pages = HTML(string=paper(count=1, description='Long paragraph.\n\n' * 60)).render().pages
    assert len(pages) >= 3
    continuation = [getattr(box, 'text', '') for box in pages[3]._page_box.descendants()]
    assert 'A 題（續）' in continuation
    assert not any('Sum A' in text for text in continuation)


@pytest.mark.parametrize('language,limit,notice', [
    ('ja', '実行時間制限', '解答上の注意'),
    ('ko', '시간 제한', '답안 작성 안내'),
    ('en', 'Time Limit', 'Instructions'),
])
def test_paper_language(language, limit, notice):
    html = paper(language=language)
    assert limit in html and notice in html and '時間限制' not in html


def test_only_current_student_visible_fields_are_printable():
    source = {'title': '原題', 'description': '說明', 'hint': '提示'}
    binding = Mock(source_language='zh-TW')
    binding.coding_problem.question_asset.title = source['title']
    binding.coding_problem.question_asset.payload = source
    version = SimpleNamespace(
        language='en', fields={'title': 'Title', 'description': 'Text', 'hint': 'Hint'},
        source_hashes=hashes(source, 'zh-TW'), suggestions={}, status='idle',
        updated_at=datetime.now(timezone.utc),
    )
    binding.translations.all.return_value = [version]
    problem = ProblemDTO('id', 'A', '原題', sample_cases=[SampleCaseDTO('abc', 'xyz')])
    ContestDataService._translate_problem(binding, problem, 'en')
    assert (problem.title, problem.description, problem.hint) == ('Title', 'Text', 'Hint')
    assert problem.sample_cases == [SampleCaseDTO('abc', 'xyz')]
    source['description'] = '新說明'
    with pytest.raises(ExportValidationError):
        ContestDataService._translate_problem(binding, problem, 'en')
    with pytest.raises(ExportValidationError):
        ContestDataService._translate_problem(binding, problem, 'ko')


def test_legacy_paper_reads_one_statement_and_keeps_translations_in_sync():
    from apps.contests.services.question_translations import coding_fields

    asset = SimpleNamespace(title='Sum', payload={'translations': [
        {'language': 'en', 'description': 'Other text', 'hint': 'English only'},
        {'language': 'zh-TW', 'description': '求和', 'input_description': '兩數',
         'output_description': '總和', 'hint': None},
    ]})
    problem = Mock(question_asset=asset, question_asset_id=1, export_sample_cases=[])
    problem.tags.all.return_value = []
    dto = ContestDataService(None)._format_problem(problem, 'A')
    assert (dto.description, dto.input_description, dto.output_description, dto.hint) == (
        '求和', '兩數', '總和', '',
    )
    assert coding_fields(SimpleNamespace(coding_problem=problem)) == {
        'title': 'Sum', 'description': '求和', 'input_description': '兩數', 'output_description': '總和',
    }


def test_modern_statement_never_resurrects_deleted_legacy_fields():
    from apps.question_bank.question_assets import extract_content_from_payload

    payload = {'translations': [None, {'language': 'en', 'description': 'Legacy', 'hint': 'Old hint'}]}
    assert extract_content_from_payload(payload)['description'] == 'Legacy'
    payload['description'] = ''
    assert not any(extract_content_from_payload(payload).values())


@pytest.mark.parametrize('language', ['zh-TW', 'en'])
def test_print_math_in_source_and_translated_booklets(language):
    source = dict(title='階乘', description=r'計算 $n! = n \times (n-1)!$',
                  input_description=r'$0 \le n \le 12$')
    binding = Mock(source_language='zh-TW')
    binding.coding_problem.question_asset.title = source['title']
    binding.coding_problem.question_asset.payload = source
    binding.translations.all.return_value = [SimpleNamespace(
        language='en', fields=dict(title='Factorial', description=r'Compute $n! = n \times (n-1)!$',
                                   input_description=r'$0 \le n \le 12$'),
        source_hashes=hashes(source, 'zh-TW'), suggestions={}, status='idle',
        updated_at=datetime.now(timezone.utc),
    )]
    problem = ProblemDTO('id', 'A', **source, sample_cases=[SampleCaseDTO('$x$', '$42')])
    ContestDataService._translate_problem(binding, problem, language)
    html = paper(1, language=language, problem=problem)
    assert ('Compute' if language == 'en' else '計算') in html
    assert '<pre>$x$</pre>' in html and '<pre>$42</pre>' in html
    assert html.count('class="print-math"') == 2
    document = HTML(string=html).render()
    assert len(document.pages) == 3
    assert document.write_pdf().startswith(b'%PDF')


def test_display_math_fits_printable_area():
    expression = ' + '.join(f'x_{{{i}}}^2' for i in range(40))
    html = paper(1, description=r'$$\frac{a_1}{b^2}$$' + '\n\n$$' + expression + '$$')
    page = HTML(string=html).render().pages[2]
    images = [box for box in page._page_box.descendants()
              if box.element_tag == 'img' and box.element.get('class') == 'print-math']
    assert len(images) > 2
    assert len({round(image.position_y) for image in images[1:]}) > 1
    for image in images:
        assert 0 < image.width <= page._page_box.width + 0.01
        assert image.height > 0
        assert image.position_x + image.width <= page.width


def test_numbered_problems_follow_two_unnumbered_instruction_pages():
    html = paper(rules='### 入座\n\n學生證', cheat_detection_enabled=True)
    pages = HTML(string=html).render().pages
    assert len(pages) == 5
    text = [''.join(getattr(b, 'text', '') for b in p._page_box.descendants()) for p in pages]
    assert '學生證' not in text[0] and '防作弊' not in text[0]
    assert '學生證' in text[1] and '防作弊' in text[1]
    assert '部分給分' in text[2] and '防作弊' not in text[2]
    assert '提交與評分' in text[2] and '禁止攻擊系統' in text[2]
    assert '測試與提交' not in text[2]
    assert 'q1' in pages[3].anchors and text[3].endswith('01')
    assert 'q2' in pages[4].anchors and text[4].endswith('02')


@pytest.mark.parametrize('language', ['zh-TW', 'en', 'ja', 'ko'])
def test_automatic_guide_without_teacher_rules(language):
    html = paper(count=1, language=language, cheat_detection_enabled=True, languages=[('0', 'python')])
    assert 'Python' in html and 'C++' not in html and ' cin ' not in html and ' cout ' not in html
    assert html.count('class="guide"') == 1
    pages = HTML(string=html).render().pages
    assert len(pages) == 3
    assert 'q1' in pages[2].anchors
    text = [getattr(b, 'text', '') for b in pages[1]._page_box.descendants()]
    for code in ['AC', 'WA', 'TLE', 'MLE', 'RE', 'CE', 'KR', 'SE']:
        assert code in text


def test_instruction_translation_uses_original_on_source_change():
    from apps.contests.models import Contest
    from apps.contests.services.translation_jobs import current_source
    from apps.question_bank.models import ContestQuestionTranslation

    contest = Contest(name="Midterm", description="Hello", rules="No phones", source_language="en")
    row = ContestQuestionTranslation(contest=contest, language="zh-TW", updated_at=datetime.now(timezone.utc),
                                     fields={"description": "歡迎", "rules": "禁止手機"})
    fields, language, row.source_hashes = current_source(row)
    assert fields == {"description": "Hello", "rules": "No phones"} and language == "en"
    contest._prefetched_objects_cache = {"translations": [row]}
    service = ContestDataService(contest)
    dto = service.get_contest_dto(question_language="zh-TW")
    assert (dto.name, dto.description, dto.rules) == ("Midterm", "歡迎", "禁止手機")
    assert service.get_contest_dto().rules == "No phones"
    contest.rules = "Phones allowed"
    assert service.get_contest_dto(question_language="zh-TW").rules == "Phones allowed"
