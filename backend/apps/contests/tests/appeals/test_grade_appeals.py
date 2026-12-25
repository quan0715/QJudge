from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier

import pytest
from django.db import close_old_connections, connection
from django.urls import resolve
from django.utils import timezone
from rest_framework.test import APIClient

from apps.contests.models import ContestParticipant, ExamAnswer, ExamQuestion
from apps.users.models import User
from apps.contests.tests.classroom_candidates import create_contest_in_classroom, enrol_candidates


def test_appeal_route_exists():
    match = resolve('/api/v1/contests/00000000-0000-0000-0000-000000000001/grade-appeals/')
    assert match.url_name == 'contest-grade-appeals-list'


@pytest.fixture
def case(db):
    teacher = User.objects.create_user(username='appeal_teacher', email='appeal_teacher@example.com', role='teacher')
    student = User.objects.create_user(username='appeal_student', email='appeal_student@example.com')
    other = User.objects.create_user(username='appeal_other', email='appeal_other@example.com')
    outsider = User.objects.create_user(username='appeal_outsider', email='appeal_outsider@example.com', role='teacher')
    contest = create_contest_in_classroom(
        name='Appeal exam', owner=teacher, contest_type='paper_exam', status='published',
        results_published=True, start_time=timezone.now()-timedelta(hours=2),
        end_time=timezone.now()-timedelta(hours=1),
    )
    enrol_candidates(contest, student)
    participant = ContestParticipant.objects.create(contest=contest, user=student, exam_status='submitted')
    enrol_candidates(contest, other)
    ContestParticipant.objects.create(contest=contest, user=other, exam_status='submitted')
    question = ExamQuestion.objects.create(contest=contest, question_type='essay', prompt='Explain', score=10, order=0)
    answer = ExamAnswer.objects.create(participant=participant, question=question, answer={'text':'My answer'}, score=6, feedback='Original feedback')
    return {'teacher': teacher, 'student': student, 'other': other, 'outsider': outsider,
            'contest': contest, 'answer': answer, 'question': question}


def client(user):
    api = APIClient()
    api.force_authenticate(user=user)
    return api


def url(case, suffix=''):
    return f"/api/v1/contests/{case['contest'].id}/grade-appeals/{suffix}"


def opened(case):
    response = client(case['student']).post(url(case), {'exam_answer':case['answer'].id, 'content':'Please review'}, format='json')
    assert response.status_code == 201, response.data
    return response.data["data"]


def test_conversation_and_idempotent_closure(case):
    ticket = opened(case)
    detail = url(case, f"{ticket['id']}/")
    for user, content in [(case['teacher'],'Which part?'), (case['student'],'The second paragraph'), (case['teacher'],'Reviewed')]:
        result = client(user).post(detail+'messages/', {'content':content, 'author':case['other'].id}, format='json')
        assert result.status_code == 201, result.data
    response = client(case['student']).get(detail)
    assert response.data['data']['status'] == 'open'
    assert [m['content'] for m in response.data['data']['messages']] == ['Please review','Which part?','The second paragraph','Reviewed']
    assert [m['author_id'] for m in response.data['data']['messages']] == [case['student'].id,case['teacher'].id,case['student'].id,case['teacher'].id]
    assert client(case['student']).post(detail+'close/').status_code == 403
    closed = client(case['teacher']).post(detail+'close/')
    assert closed.status_code == 200
    again = client(case['teacher']).post(detail+'close/')
    assert again.data['data']['closed_at'] == closed.data['data']['closed_at']
    assert again.data['data']['closed_by'] == closed.data['data']['closed_by'] == case['teacher'].id
    for user in [case['teacher'], case['student']]:
        assert client(user).post(detail+'messages/', {'content':'Late'}, format='json').status_code == 409
        assert len(client(user).get(detail).data['data']['messages']) == 4
    case['answer'].refresh_from_db()
    assert case['answer'].score == 6
    assert case['answer'].feedback == 'Original feedback'


def test_duplicate_create_returns_existing_without_extra_message(case):
    ticket = opened(case)
    again = client(case['student']).post(url(case), {'exam_answer':case['answer'].id, 'content':'Duplicate'}, format='json')
    assert again.status_code == 200
    assert again.data['data']['id'] == ticket['id']
    assert len(again.data['data']['messages']) == 1


