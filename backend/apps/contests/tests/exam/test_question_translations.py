from datetime import timedelta
from unittest.mock import patch

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.contests.services.question_translations import paper_fields
from apps.contests.models import ContestParticipant, ExamQuestion, ExamQuestionGroup
from apps.contests.serializers import ExamQuestionStudentSerializer
from apps.contests.services import question_translations
from apps.contests.tests import bind_problem_to_contest
from apps.contests.tests.classroom_candidates import create_contest_in_classroom
from apps.problems.models import CodingProblem
from apps.question_bank.models import ContestQuestionTranslation, QuestionAsset
from apps.users.models import User

pytestmark = pytest.mark.django_db(transaction=True)
UPSTREAM = "apps.contests.services.translation_jobs.request_translation"


@pytest.fixture
def setup():
    teacher = User.objects.create_user("translator", email="translate@example.com", role="teacher")
    student = User.objects.create_user("candidate", email="candidate@example.com")
    contest = create_contest_in_classroom(
        owner=teacher, students=[student], name="Midterm", contest_type="paper_exam",
        status="published", start_time=timezone.now() + timedelta(days=1),
    )
    group = ExamQuestionGroup.objects.create(contest=contest, shared_stem_markdown="A diagram")
    question = ExamQuestion.objects.create(
        contest=contest, order=1, question_type="single_choice", prompt="Pick one",
        options=["One", "Two"], correct_answer=1, explanation="Teacher-only explanation", group=group,
    )
    client = APIClient()
    client.force_authenticate(teacher)
    return client, contest, question, teacher, student


def url(contest):
    return f"/api/v1/contests/{contest.pk}/translations/"


def batch(client, contest, **kwargs):
    return client.post(url(contest), {"target_languages": ["zh-TW"], **kwargs}, format="json")


def translations(question):
    return ExamQuestionStudentSerializer(ExamQuestion.objects.get(pk=question.pk)).data["translations"]


def translated_mock(user, src, target, fields, context):
    return {key: f"譯 {value}" for key, value in fields.items()}


def edit(client, contest, question, version, fields, sources=None):
    if sources is None:
        current = paper_fields(ExamQuestion.objects.get(pk=question.pk))
        sources = {key: current[key] for key in fields}
    return client.patch(url(contest), {
        "question_id": str(question.pk), "revision": version["revision"],
        "language": version["language"], "fields": fields, "sources": sources,
    }, format="json")


def test_manual_save_is_refused_when_the_original_changed_while_editing(setup):
    client, contest, question, teacher, student = setup
    with patch(UPSTREAM, side_effect=translated_mock):
        batch(client, contest)
    seen = paper_fields(question)
    question.options = ["One", "Second"]
    question.save()
    # The teacher's page has refreshed to the newest revision, but the draft was written for "Two".
    latest = client.get(url(contest)).data["questions"][0]["versions"][0]
    response = edit(client, contest, question, latest, {"option_1": "二"}, sources={"option_1": seen["option_1"]})
    assert response.status_code == 409
    assert translations(question) == {}
    assert edit(client, contest, question, latest, {"option_1": "第二"}).status_code == 200
    assert translations(question)["zh-TW"]["option_1"] == "第二"


def test_batch_saves_once_protects_manual_updates_and_rejects_conflicts(setup):
    client, contest, question, teacher, student = setup
    with patch(UPSTREAM, side_effect=translated_mock) as ai:
        response = batch(client, contest)
        assert response.status_code == 202, response.data
        sent_fields, context = ai.call_args.args[-2:]
        assert set(sent_fields) == {"prompt", "group_stem", "option_0", "option_1"}
        assert context == {}
        assert translations(question)["zh-TW"]["option_1"] == "譯 Two"
        batch(client, contest)
        assert ai.call_count == 1

        initial = response.data["questions"][0]["versions"][0]
        response = edit(client, contest, question, initial, {"option_1": "二"})
        assert response.status_code == 200
        assert edit(client, contest, question, initial, {"option_1": "舊內容"}).status_code == 409

        question.options = ["One", "Second"]
        question.save()
        assert translations(question) == {}
        state = client.get(url(contest)).data["questions"][0]["versions"][0]
        assert state["stale_fields"] == ["option_1"]
        assert ai.call_count == 1
        update = batch(client, contest).data["questions"][0]["versions"][0]
        assert ai.call_args.args[-2] == {"option_1": "Second"}
        assert update["fields"]["option_1"] == "二"
        assert update["suggestions"] == {"option_1": "譯 Second"}
        batch(client, contest)
        assert ai.call_count == 2
        assert edit(client, contest, question, update, update["suggestions"]).status_code == 200
        assert translations(question)["zh-TW"]["option_1"] == "譯 Second"

    client.force_authenticate(student)
    assert client.get(url(contest)).status_code == 403
    assert batch(client, contest).status_code == 403
    prefix = f"/api/v1/contests/{contest.pk}/"
    blocked = client.get(prefix + "exam-paper/")
    assert blocked.status_code == 400 and "questions" not in blocked.data
    assert client.get(prefix + "exam-questions/").status_code == 403
    contest.start_time = timezone.now() - timedelta(hours=1)
    contest.save()
    ContestParticipant.objects.create(contest=contest, user=student, started_at=timezone.now(), exam_status="in_progress")
    result = client.get(prefix + "exam-questions/")
    assert result.status_code == 200
    data = result.data[0]
    assert data["translations"]["zh-TW"]["option_1"] == "譯 Second"
    assert "explanation" not in data and "correct_answer" not in data
    client.force_authenticate(teacher)
    # Teachers can still correct translations once the exam is running.
    assert batch(client, contest).status_code == 202
    assert edit(client, contest, question, client.get(url(contest)).data["questions"][0]["versions"][0],
                {"option_1": "第二"}).status_code == 200
    client.force_authenticate(student)
    assert client.get(prefix + "exam-questions/").data[0]["translations"]["zh-TW"]["option_1"] == "第二"


