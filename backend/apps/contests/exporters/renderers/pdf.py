"""Student booklet for coding contests."""
from base64 import b64encode
from collections import defaultdict
from io import BytesIO
from pathlib import Path

from django.contrib.staticfiles import finders
from django.template.loader import render_to_string
from django.utils import timezone

from apps.problems.models import LanguageConfig
from ..locales.coding_paper import paper_labels
from ..utils import read_export_css, render_markdown, render_pdf
from .base import BaseRenderer


class PDFRenderer(BaseRenderer):
    def __init__(self, contest, language='zh-TW', scale=1.0, layout='normal', *, question_language=None):
        super().__init__(contest, language)
        self.scale = max(0.5, min(2.0, scale))
        self.layout = layout
        self.question_language = question_language

    def export(self) -> BytesIO:
        return render_pdf(self.render_html())

    def _languages(self, problems):
        # A cover-wide language list is accurate only if all questions agree.
        enabled = defaultdict(set)
        for key, language in LanguageConfig.objects.filter(
            problem_id__in=[cp.problem_id for cp in problems], is_enabled=True,
        ).values_list('problem_id', 'language'):
            enabled[str(key)].add(language)
        return [
            ', '.join(name for code, name in LanguageConfig.LANGUAGE_CHOICES
                      if code in enabled[cp.problem_id])
            for cp in problems
        ]

    def _schedule(self, exam):
        start = timezone.localtime(exam.start_time) if exam.start_time else None
        end = timezone.localtime(exam.end_time) if exam.end_time else None
        minutes = getattr(self.contest, 'individual_duration_minutes', None)
        if not minutes and start and end:
            minutes = int((end - start).total_seconds() / 60)

        def display(value):
            if not value:
                return ''
            if self.is_chinese:
                day = '一二三四五六日'[value.weekday()]
                return f'{value.year} 年 {value.month} 月 {value.day} 日（{day}） {value:%H:%M}'
            return value.strftime('%Y-%m-%d %H:%M')

        return {
            'start': display(start),
            'end': end.strftime('%H:%M') if start and end and start.date() == end.date() else display(end),
            'minutes': minutes,
        }

    def render_html(self) -> str:
        # services.__init__ also exports the download service.
        from ...services.participation import get_contest_classroom

        exam = self.data_service.get_contest_dto(question_language=self.question_language)
        problems = self.data_service.get_contest_problems(question_language=self.question_language)
        labels = paper_labels(self.language)
        classroom = get_contest_classroom(self.contest)
        languages = self._languages(problems)
        common = languages[0] if len(set(languages)) == 1 else ''
        rows = []
        for cp, language in zip(problems, languages):
            problem = cp.problem
            rows.append({
                'problem': problem,
                'score': cp.max_score,
                'language': '' if common else language,
                'seconds': f'{problem.time_limit / 1000:g}',
                'description': render_markdown(problem.description),
                'input': render_markdown(problem.input_description),
                'output': render_markdown(problem.output_description),
                'hint': render_markdown(problem.hint),
            })

        return render_to_string('exports/contest_pdf.html', {
            'language': self.language,
            'labels': labels,
            'count_text': (labels.get('single', labels['count']) if len(rows) == 1 else labels['count']).format(n=len(rows)),
            'exam': exam,
            'course': classroom.name if classroom else '',
            'schedule': self._schedule(exam),
            'languages': common,
            'total_text': labels['total'].format(n=sum(cp.max_score for cp in problems)),
            'rows': rows,
            'instructions': render_markdown(exam.description),
            'rules': render_markdown(exam.rules),
            'logo': b64encode(Path(finders.find('exports/qjudge-edu-logo-light.svg')).read_bytes()).decode(),
            'base_css': self.get_css_styles(),
        })

    def get_css_styles(self) -> str:
        css = read_export_css('exports/coding-paper.css', self.scale)
        if self.layout == 'compact':
            css += '\n@page { margin: 16mm; } article { line-height: 1.45; }'
        return css
