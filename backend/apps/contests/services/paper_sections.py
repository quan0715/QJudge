"""Ordered paper blocks shared by the paper and group endpoints."""
from collections import defaultdict

from django.db.models import Sum

from ..models import ExamQuestion, ExamQuestionGroup


def paper_questions(contest):
    """Relations read by the teacher and student question serializers."""
    return (
        ExamQuestion.objects.filter(contest=contest)
        .select_related('contest', 'group', 'question_binding', 'question_asset')
        .defer('question_asset__payload')
        .prefetch_related('question_binding__translations')
        .order_by('order', 'id')
    )


def paper_groups(contest):
    return (
        ExamQuestionGroup.objects.filter(contest=contest)
        .annotate(total_score_annotated=Sum('questions__score', default=0))
        .order_by('order', 'created_at')
    )


def paper_sections(questions, groups=()):
    """Keep the first child's paper position independent of the group's internal order.

    The group-only reorder endpoint passes no groups, so empty groups do not
    consume positions there. The complete paper includes them.
    """
    sections = []
    children = defaultdict(list)
    by_id = {group.id: group for group in groups}
    for question in questions:
        if question.group_id is None:
            sections.append({
                'kind': 'question', 'id': str(question.id), 'question': question,
                'children': [], 'first_order': question.order,
            })
        else:
            children[question.group_id].append(question)
            if question.group_id not in by_id:
                by_id[question.group_id] = question.group

    for group in by_id.values():
        members = children[group.id]
        first_order = members[0].order if members else group.order
        # Match PostgreSQL's ascending NULLS LAST, retaining paper order for ties.
        members.sort(key=lambda q: (q.order_in_group is None, q.order_in_group))
        sections.append({
            'kind': 'group', 'id': str(group.id), 'group': group,
            'children': members, 'first_order': first_order,
        })
    return sorted(sections, key=lambda section: (section['first_order'], section['id']))


def save_section_order(sections):
    """Renumber existing members only, under the caller's contest edit lock."""
    dirty_questions, dirty_groups = [], []
    next_order = 0
    for section in sections:
        if section['kind'] == 'question':
            question = section['question']
            if question.order != next_order:
                question.order = next_order
                dirty_questions.append(question)
            next_order += 1
            continue

        group = section['group']
        if group.order != next_order:
            group.order = next_order
            dirty_groups.append(group)
        if not section['children']:
            next_order += 1
        for index, question in enumerate(section['children'], start=1):
            if question.order != next_order or question.order_in_group != index:
                question.order = next_order
                question.order_in_group = index
                dirty_questions.append(question)
            next_order += 1

    if dirty_questions:
        ExamQuestion.objects.bulk_update(dirty_questions, ['order', 'order_in_group'])
    if dirty_groups:
        ExamQuestionGroup.objects.bulk_update(dirty_groups, ['order'])