@pytest.mark.parametrize('who', ['other','outsider'])
def test_private_scope_and_no_other_student_creation(case, who):
    ticket = opened(case)
    api = client(case[who])
    listing = api.get(url(case))
    assert listing.status_code in [200,403]
    if listing.status_code == 200:
        assert listing.data['data'] == []
    detail = url(case, f"{ticket['id']}/")
    for method, target, body in [('get',detail,{}),('post',detail+'messages/',{'content':'intrusion'}),('post',detail+'close/',{})]:
        assert getattr(api, method)(target, body, format='json').status_code in [403,404]
    assert api.post(url(case), {'exam_answer':case['answer'].id,'content':'intrusion'}, format='json').status_code in [403,404]


@pytest.mark.parametrize('content', ['', '   ', 'x'*5001], ids=['empty', 'whitespace', 'too-long'])
def test_invalid_message_rejected_atomically(case, content):
    from apps.contests.models import GradeAppeal
    api = client(case['student'])
    response = api.post(url(case), {'exam_answer':case['answer'].id, 'content':content}, format='json')
    assert response.status_code == 400
    assert GradeAppeal.objects.count() == 0
    ticket = opened(case)
    response = api.post(url(case,f"{ticket['id']}/messages/"), {'content':content}, format='json')
    assert response.status_code == 400
    assert len(api.get(url(case,f"{ticket['id']}/")).data['data']['messages']) == 1


def test_unpublished_blocks_students_but_preserves_staff_access(case):
    ticket = opened(case)
    case['contest'].results_published = False
    case['contest'].save()
    detail = url(case,f"{ticket['id']}/")
    api = client(case['student'])
    assert api.get(url(case)).status_code == 403
    assert api.get(detail).status_code == 403
    assert api.post(detail+'messages/',{'content':'hidden'},format='json').status_code == 403
    assert api.post(url(case),{'exam_answer':case['answer'].id,'content':'hidden'},format='json').status_code == 403
    assert client(case['teacher']).get(detail).status_code == 200
    case['contest'].results_published = True
    case['contest'].save()
    assert api.get(detail).status_code == 200


def test_wrong_contest_ungraded_and_coding_exam_rejected(case):
    api = client(case['student'])
    case['answer'].score = None
    case['answer'].save()
    assert api.post(url(case),{'exam_answer':case['answer'].id,'content':'review'},format='json').status_code == 400
    case['answer'].score = 6
    case['answer'].save()
    original = case['answer'].participant
    another = create_contest_in_classroom(name='Other',owner=case['teacher'],contest_type='paper_exam',status='published',results_published=True,start_time=timezone.now(),end_time=timezone.now()+timedelta(hours=1))
    original.contest = another
    original.save()
    assert api.post(url(case),{'exam_answer':case['answer'].id,'content':'review'},format='json').status_code in [403,404]
    original.contest = case['contest']
    original.save()
    case['contest'].contest_type = 'coding'
    case['contest'].save()
    assert api.post(url(case),{'exam_answer':case['answer'].id,'content':'review'},format='json').status_code == 404


def test_no_edit_delete_or_anonymous_access(case):
    ticket = opened(case)
    target = url(case,f"{ticket['id']}/")
    assert APIClient().get(target).status_code in [401,403]
    for user in [case['student'],case['teacher']]:
        assert client(user).patch(target,{'status':'closed'},format='json').status_code == 405
        assert client(user).delete(target).status_code == 405


def test_current_score_uses_existing_policy_and_grade_flow(case):
    ticket = opened(case)
    case['question'].score_policy = 'full_marks'
    case['question'].save()
    detail = url(case,f"{ticket['id']}/")
    assert client(case['student']).get(detail).data['data']['current_score'] == 10
    result = client(case['teacher']).post(f"/api/v1/contests/{case['contest'].id}/exam-answers/{case['answer'].id}/grade/", {'score':8,'feedback':'Updated'},format='json')
    assert result.status_code == 200
    case['question'].score_policy = 'normal'
    case['question'].save()
    data = client(case['student']).get(detail).data["data"]
    assert data['current_score'] == 8
    assert data['answer']['feedback'] == 'Updated'
    assert data['status'] == 'open'


