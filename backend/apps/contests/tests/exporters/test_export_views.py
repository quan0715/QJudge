from types import SimpleNamespace
from unittest.mock import Mock, patch

import pytest
from rest_framework.exceptions import APIException, ValidationError

from apps.contests.services.export_service import ExportValidationError
from apps.contests.views import contest_reports as files
from apps.contests.views import exam_question as papers


def test_file_defaults_and_validation_error():
    view = Mock()
    request = SimpleNamespace(query_params={})
    with patch.object(files, "build_contest_download_response", side_effect=ExportValidationError("private")) as build:
        result = files.ContestReportsMixin.download(view, request)
    build.assert_called_once_with(
        contest=view.get_object.return_value, file_format="markdown", layout="normal",
        question_language=None, language="zh-TW", scale=1,
    )
    assert result.status_code == 400
    assert result.data == {"error": "Export validation failed"}


def test_file_render_failure():
    with patch.object(files, "build_contest_download_response", side_effect=RuntimeError("private")):
        result = files.ContestReportsMixin.download(Mock(), SimpleNamespace(query_params={}))
    assert result.status_code == 500
    assert result.data == {"error": "Failed to generate file"}


@pytest.mark.parametrize("error, expected, code", [
    (ExportValidationError("private"), ValidationError, 400),
    (RuntimeError("private"), APIException, 500),
])
def test_paper_keeps_permissions_and_drf_errors(error, expected, code):
    view = Mock()
    request = SimpleNamespace(query_params={"scale": "9", "language": "ja", "include_answer_area": "TRUE"})
    with patch.object(papers, "build_paper_exam_sheet_response", side_effect=error) as build:
        with pytest.raises(expected) as caught:
            papers.ContestExamQuestionViewSet.export_paper(view, request)
    assert caught.value.status_code == code
    assert "private" not in str(caught.value)
    view._ensure_admin_permission.assert_called_once_with(view._get_contest.return_value)
    build.assert_called_once_with(
        contest=view._get_contest.return_value, mode="question", include_answer_area=True, language="ja", scale=2,
    )


@pytest.mark.parametrize("staff", [True, False])
def test_report_never_uses_query_for_grading_or_teacher_copy(staff):
    contest = SimpleNamespace(report_includes_grading=False)
    request = SimpleNamespace(query_params={"staff_copy": "true", "include_grading": "true", "scale": "nan"})
    with patch.object(files, "build_student_report_response", side_effect=RuntimeError("private")) as build:
        response = files.ContestReportsMixin._download_report(request, contest, "student", staff_copy=staff)
    build.assert_called_once_with(
        contest=contest, user="student", language="zh-TW", scale=1, include_grading=staff, staff_copy=staff,
    )
    assert response.status_code == 500
    assert response.data == {"error": "Failed to generate report"}
