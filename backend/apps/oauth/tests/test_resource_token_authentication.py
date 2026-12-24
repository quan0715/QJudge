import json
import os
import subprocess
import sys
from datetime import UTC, datetime, timedelta

import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from django.test import override_settings
from django.utils import timezone
from oauth2_provider.models import AccessToken as OAuthAccessToken
from oauth2_provider.models import Application
from rest_framework import exceptions
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken

from apps.classrooms.models import Classroom, ClassroomMember
from apps.contests.models import ContestParticipant, ExamStatus
from apps.contests.tests.classroom_candidates import create_contest_in_classroom
from apps.oauth.authentication import ResourceTokenAuthentication
from apps.oauth.resource_tokens import issue_resource_token
from apps.users.models import User

pytestmark = pytest.mark.django_db


@pytest.fixture
def api_client():
    return APIClient()


@pytest.fixture
def signing_key_file(tmp_path):
    private_key = Ed25519PrivateKey.generate()
    path = tmp_path / "ai-oauth-private.pem"
    path.write_bytes(
        private_key.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.PKCS8,
            encryption_algorithm=serialization.NoEncryption(),
        )
    )
    with override_settings(
        OAUTH_ISSUER_URL="https://issuer.test",
        AI_OAUTH_SIGNING_PRIVATE_KEY_FILE=path,
    ):
        yield private_key


@pytest.fixture
def teacher():
    return User.objects.create_user(
        username="resource-auth-teacher",
        email="resource-auth-teacher@example.com",
        password="test-password",
        role="teacher",
    )


def test_mcp_resource_token_authenticates_as_original_user(
    api_client, teacher, signing_key_file
):
    token = issue_resource_token(teacher, "qjudge-mcp", frozenset({"mcp"}))

    response = api_client.get(
        "/api/v1/users/me",
        HTTP_AUTHORIZATION=f"Bearer {token}",
    )

    assert response.status_code == 200
    assert response.json()["data"]["id"] == teacher.pk


def test_non_resource_jwt_falls_through_to_existing_authentication(
    rf, teacher, signing_key_file
):
    token = str(AccessToken.for_user(teacher))
    request = rf.get(
        "/api/v1/users/me",
        HTTP_AUTHORIZATION=f"Bearer {token}",
    )

    assert ResourceTokenAuthentication().authenticate(request) is None


def test_invalid_signed_resource_token_is_rejected(
    api_client, teacher, signing_key_file
):
    token = issue_resource_token(teacher, "ai-service", frozenset({"ai:chat"}))

    response = api_client.get(
        "/api/v1/users/me",
        HTTP_AUTHORIZATION=f"Bearer {token}",
    )

    assert response.status_code == 401


def test_unknown_resource_token_subject_is_rejected(
    rf, signing_key_file, django_assert_num_queries
):
    now = datetime.now(UTC)
    payload = {
        "iss": "https://issuer.test",
        "sub": "99999999",
        "aud": "qjudge-mcp",
        "scope": "mcp",
        "iat": now,
        "nbf": now,
        "exp": now + timedelta(minutes=5),
        "jti": "44e75e22-80a1-4554-a177-c74a179e788c",
    }
    token = jwt.encode(
        payload,
        signing_key_file,
        algorithm="EdDSA",
        headers={"kid": "qjudge-ai-ed25519-v1"},
    )
    request = rf.get(
        "/api/v1/users/me",
        HTTP_AUTHORIZATION=f"Bearer {token}",
    )

    with django_assert_num_queries(1):
        with pytest.raises(exceptions.AuthenticationFailed) as raised:
            ResourceTokenAuthentication().authenticate(request)

    assert str(raised.value.detail) == "Invalid resource token subject"


def _opaque_token(user):
    application = Application.objects.create(
        name="External MCP client",
        client_type=Application.CLIENT_PUBLIC,
        authorization_grant_type=Application.GRANT_AUTHORIZATION_CODE,
        redirect_uris="https://client.test/callback",
    )
    return OAuthAccessToken.objects.create(
        user=user,
        application=application,
        token=f"opaque-{user.pk}",
        expires=timezone.now() + timedelta(hours=1),
        scope="mcp",
    ).token


def _signed_token(user):
    return issue_resource_token(user, "qjudge-mcp", frozenset({"mcp"}))


