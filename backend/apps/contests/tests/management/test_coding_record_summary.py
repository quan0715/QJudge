import pytest

from apps.contests.serializers import ContestProblemSerializer
from apps.contests.tests import bind_problem_to_contest
from apps.submissions.models import Submission
from .test_contest_viewset_actions import owner, student, contest, _create_problem


@pytest.mark.django_db
def test_record_summary_uses_best_official_score_and_current_user(owner, student, contest, rf):
    request = rf.get('/')
    request.user = student
    problem = _create_problem('Summary', owner)
    binding = bind_problem_to_contest(contest, problem)
    for user, score, status in [
        (student, 30, 'WA'), (student, 60, 'WA'), (owner, 100, 'AC'),
    ]:
        Submission.objects.create(user=user, problem=problem, contest=contest,
                                  score=score, status=status,
                                  language='cpp', code='test')
    serializer = ContestProblemSerializer(context={'request': request})
    assert serializer.get_user_score(binding) == 60
    assert serializer.get_submission_count(binding) == 2
    assert serializer.get_user_status(binding) == 'WA'

    Submission.objects.create(user=student, problem=problem, contest=contest,
                              score=100, status='AC',
                              language='cpp', code='test')
    fresh = ContestProblemSerializer(context={'request': request})
    assert fresh.get_user_score(binding) == 100
    assert fresh.get_submission_count(binding) == 3
    assert fresh.get_user_status(binding) == 'AC'

    empty_binding = bind_problem_to_contest(contest, _create_problem('Empty', owner), order=1)
    assert fresh.get_user_score(empty_binding) == 0
    assert fresh.get_submission_count(empty_binding) == 0
    assert fresh.get_user_status(empty_binding) is None


@pytest.mark.django_db
def test_only_managers_can_switch_to_their_rehearsal_summary(owner, student, contest, rf):
    problem = _create_problem('Rehearsal', owner)
    binding = bind_problem_to_contest(contest, problem)
    for user in (owner, student):
        for rehearsal, score, status in [(False, 30, 'WA'), (True, 100, 'AC')]:
            Submission.all_records.create(
                user=user, problem=problem, contest=contest, is_rehearsal=rehearsal,
                score=score, status=status, language='cpp', code='test',
            )

    def summary(user, params):
        request = rf.get('/', params)
        request.user = user
        serializer = ContestProblemSerializer(context={'request': request})
        return (serializer.get_submission_count(binding), serializer.get_user_score(binding),
                serializer.get_user_status(binding))

    assert summary(owner, {}) == (1, 30, 'WA')
    assert summary(owner, {'rehearsal': '1'}) == (1, 100, 'AC')
    assert summary(student, {'rehearsal': '1'}) == (1, 30, 'WA')
