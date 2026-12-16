"""Contest export/report service helpers."""

import csv
from collections import defaultdict
from decimal import Decimal

from django.http import HttpResponse
from django.utils.http import content_disposition_header

from apps.question_bank.problem_labels import label_for_contest_problem_order

from ..exporters import (
    MarkdownRenderer,
    PDFRenderer,
    StudentReportRenderer,
    PaperExamReportRenderer,
    PaperExamSheetRenderer,
    sanitize_filename,
)
from .question_translations import LANGUAGES
from .exam_scoring import ExamScoringService
from .paper_question_labels import build_paper_question_labels
from .participation import _classroom_staff_ids, attempted_participants, get_contest_classroom


class ExportValidationError(Exception):
    """Raised when requested export parameters are invalid."""


def _format_score(value) -> str:
    """Format score values at canonical UI/export precision."""
    return str(ExamScoringService.round_score(value or 0))


def parse_scale(value: str | None) -> float:
    """Parse and clamp PDF scale value."""
    try:
        scale = float(value or "1.0")
    except (ValueError, TypeError):
        return 1.0
    return max(0.5, min(2.0, scale))


def build_contest_download_response(
    contest, file_format: str, language: str, scale: float, layout: str, *, question_language=None,
):
    """Generate downloadable contest file response."""
    normalized = (file_format or "markdown").lower()
    if normalized not in {"markdown", "pdf"}:
        raise ExportValidationError('Invalid format. Choose "markdown" or "pdf"')

    safe_name = sanitize_filename(contest.name)
    if normalized == "markdown":
        exporter = MarkdownRenderer(contest, language)
        content = exporter.export()
        response = HttpResponse(content, content_type="text/markdown; charset=utf-8")
        response["Content-Disposition"] = (
            f'attachment; filename="contest_{contest.id}_{safe_name}.md"'
        )
        return response

    normalized_layout = (layout or "normal").lower()
    if normalized_layout not in {"normal", "compact"}:
        normalized_layout = "normal"
    if question_language and question_language not in LANGUAGES:
        raise ExportValidationError("Unsupported question language")
    exporter = PDFRenderer(
        contest, question_language or language, scale=scale, layout=normalized_layout,
        question_language=question_language,
    )
    pdf_file = exporter.export()
    response = HttpResponse(pdf_file.read(), content_type="application/pdf")
    response["Cache-Control"] = "private, no-store"
    response["Content-Disposition"] = (
        f'attachment; filename="contest_{contest.id}_{safe_name}.pdf"'
    )
    return response


def render_student_report_pdf(
    contest, user, language: str, scale: float, include_grading: bool = True, *, staff_copy: bool = False,
):
    """Generate the same PDF for downloads and email attachments.

    Only the authorized participant-report endpoint sets staff_copy. Student
    downloads and email attachments retain the student's publication scope.
    """
    if contest.contest_type == 'paper_exam':
        exporter = PaperExamReportRenderer(
            contest, user, language, scale,
            include_grading=include_grading, include_answer_key=staff_copy, staff_copy=staff_copy,
        )
    else:
        exporter = StudentReportRenderer(
            contest, user, language, scale, include_grading=include_grading, staff_copy=staff_copy,
        )

    return exporter.export().read()


def build_student_report_response(
    contest, user, language: str, scale: float, include_grading: bool = True, *, staff_copy: bool = False,
):
    pdf = render_student_report_pdf(
        contest, user, language, scale, include_grading=include_grading, staff_copy=staff_copy,
    )
    safe_contest_name = sanitize_filename(contest.name)
    safe_username = sanitize_filename(user.username)
    filename = f"report_{contest.id}_{safe_contest_name}_{safe_username}.pdf"

    response = HttpResponse(pdf, content_type="application/pdf")
    response["Content-Disposition"] = f'attachment; filename="{filename}"'
    return response


def build_paper_exam_sheet_response(
    contest,
    *,
    mode: str = "question",
    language: str = "zh-TW",
    scale: float = 1.0,
    include_answer_area: bool = False,
):
    """Generate downloadable formal paper-exam sheet PDF."""
    normalized_mode = (mode or "question").lower()
    if normalized_mode not in {"question", "answer"}:
        raise ExportValidationError('Invalid mode. Choose "question" or "answer"')

    if contest.contest_type != "paper_exam":
        raise ExportValidationError("This contest is not a paper exam")

    exporter = PaperExamSheetRenderer(
        contest=contest,
        language=language,
        scale=scale,
        include_answers=(normalized_mode == "answer"),
        include_answer_area=include_answer_area,
    )
    pdf_file = exporter.export()

    safe_name = sanitize_filename(contest.name)
    suffix = "answer_sheet" if normalized_mode == "answer" else "question_paper"
    filename = f"exam_{contest.id}_{safe_name}_{suffix}.pdf"

    response = HttpResponse(pdf_file.read(), content_type="application/pdf")
    response["Content-Disposition"] = f'attachment; filename="{filename}"'
    return response


def _get_admin_user_ids(contest):
    """Classroom roles supersede creator attribution after handover."""
    classroom = get_contest_classroom(contest)
    if classroom is not None:
        return _classroom_staff_ids(classroom)
    return {contest.owner_id} if contest.owner_id else set()


def csv_download_response(filename: str) -> HttpResponse:
    """CSV download that Excel opens as UTF-8.

    The BOM is written once, up front. A ``utf-8-sig`` charset would instead
    prepend one to every chunk written, i.e. to every CSV row.
    """
    response = HttpResponse(content_type='text/csv; charset=utf-8')
    response['Content-Disposition'] = content_disposition_header(True, filename)
    response.write('\ufeff')
    return response