def _make_assistant(user, teacher):
    classroom = Classroom.objects.create(name="Assisted class", owner=teacher, invite_code="MCPTA")
    return ClassroomMember.objects.create(classroom=classroom, user=user, role="ta")


@pytest.mark.parametrize("make_token", [_opaque_token, _signed_token])
def test_students_can_use_mcp_only_while_they_assist_a_classroom(
    api_client, teacher, signing_key_file, make_token
):
    student = User.objects.create_user(
        username="mcp-student", email="mcp-student@example.com", password="x", role="student"
    )
    classroom = Classroom.objects.create(name="Own class", owner=teacher, invite_code="MCPOWN")
    ClassroomMember.objects.create(classroom=classroom, user=student, role="student")
    token = make_token(student)

    def get():
        return api_client.get("/api/v1/users/me", HTTP_AUTHORIZATION=f"Bearer {token}")

    refused = get()
    assert refused.status_code == 403
    assert "mcp_teaching_staff_only" in refused.content.decode().lower()

    assistant = _make_assistant(student, teacher)
    assert get().status_code == 200

    assistant.delete()
    assert get().status_code == 403


@pytest.fixture
def running_exam(teacher):
    """An exam taken by a student who assists in another classroom."""
    student = User.objects.create_user(
        username="mcp-exam-student",
        email="mcp-exam-student@example.com",
        password="test-password",
        role="student",
    )
    _make_assistant(student, teacher)
    now = timezone.now()
    contest = create_contest_in_classroom(
        owner=teacher,
        students=[student],
        name="Running exam",
        contest_type="coding",
        status="published",
        start_time=now - timedelta(hours=1),
        end_time=now + timedelta(hours=1),
    )
    attempt = ContestParticipant.objects.create(
        contest=contest, user=student, started_at=now, exam_status=ExamStatus.IN_PROGRESS
    )
    return contest, attempt


@pytest.mark.parametrize("make_token", [_opaque_token, _signed_token])
@pytest.mark.parametrize(
    "exam_status", [ExamStatus.IN_PROGRESS, ExamStatus.PAUSED, ExamStatus.LOCKED]
)
def test_mcp_tokens_are_refused_while_an_assistant_sits_an_exam(
    api_client, running_exam, signing_key_file, make_token, exam_status
):
    contest, attempt = running_exam
    token = make_token(attempt.user)
    attempt.exam_status = exam_status
    attempt.save()

    for path in ("/api/v1/users/me", f"/api/v1/contests/{contest.pk}/problems/"):
        response = api_client.get(path, HTTP_AUTHORIZATION=f"Bearer {token}")
        assert response.status_code == 403
        assert "mcp_blocked_during_exam" in response.content.decode().lower()


@pytest.mark.parametrize("make_token", [_opaque_token, _signed_token])
def test_mcp_tokens_work_again_after_submission(
    api_client, running_exam, signing_key_file, make_token
):
    _contest, attempt = running_exam
    token = make_token(attempt.user)
    attempt.exam_status = ExamStatus.SUBMITTED
    attempt.save()

    response = api_client.get("/api/v1/users/me", HTTP_AUTHORIZATION=f"Bearer {token}")

    assert response.status_code == 200


def test_staff_test_run_does_not_block_the_teachers_mcp_token(
    api_client, running_exam, teacher, signing_key_file
):
    contest, _attempt = running_exam
    ContestParticipant.objects.create(
        contest=contest,
        user=teacher,
        started_at=timezone.now(),
        exam_status=ExamStatus.IN_PROGRESS,
    )

    response = api_client.get(
        "/api/v1/users/me", HTTP_AUTHORIZATION=f"Bearer {_opaque_token(teacher)}"
    )

    assert response.status_code == 200


def test_development_settings_authenticate_resource_tokens_first(settings):
    environment = os.environ.copy()
    environment["DJANGO_SETTINGS_MODULE"] = "config.settings.dev"
    result = subprocess.run(
        [
            sys.executable,
            "-c",
            (
                "import json; from django.conf import settings; "
                "print(json.dumps(settings.REST_FRAMEWORK"
                "['DEFAULT_AUTHENTICATION_CLASSES']))"
            ),
        ],
        cwd=settings.BASE_DIR,
        env=environment,
        check=True,
        capture_output=True,
        text=True,
    )

    authentication_classes = json.loads(result.stdout)
    assert authentication_classes[0] == (
        "apps.oauth.authentication.ResourceTokenAuthentication"
    )