def test_old_request_does_not_apply_to_updated_source(setup):
    client, contest, question, _, _ = setup

    def edit_during_translation(*args):
        ExamQuestion.objects.filter(pk=question.pk).update(prompt="A different problem")
        return translated_mock(*args)

    with patch(UPSTREAM, side_effect=edit_during_translation):
        assert batch(client, contest).data["questions"][0]["versions"][0]["status"] == "failed"
    assert not translations(question)
    with patch(UPSTREAM, side_effect=translated_mock):
        assert batch(client, contest).status_code == 202
    assert translations(question)["zh-TW"]["prompt"] == "譯 A different problem"


def test_batch_bound_coding_problem_does_not_copy_judge_fields(setup):
    client, _, _, teacher, student = setup
    contest = create_contest_in_classroom(owner=teacher, students=[student], contest_type="coding", name="Lab")
    asset = QuestionAsset.objects.create(owner=teacher, title="Hello", asset_type="coding", payload={
        "description": "Read A", "input_description": "Input A", "output_description": "Print A",
        "difficulty": "easy",
    })
    problem = CodingProblem.objects.create(question_asset=asset, slug="hello", created_by=teacher)
    binding = bind_problem_to_contest(contest, problem)
    with patch(UPSTREAM, side_effect=translated_mock):
        assert batch(client, contest).status_code == 202
    path = f"/api/v1/contests/{contest.pk}/problems/{binding.pk}/"
    read = client.get(path)
    assert read.status_code == 200
    assert read.data["translations"]["zh-TW"] == {
        "title": "譯 Hello", "description": "譯 Read A", "input_description": "譯 Input A", "output_description": "譯 Print A",
    }
    client.force_authenticate(student)
    assert client.get(path).status_code == 403


def test_resubmitting_active_batch_does_not_dispatch_duplicate_jobs(setup):
    client, contest, *_ = setup
    with patch("apps.contests.tasks.translate_question.delay") as delay:
        batch(client, contest)
        batch(client, contest)
        assert delay.call_count == 1
    assert ContestQuestionTranslation.objects.get().status == "queued"


def test_cosmetic_changes_and_code():
    norm = question_translations.normalized
    assert norm("**One**\r\nTwo") == norm("One\nTwo")
    assert norm("`**a**`") != norm("`a`")


def test_ai_failure_marks_version_failed_and_keeps_students_on_original(setup):
    client, contest, question, _, _ = setup
    with patch(UPSTREAM, side_effect=RuntimeError("provider down")):
        version = batch(client, contest).data["questions"][0]["versions"][0]
    assert version["status"] == "failed"
    assert translations(question) == {}


def test_only_supported_languages_are_accepted(setup):
    client, contest, *_ = setup
    assert batch(client, contest, target_languages=["vi"]).status_code == 400
    assert set(question_translations.LANGUAGES) == {"zh-TW", "en", "ja", "ko"}


def test_instruction_scope_is_separate_and_rejects_stale_edits(setup):
    client, contest, question, _, student = setup
    endpoint = url(contest) + "?scope=instructions"
    contest.description = "Welcome"
    contest.rules = "No phones"
    contest.save()
    with patch(UPSTREAM, side_effect=translated_mock) as translate:
        response = client.post(endpoint, {"target_languages": ["zh-TW"]}, format="json")
        assert response.status_code == 202
        translate.assert_called_once()
    assert translations(question) == {}
    assert question_translations.instruction_data(contest)["translations"]["zh-TW"]["rules"] == "譯 No phones"
    item, = client.get(endpoint).data["questions"]
    assert item["fields"] == {"description": "Welcome", "rules": "No phones"}
    change = {
        "question_id": str(contest.pk), "language": "zh-TW", "revision": item["versions"][0]["revision"],
        "fields": {"rules": "請勿使用手機"}, "sources": {"rules": "No phones"},
    }
    assert client.patch(endpoint, change, format="json").status_code == 200
    assert question_translations.instruction_data(contest)["translations"]["zh-TW"]["rules"] == "請勿使用手機"
    contest.rules = "Phones permitted"
    contest.save()
    assert client.patch(endpoint, change, format="json").status_code == 409
    assert question_translations.instruction_data(contest)["translations"] == {}
    with patch(UPSTREAM, side_effect=translated_mock) as translate:
        client.post(endpoint, {"target_languages": ["zh-TW"]}, format="json")
        assert translate.call_args.args[3] == {"rules": "Phones permitted"}
    version = client.get(endpoint).data["questions"][0]["versions"][0]
    assert version["fields"]["rules"] == "請勿使用手機"
    assert version["suggestions"]["rules"] == "譯 Phones permitted"
    client.force_authenticate(student)
    assert client.get(endpoint).status_code == 403
    assert client.post(endpoint, {"target_languages": ["ja"]}, format="json").status_code == 403


def test_empty_instructions_do_not_translate_questions(setup):
    client, contest, *_ = setup
    contest.description = contest.rules = ""
    contest.save()
    with patch(UPSTREAM) as translate:
        response = client.post(url(contest) + "?scope=instructions", {"target_languages": ["ja"]}, format="json")
        assert response.data["questions"] == []
        translate.assert_not_called()
    assert client.post(url(contest) + "?scope=typo", {"target_languages": ["ja"]}, format="json").status_code == 400
