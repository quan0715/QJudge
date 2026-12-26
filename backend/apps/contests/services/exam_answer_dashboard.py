"""Paper exam summary and staff-only answer breakdowns."""
from collections import Counter
from decimal import Decimal, ROUND_HALF_UP

from django.core.cache import cache
from django.db import transaction

from ..models import ExamAnswer, ExamStatus
from .class_question_averages import build_class_question_rows
from .exam_scoring import ExamScoringService
from .paper_question_labels import build_paper_question_labels
from .participation import attempted_participants
from .question_kinds import OBJECTIVE_QUESTION_TYPES, SUBJECTIVE_QUESTION_TYPES


def question_detail_key(contest_id, question_id):
    return f"contest:{contest_id}:exam_question_detail:{question_id}:v2"


def invalidate_question_detail(contest_id, question_id):
    key = question_detail_key(contest_id, question_id)
    transaction.on_commit(lambda: cache.delete(key))


def _percent(count, total):
    return round((count / total) * 100) if total else 0


def _staff_question_row(q, label, stats, participant_count):
    pending = max(stats.answer_count - stats.graded_count, 0)
    row = {
        'question_id': str(q.id),
        'order': q.order,
        'question_label': label,
        'title': q.prompt,
        'kind': q.question_type,
        'max_score': q.score,
        'score_policy': q.score_policy,
        'answer_count': stats.answer_count,
        'missing_count': max(participant_count - stats.answer_count, 0),
        'average_score': stats.average_score,
        'score_rate': _percent(stats.average_score, q.score),
        'zero_rate': _percent(stats.zero_count, stats.graded_count),
        'full_rate': _percent(stats.full_count, stats.graded_count),
        'status': 'grading' if q.question_type in SUBJECTIVE_QUESTION_TYPES and pending else 'stable',
    }
    if q.question_type in OBJECTIVE_QUESTION_TYPES:
        row['objective_stats'] = {'correct_rate': _percent(stats.correct_count, stats.answer_count)}
    else:
        row['subjective_stats'] = {
            'graded_count': stats.graded_count,
            'pending_count': pending,
            'grading_rate': _percent(stats.graded_count, stats.answer_count),
        }
    return row


def build_paper_dashboard_summary(contest, *, is_staff, kind_filter):
    scoring = ExamScoringService(contest)

    participants = list(
        attempted_participants(contest).values('id', 'exam_status')
    )
    participant_ids = [item['id'] for item in participants]
    participant_count = len(participant_ids)
    completed_count = sum(
        1 for item in participants if item['exam_status'] == ExamStatus.SUBMITTED
    )

    answer_fields = ['participant_id', 'question_id', 'score']
    if is_staff:
        answer_fields.append('is_correct')
    answers = list(
        ExamAnswer.objects.filter(participant_id__in=participant_ids).values(*answer_fields)
    )

    participant_scores_map = scoring.compute_participant_scores(participant_ids, answers)
    total_scores = list(participant_scores_map.values())

    distribution = scoring.get_score_distribution(total_scores)
    payload = {
        'contest': {
            'id': str(contest.id),
            'name': contest.name,
            'course': '',
            'contest_type': 'paper_exam',
            'participant_count': participant_count,
            'completed_count': completed_count,
            'results_published': contest.results_published,
        },
        'summary': {
            'average_score': distribution.average_score,
            'median_score': distribution.median_score,
            'max_total_score': distribution.max_total_score,
        },
        'score_distribution': distribution.buckets,
        'questions': [],
    }
    questions = scoring.get_questions()
    question_labels = build_paper_question_labels(
        questions, expand_question_numbers=contest.expand_question_numbers
    )
    question_stats = scoring.get_question_stats(answers)

    # Students get the class standing and each question's class average; fuller statistics are for staff.
    if not is_staff:
        payload['questions'] = build_class_question_rows([
            {
                'id': str(q.id),
                'label': question_labels[q.id],
                'order': q.order,
                'max_score': q.score,
                'average_score': question_stats[str(q.id)].average_score,
            }
            for q in questions
        ])
    else:
        payload['questions'] = [
            _staff_question_row(q, question_labels[q.id], question_stats[str(q.id)], participant_count)
            for q in questions if kind_filter is None or q.question_type in kind_filter
        ]
    return payload


def _participant_info(participant):
    profile = getattr(participant.user, 'profile', None)
    return {
        'participant_id': participant.id,
        'username': participant.user.username,
        'display_name': getattr(profile, 'display_name', '') or '',
    }


def _score_bands(answers):
    counts = Counter(
        Decimal(str(a['score'])).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)
        for a in answers if a['score'] is not None
    )
    return [
        {'label': format(value.normalize(), 'f'), 'count': count}
        for value, count in sorted(counts.items())
    ]


def _indices(value):
    if value is None:
        return set()
    return set(value) if isinstance(value, list) else {value}


def _option_distribution(question, answers, participants):
    correct = _indices(question.correct_answer)
    choices = [[] for _ in question.options or []]
    for row in answers:
        answer = row['answer']
        if isinstance(answer, dict):
            for index in _indices(answer.get('selected')):
                if isinstance(index, int) and 0 <= index < len(choices):
                    choices[index].append(participants[row['participant_id']])
    return [
        {
            'label': f'{chr(65 + index)}. {option}',
            'count': len(choices[index]),
            'percent': _percent(len(choices[index]), len(answers)),
            'is_correct': index in correct,
            'participants': choices[index],
        }
        for index, option in enumerate(question.options or [])
    ]


def build_question_detail(contest, question):
    participants = {
        p.id: _participant_info(p) for p in attempted_participants(contest).select_related('user__profile')
    }
    answers = list(
        ExamAnswer.objects.filter(
            participant_id__in=list(participants),
            question=question,
        ).values('id', 'participant_id', 'answer', 'score', 'graded_at', 'feedback')
    )

    payload = {
        'question_id': str(question.id),
        'kind': question.question_type,
        'score_bands': _score_bands(answers),
        'responses': [
            {
                'exam_answer_id': answer['id'],
                **participants[answer['participant_id']],
                'score': float(answer['score']) if answer['score'] is not None else None,
                'graded_at': answer['graded_at'],
                'feedback': answer.get('feedback') or '',
                'answer': answer['answer'],
            }
            for answer in answers
        ],
    }

    if question.question_type in OBJECTIVE_QUESTION_TYPES:
        answered = {a['participant_id'] for a in answers}
        omitted = [p for pid, p in participants.items() if pid not in answered]
        payload['option_distribution'] = _option_distribution(question, answers, participants)
        payload['omitted_count'] = len(omitted)
        payload['omitted_participants'] = omitted
    else:
        graded_count = sum(1 for answer in answers if answer['graded_at'] is not None)
        payload['grading_progress'] = {
            'graded': graded_count,
            'total': len(answers),
        }
    return payload