@pytest.mark.django_db(transaction=True)
def test_concurrent_open_and_send_close(case):
    if connection.vendor != 'postgresql':
        pytest.skip('Row lock verification requires PostgreSQL')
    barrier = Barrier(2)
    def run(user, target, body):
        close_old_connections()
        try:
            barrier.wait(timeout=10)
            return client(user).post(target,body,format='json')
        finally:
            close_old_connections()
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(run,case['student'],url(case),{'exam_answer':case['answer'].id,'content':'Open'}) for _ in range(2)]
        responses = [f.result(timeout=20) for f in futures]
    assert sorted(r.status_code for r in responses) == [200,201]
    assert responses[0].data['data']['id'] == responses[1].data['data']['id']
    detail = url(case,f"{responses[0].data['data']['id']}/")
    with ThreadPoolExecutor(max_workers=2) as pool:
        send = pool.submit(run,case['student'],detail+'messages/',{'content':'Racing'})
        close = pool.submit(run,case['teacher'],detail+'close/',{})
        sent, closed = send.result(timeout=20), close.result(timeout=20)
    assert sent.status_code in [201,409]
    assert closed.status_code == 200
    data = client(case['student']).get(detail).data["data"]
    assert data['status'] == 'closed'
    assert len(data['messages']) == (2 if sent.status_code == 201 else 1)


def test_group_context_and_labels_match_in_create_list_detail_and_reply(case):
    from apps.contests.models import ExamQuestionGroup
    group = ExamQuestionGroup.objects.create(contest=case['contest'], title='Loop task', shared_stem_markdown='No libraries.\n\n```cpp\nint x;\n```')
    ExamQuestion.objects.create(contest=case['contest'], group=group, order=0, prompt='First child without an answer', score=3)
    question = case['question']
    question.group = group
    question.order = 1
    question.save()
    ExamQuestion.objects.create(contest=case['contest'], order=2, prompt='Standalone', score=2)
    ticket = opened(case)
    assert ticket['question_label'] == '1(b)'
    for user in [case['teacher'], case['student']]:
        detail = client(user).get(url(case, f"{ticket['id']}/")).data['data']
        listing = client(user).get(url(case)).data['data']
        for data in [detail, listing[0]]:
            assert data['question_label'] == '1(b)'
            assert 'No libraries.' in data['question_prompt']
            assert 'int x;' in data['question_prompt']
            assert question.prompt in data['question_prompt']
        assert detail['question_prompt'] == detail['answer']['question_prompt']
    response = client(case['student']).post(url(case, f"{ticket['id']}/messages/"), {'content': 'Please review my original answer.'}, format='json')
    assert response.status_code == 201
    case['answer'].refresh_from_db()
    assert case['answer'].answer == {'text': 'My answer'}
    assert case['answer'].score == 6
    assert response.data['data']['question_label'] == '1(b)'


def test_avatar_and_waiting_state_follow_replies_closure_and_reopen(case):
    for name in ['student', 'teacher']:
        profile = case[name].profile
        profile.avatar_url = f'https://example.com/{name}.png'
        profile.save(update_fields=['avatar_url'])
    ticket = opened(case)
    detail = url(case, f"{ticket['id']}/")

    def check(expected, response):
        assert response['waiting_for'] == expected
        assert response['student_avatar_url'] == 'https://example.com/student.png'
        listing = client(case['teacher']).get(url(case)).data['data'][0]
        assert listing['waiting_for'] == expected
        assert listing['status'] == response['status']
        assert listing['student_avatar_url'] == response['student_avatar_url']

    check('staff', ticket)
    assert ticket['messages'][0]['author_avatar_url'] == 'https://example.com/student.png'
    for name, expected in [('teacher', 'student'), ('student', 'staff'), ('teacher', 'student')]:
        response = client(case[name]).post(detail+'messages/', {'content': name}, format='json')
        assert response.status_code == 201
        check(expected, response.data['data'])
        assert response.data['data']['messages'][-1]['author_avatar_url'] == f'https://example.com/{name}.png'
    check(None, client(case['teacher']).post(detail+'close/').data['data'])
    reopened = client(case['student']).post(detail+'reopen/', {'content':'Please explain'}, format='json')
    assert reopened.status_code == 200
    check('staff', reopened.data['data'])


def test_missing_and_deleted_author_avatars_are_null(case):
    ticket = opened(case)
    assert ticket['student_avatar_url'] is None
    assert ticket['messages'][0]['author_avatar_url'] is None
    detail = url(case, f"{ticket['id']}/")
    client(case['teacher']).post(detail+'messages/', {'content':'Reviewed'}, format='json')
    # Same timestamp messages still follow the conversation's id ordering.
    from apps.contests.models import GradeAppealMessage
    GradeAppealMessage.objects.filter(appeal_id=ticket['id']).update(created_at=timezone.now())
    assert client(case['student']).get(url(case)).data['data'][0]['waiting_for'] == 'student'
    last = GradeAppealMessage.objects.filter(appeal_id=ticket['id']).latest('id')
    last.author = None
    last.save(update_fields=['author'])
    data = client(case['student']).get(detail).data['data']
    assert data['messages'][-1]['author_id'] is None
    assert data['messages'][-1]['author_avatar_url'] is None
    assert data['waiting_for'] is None


