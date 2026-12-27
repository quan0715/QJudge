"""Paper exam report renderer for individual student reports.
Generates PDF reports with scores, question details, and TA feedback."""
from functools import cached_property

from django.template.loader import render_to_string

from .base import BaseReportRenderer
from ..utils import render_markdown
from .paper_exam_answers import PaperAnswerMixin


class PaperExamReportRenderer(
    PaperAnswerMixin,
    BaseReportRenderer,
):
    """
    Export individual student paper exam report to PDF.
    Includes score summary, per-question details with status indicators,
    answer comparisons, correct answers, and TA feedback.
    """

    report_css = 'exports/paper-exam-report.css'
    OPTION_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

    def __init__(
        self, contest, user, language='zh-TW', scale=1.0, include_grading=True,
        include_answer_key=True, *, staff_copy=False,
    ):
        super().__init__(contest, user, language, scale, include_grading, staff_copy=staff_copy)
        # Correct options, reference answers and explanations; staff copies only.
        self.include_answer_key = include_grading and include_answer_key
        self._questions_cache = None
        self._answers_cache = None
        self._scoring_context_cache = None

    def render_html(self) -> str:
        """Render the full HTML document for PDF conversion."""
        questions = self._get_questions()
        answers_map = self._get_answers_map()
        scoring_ctx = self._get_scoring_context(answers_map)

        context = {
            **self._report_context(),
            'score_line': self._render_score_line(scoring_ctx) if self.include_grading else '',
            'overview_table': self._render_overview_table(questions, answers_map, scoring_ctx),
            'question_details': self._render_questions(questions, answers_map, scoring_ctx),
        }
        return render_to_string('exports/paper_exam_report.html', context)

    @cached_property
    def _participant(self):
        from apps.contests.models import ContestParticipant
        return ContestParticipant.objects.get(contest=self.contest, user=self.user)

    def _get_scoring_context(self, answers_map):
        """Compute and cache scoring context: breakdown, effective_max, has_redistribute, items_by_qid."""
        if self._scoring_context_cache is not None:
            return self._scoring_context_cache
        from apps.contests.services.exam_scoring import ExamScoringService
        scoring = ExamScoringService(self.contest, questions=self._get_questions())
        participant = self._participant
        breakdown = scoring.get_participant_breakdown(participant, answers_map)
        effective_max = scoring.get_effective_max_scores()
        has_redistribute = any(q.is_redistribute for q in scoring.get_questions())
        items_by_qid = {item['question_id']: item for item in breakdown.items}
        self._scoring_context_cache = {
            'breakdown': breakdown,
            'effective_max': effective_max,
            'has_redistribute': has_redistribute,
            'items_by_qid': items_by_qid,
        }
        return self._scoring_context_cache

    def _get_questions(self):
        if self._questions_cache is None:
            from apps.contests.models import ExamQuestion
            self._questions_cache = list(
                ExamQuestion.objects.filter(contest=self.contest).select_related("group").order_by('order', 'id')
            )
        return self._questions_cache

    def _get_answers_map(self):
        """Return dict mapping question_id -> ExamAnswer."""
        if self._answers_cache is None:
            from apps.contests.models import ExamAnswer
            participant = self._participant
            answers = ExamAnswer.objects.filter(participant=participant).only(
                'question_id', 'answer', 'score', 'is_correct', 'feedback',
            )
            self._answers_cache = {a.question_id: a for a in answers}
        return self._answers_cache

    def _render_score_line(self, scoring_ctx) -> str:
        """Render score as a single line inside the report header."""
        breakdown = scoring_ctx['breakdown']

        correct_rate = (breakdown.correct_count / breakdown.graded_count * 100) if breakdown.graded_count > 0 else 0
        score_display = self._fmt_score(breakdown.total_score)
        max_score = self._fmt_score(breakdown.max_total_score)

        score_label = '得分' if self.is_chinese else 'Score'
        rate_label = self.get_label('correct_rate')

        return (
            f'<div class="score-line">'
            f'{score_label}: <span class="score-value">{score_display} / {max_score}</span>'
            f' &nbsp;&middot;&nbsp; '
            f'{rate_label}: <span class="score-rate">{correct_rate:.0f}%</span>'
            f'</div>'
        )

    def _normal_score_display(self, question, answer, effective_max, scoring_ctx):
        maximum = self._fmt_score(effective_max)
        item = scoring_ctx.get('items_by_qid', {}).get(question.id)
        if not item or item['score'] is None:
            return f'- / {maximum}'
        scaled = self._fmt_score(item['score'])
        if scoring_ctx.get('has_redistribute') and effective_max != question.score and answer and answer.score is not None:
            return f'{self._fmt_score(float(answer.score))}→{scaled} / {maximum}'
        return f'{scaled} / {maximum}'

    def _render_overview_table(self, questions, answers_map, scoring_ctx) -> str:
        """Render a compact per-question overview table."""
        from apps.contests.models import ExamQuestionScorePolicy
        col_q = self.get_label('question_no')
        col_type = self.get_label('type_label', 'Type') # Fallback if missing
        if col_type == 'Type': col_type = '題型' if self.is_chinese else 'Type'
        col_status = self.get_label('status_label')
        col_score = self.get_label('score')
        table_title = self.get_label('question_overview')

        excluded_label = '不計分' if self.is_chinese else 'Excluded'
        full_marks_label = '送分' if self.is_chinese else 'Full Marks'
        redistribute_label = '重配分' if self.is_chinese else 'Redistributed'

        effective_max = scoring_ctx.get('effective_max', {})

        rows = []
        from apps.contests.services.paper_question_labels import build_paper_question_labels

        labels = build_paper_question_labels(questions, expand_question_numbers=self.contest.expand_question_numbers)
        for q in questions:
            idx = labels[q.id]
            ans = answers_map.get(q.id)
            has_answer = ans and self._has_answer(ans)
            is_graded = ans and ans.score is not None

            type_label = self.get_label(q.question_type, q.question_type)
            eff_max = effective_max.get(q.id, q.score)

            # Score policy badge
            policy_badge = ''
            if q.score_policy == ExamQuestionScorePolicy.EXCLUDED:
                policy_badge = f' <span style="color:#da1e28;font-size:0.75em;">({excluded_label})</span>'
            elif q.score_policy == ExamQuestionScorePolicy.FULL_MARKS:
                policy_badge = f' <span style="color:#198038;font-size:0.75em;">({full_marks_label})</span>'
            elif q.score_policy == ExamQuestionScorePolicy.REDISTRIBUTE:
                policy_badge = f' <span style="color:#eb6200;font-size:0.75em;">({redistribute_label})</span>'

            if self.include_grading:
                if q.score_policy == ExamQuestionScorePolicy.EXCLUDED:
                    score_display = (
                        f'<span style="text-decoration:line-through;color:#6f6f6f;">'
                        f'- / {self._fmt_score(q.score)}</span>'
                    )
                    status = {"icon": "—", "status_class": "status-excluded", "color": "#6f6f6f"}
                elif q.score_policy == ExamQuestionScorePolicy.REDISTRIBUTE:
                    score_display = '<span style="color:#6f6f6f;">— / —</span>'
                    status = {"icon": "→", "status_class": "status-excluded", "color": "#eb6200"}
                elif q.score_policy == ExamQuestionScorePolicy.FULL_MARKS:
                    eff_str = self._fmt_score(eff_max)
                    score_display = f'{eff_str} / {eff_str}'
                    status = {"icon": "★", "status_class": "status-full-marks", "color": "#198038"}
                else:
                    status = self._get_question_status(q, ans, has_answer, is_graded)
                    score_display = self._normal_score_display(q, ans, eff_max, scoring_ctx)
                status_cell = (
                    f'<td class="overview-cell overview-cell-status">'
                    f'<span class="status-text {status["status_class"]}">{status["icon"]}</span></td>'
                    f'<td class="overview-cell overview-cell-score" style="color:#1d2127">'
                    f'{score_display}</td>'
                )
            else:
                answered_icon = '✔' if has_answer else '—'
                answered_label = self.get_label('answered') if has_answer else self.get_label('unanswered')
                status_cell = (
                    f'<td class="overview-cell overview-cell-status">'
                    f'<span class="status-text">{answered_icon} {answered_label}</span></td>'
                )

            rows.append(
                f'<tr class="overview-row">'
                f'<td class="overview-cell overview-cell-q">{idx}.{policy_badge}</td>'
                f'<td class="overview-cell overview-cell-type">{type_label}</td>'
                f'{status_cell}'
                f'</tr>'
            )

        # Build header columns
        header_cols = (
            f'<th class="overview-th">{col_q}</th>'
            f'<th class="overview-th">{col_type}</th>'
            f'<th class="overview-th">{col_status}</th>'
        )
        if self.include_grading:
            header_cols += f'<th class="overview-th overview-th-score">{col_score}</th>'

        return (
            f'<div class="section-title">{table_title}</div>'
            f'<table class="overview-table">'
            f'<thead><tr>{header_cols}</tr></thead>'
            f'<tbody>{"".join(rows)}</tbody>'
            f'</table>'
        )

    def _render_questions(self, questions, answers_map, scoring_ctx) -> str:
        """Render per-question detail blocks."""
        section_label = self.get_label('problem_details')
        parts = [f'<div class="section-title">{section_label}</div>']

        from apps.contests.services.paper_question_labels import build_paper_question_labels

        labels = build_paper_question_labels(questions, expand_question_numbers=self.contest.expand_question_numbers)
        for q in questions:
            idx = labels[q.id]
            ans = answers_map.get(q.id)
            parts.append(self._render_single_question(idx, q, ans, scoring_ctx))

        return '\n'.join(parts)

    def _render_single_question(self, idx, question, answer, scoring_ctx):
        """Render a single question block — continuous flow, no card."""
        from apps.contests.models import ExamQuestionScorePolicy
        q_type = question.question_type
        type_label = self.get_label(q_type, q_type)
        has_answer = answer and self._has_answer(answer)
        is_graded = answer and answer.score is not None

        effective_max = scoring_ctx.get('effective_max', {})
        has_redistribute = scoring_ctx.get('has_redistribute', False)
        eff_max = effective_max.get(question.id, question.score)

        lines = ['<div class="question-block">']

        points_label = self.get_label('points_unit')

        # Build policy annotation for the heading score
        excluded_label = '不計分' if self.is_chinese else 'Excluded'
        full_marks_label = '送分' if self.is_chinese else 'Full Marks'
        redistribute_label = '重配分' if self.is_chinese else 'Redistributed'

        if question.score_policy == ExamQuestionScorePolicy.EXCLUDED:
            score_annotation = (
                f'<span class="question-max-score" style="text-decoration:line-through;color:#6f6f6f;">'
                f'（{self._fmt_score(question.score)}{points_label}）</span>'
                f' <span style="color:#da1e28;font-size:0.8em;">({excluded_label})</span>'
            )
        elif question.score_policy == ExamQuestionScorePolicy.REDISTRIBUTE:
            score_annotation = (
                f'<span class="question-max-score" style="color:#eb6200;">'
                f'（{self._fmt_score(question.score)}{points_label} · {redistribute_label}）</span>'
            )
        elif question.score_policy == ExamQuestionScorePolicy.FULL_MARKS:
            eff_str = self._fmt_score(eff_max)
            score_annotation = (
                f'<span class="question-max-score" style="color:#198038;">'
                f'（{eff_str}{points_label} · {full_marks_label}）</span>'
            )
        elif has_redistribute and eff_max != question.score:
            eff_str = self._fmt_score(eff_max)
            score_annotation = (
                f'<span class="question-max-score">'
                f'（{self._fmt_score(question.score)}→{eff_str}{points_label}）</span>'
            )
        else:
            score_annotation = (
                f'<span class="question-max-score">（{self._fmt_score(question.score)}{points_label}）</span>'
            )

        lines.append('<div class="question-heading">')
        lines.append(
            f'<span class="question-heading-left">'
            f'<span class="question-number">{idx}.</span>'
            f'<span class="question-type">{type_label}</span>'
            f'{score_annotation}'
            f'</span>'
        )

        if self.include_grading:
            if question.score_policy == ExamQuestionScorePolicy.EXCLUDED:
                score_display = (
                    f'<span style="text-decoration:line-through;color:#6f6f6f;">'
                    f'- / {self._fmt_score(question.score)}</span>'
                )
                status = {"icon": "—", "status_class": "status-excluded", "label": excluded_label}
            elif question.score_policy == ExamQuestionScorePolicy.REDISTRIBUTE:
                score_display = '<span style="color:#eb6200;">— / —</span>'
                status = {"icon": "→", "status_class": "status-excluded", "label": redistribute_label}
            elif question.score_policy == ExamQuestionScorePolicy.FULL_MARKS:
                eff_str = self._fmt_score(eff_max)
                score_display = f'{eff_str} / {eff_str}'
                status = {"icon": "★", "status_class": "status-full-marks", "label": full_marks_label}
            else:
                status = self._get_question_status(question, answer, has_answer, is_graded)
                score_display = self._normal_score_display(question, answer, eff_max, scoring_ctx)

            lines.append(
                f'<span class="question-heading-right">'
                f'<span class="status-text {status["status_class"]}">{status["icon"]} {status["label"]}</span>'
                f'&nbsp;&nbsp;'
                f'<span class="question-earned" style="color:#1d2127">{score_display}</span>'
                f'</span>'
            )

        lines.append('</div>')

        # Prompt
        from apps.contests.services.question_context import question_prompt_with_context

        prompt_html = render_markdown(question_prompt_with_context(question))
        lines.append(f'<div class="question-prompt">{prompt_html}</div>')

        if q_type in ('true_false', 'single_choice', 'multiple_choice'):
            lines.append(self._render_choice_question(question, answer))
        else:
            lines.append(self._render_subjective_question(question, answer))

        # TA feedback — only when grading is included
        if self.include_grading and answer and answer.feedback:
            feedback_label = self.get_label('ta_feedback')
            lines.append(
                f'<div class="feedback-block">'
                f'<div class="feedback-label">{feedback_label}</div>'
                f'<div class="feedback-content">{render_markdown(answer.feedback)}</div>'
                f'</div>'
            )

        lines.append('</div>')
        return '\n'.join(lines)

    @staticmethod
    def _fmt_score(value) -> str:
        """Format a numeric score at canonical UI precision."""
        return f"{float(value):.2f}"

    def _get_question_status(self, question, answer, has_answer, is_graded):
        """Return status dict: icon, label, status_class, color."""
        if not has_answer:
            return {
                'icon': '⚠',
                'label': self.get_label('unanswered'),
                'status_class': 'status-unanswered',
                'color': '#8d8d8d',
            }

        if not is_graded:
            return {
                'icon': '…',
                'label': self.get_label('pending'),
                'status_class': 'status-ungraded',
                'color': '#8d8d8d',
            }

        score_val = float(answer.score)
        if score_val >= question.score:
            return {
                'icon': '✔',
                'label': self.get_label('correct'),
                'status_class': 'status-correct',
                'color': '#24a148',
            }
        elif score_val > 0:
            return {
                'icon': '△',
                'label': self.get_label('partial'),
                'status_class': 'status-partial',
                'color': '#eb6200',
            }
        else:
            return {
                'icon': '✖',
                'label': self.get_label('wrong'),
                'status_class': 'status-wrong',
                'color': '#da1e28',
            }