def build_paper_exam_results_csv_response(contest):
    """Generate CSV response for paper-exam results."""
    from ..models import ExamAnswer, ExamQuestion, ExamQuestionType

    safe_name = sanitize_filename(contest.name)
    response = csv_download_response(f'exam_{contest.id}_{safe_name}_results.csv')

    questions = list(
        ExamQuestion.objects.filter(contest=contest).only(
            'id', 'order', 'group_id', 'score', 'score_policy', 'score_policy_config', 'question_type', 'prompt',
        ).order_by('order', 'id')
    )
    question_labels = build_paper_question_labels(
        questions, expand_question_numbers=contest.expand_question_numbers
    )
    scoring = ExamScoringService(contest, questions=questions)
    participants = list(
        attempted_participants(contest)
        .select_related('user__profile')
        .order_by('joined_at')
    )
    # The CSV shows raw question grades but sorts by the policy-adjusted
    # totals. Derive both from the same read without loading answer bodies.
    participant_ids = [p.id for p in participants]
    answers = list(ExamAnswer.objects.filter(participant_id__in=participant_ids).values(
        'participant_id', 'question_id', 'score',
    ))
    totals = scoring.compute_participant_scores(participant_ids, answers)
    participants.sort(key=lambda p: -totals[p.id])
    answer_lookup = defaultdict(dict)
    for answer in answers:
        answer_lookup[answer['participant_id']][answer['question_id']] = answer['score']

    total_questions = len(questions)
    full_score = scoring.get_max_total_score()

    # Header
    writer = csv.writer(response)
    header = ['帳號', '顯示名稱', 'Email', '考試狀態', '已批改/總題數', '總分', '滿分']
    for q in questions:
        type_label = ExamQuestionType(q.question_type).label
        header.append(f'{question_labels[q.id]}. ({type_label}, {q.score}分)')
    writer.writerow(header)

    # Data rows — collect scores for average calculation
    score_sums = [0.0] * total_questions
    score_counts = [0] * total_questions
    total_score_sum = Decimal('0')
    participant_count = len(participants)

    for p in participants:
        profile = getattr(p.user, 'profile', None)
        display_name = getattr(profile, 'display_name', '') or ''
        status_label = p.get_exam_status_display()
        p_answers = answer_lookup.get(p.id, {})
        grades = [p_answers.get(q.id) for q in questions]
        graded_count = sum(score is not None for score in grades)

        row = [
            p.user.username,
            display_name,
            p.user.email,
            status_label,
            f'{graded_count}/{total_questions}',
            _format_score(totals[p.id]),
            _format_score(full_score),
        ]
        total_score_sum += Decimal(str(totals[p.id]))
        for i, score in enumerate(grades):
            if score is not None:
                row.append(_format_score(score))
                score_sums[i] += float(score)
                score_counts[i] += 1
            else:
                row.append('-')
        writer.writerow(row)

    # Average row
    avg_row = ['', '', '', '', '平均']
    avg_row.append(_format_score(total_score_sum / participant_count) if participant_count else '-')
    avg_row.append(_format_score(full_score))
    for i in range(total_questions):
        if score_counts[i] > 0:
            avg_row.append(f'{score_sums[i] / score_counts[i]:.2f}')
        else:
            avg_row.append('-')
    writer.writerow(avg_row)

    return response


def build_contest_results_csv_response(contest, scoreboard_result):
    """Generate CSV response for contest scoreboard results."""
    response = csv_download_response(f'contest_{contest.id}_results.csv')

    admin_user_ids = _get_admin_user_ids(contest)
    writer = csv.writer(response)

    # Header row
    header = ['帳號', '顯示名稱', 'Email', '身份', '解題數', '總分', '罰時']
    for problem in scoreboard_result.problems:
        label = problem.get('label') or label_for_contest_problem_order(problem['order'])
        title = problem.get('title') or ''
        header.append(f'{label} ({title})')
    writer.writerow(header)

    # Data rows
    standings = scoreboard_result.standings
    total_score_sum = 0.0
    total_solved_sum = 0
    count = len(standings)

    for item in standings:
        user_id = item['user'].get('id')
        role = '管理者' if user_id in admin_user_ids else '參賽者'
        row = [
            item['user'].get('username'),
            item['display_name'],
            item['user'].get('email'),
            role,
            item['solved'],
            item['total_score'],
            item['time']
        ]
        total_score_sum += item['total_score']
        total_solved_sum += item['solved']
        for problem in scoreboard_result.problems:
            p_stat = item['problems'].get(problem['id'], {})
            status_str = p_stat.get('status', '-')
            tries = p_stat.get('tries', 0)
            time_val = p_stat.get('time', 0)

            if status_str == 'AC':
                cell = f'AC ({tries} tries, {time_val}m)'
            elif tries > 0:
                cell = f'{status_str} ({tries} tries)'
            else:
                cell = '-'
            row.append(cell)

        writer.writerow(row)

    # Average row
    avg_row = ['', '', '', '平均']
    avg_row.append(f'{total_solved_sum / count:.2f}' if count else '-')
    avg_row.append(f'{total_score_sum / count:.2f}' if count else '-')
    avg_row.append('')  # penalty — no meaningful average
    avg_row.extend([''] * len(scoreboard_result.problems))
    writer.writerow(avg_row)

    return response