def grade(case, score=8, feedback="Revised"):
    path = f"/api/v1/contests/{case['contest'].pk}/exam-answers/{case['answer'].pk}/grade/"
    result = client(case["teacher"]).post(path, {"score": score, "feedback": feedback}, format="json")
    assert result.status_code == 200, result.data


def test_grade_history_is_private_and_does_not_change_waiting(case):
    ticket = opened(case)
    detail = url(case, f"{ticket['id']}/")
    grade(case)
    grade(case)  # identical retry
    for who in ("student", "teacher"):
        api = client(case[who])
        data = api.get(detail).data["data"]
        assert data["waiting_for"] == api.get(url(case)).data["data"][0]["waiting_for"] == "staff"
        human, event = data["messages"]
        assert human["kind"] == "user"
        assert event["kind"] == "system" and event["author_id"] is None
        assert event["grade_change"] == {
            "score": {"before": 6, "after": 8, "max": 10},
            "feedback": {"before": "Original feedback", "after": "Revised"},
        }
    assert client(case["other"]).get(detail).status_code in (403, 404)
    staff = client(case["teacher"])
    assert staff.post(detail + "close/").status_code == 200
    grade(case, feedback="Final")
    closed = client(case["student"]).get(detail).data["data"]
    assert closed["status"] == "closed" and closed["waiting_for"] is None
    assert closed["messages"][-1]["grade_change"] == {"feedback": {"before": "Revised", "after": "Final"}}


def test_grade_history_requires_publication_and_existing_ticket(case):
    from apps.contests.models import GradeAppeal
    grade(case)
    assert not GradeAppeal.objects.filter(exam_answer=case["answer"]).exists()
    ticket = opened(case)
    case["contest"].results_published = False
    case["contest"].save(update_fields=["results_published"])
    grade(case, score=9)
    assert GradeAppeal.objects.get(pk=ticket["id"]).messages.count() == 1


def test_batch_and_withdrawal_are_recorded(case):
    opened(case)
    path = f"/api/v1/contests/{case['contest'].pk}/exam-answers/"
    staff = client(case["teacher"])
    aid = case["answer"].pk
    assert staff.post(path + "batch-grade/", {"grades": [
        {"exam_answer_id": aid, "score": 7, "feedback": "Original feedback"},
    ]}, format="json").status_code == 200
    assert staff.post(path + f"{aid}/ungrade/", {"expected_score": 7}, format="json").status_code == 200
    _, first, second = case["answer"].grade_appeal.messages.all()
    assert first.grade_change == {"score": {"before": 6, "after": 7, "max": 10}}
    assert second.grade_change["score"] == {"before": 7, "after": None, "max": 10}


def test_submission_preserves_context_and_reopening_appends_a_version(case):
    from apps.contests.services.exam_submission import finalize_submission
    answer = case["answer"]
    student = answer.participant
    student.exam_status = "in_progress"
    student.save(update_fields=["exam_status"])
    finalize_submission(student, submit_reason="manual")
    finalize_submission(student, submit_reason="manual")
    assert answer.submissions.count() == 1
    ticket = opened(case)
    case["question"].prompt = "Changed"
    case["question"].save(update_fields=["prompt"])
    answer.answer = {"text": "Second answer"}
    answer.save(update_fields=["answer"])
    detail = url(case, f"{ticket['id']}/")
    data = client(case["student"]).get(detail).data["data"]
    assert data["question_prompt"] == data["answer"]["question_prompt"] == "Explain"
    assert data["answer"]["answer"] == {"text": "My answer"}
    student.exam_status = "in_progress"
    student.left_at = None
    student.save(update_fields=["exam_status", "left_at"])
    finalize_submission(student, submit_reason="scheduled")
    assert answer.submissions.count() == 2
    assert answer.submissions.last().data["answer"] == {"text": "My answer"}
    assert client(case["teacher"]).get(detail).data["data"]["answer"]["answer"] == answer.answer
