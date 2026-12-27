from io import BytesIO
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import unquote

import pytest

from apps.contests.services import export_service as service


@pytest.mark.parametrize("value, expected", [
    (None, 1), ("", 1), ("bad", 1), ("nan", 1), ("-inf", 1), ("inf", 1),
    ("0", 0.5), ("1.5", 1.5), ("3", 2),
])
def test_scale_normalization(value, expected):
    assert service.parse_scale(value) == expected


def assert_attachment(response, filename, body, mime="application/pdf"):
    header = response["Content-Disposition"]
    assert header.isascii()
    assert unquote(header) == f"attachment; filename*=utf-8''{filename}"
    assert response.content == body
    assert response["Content-Type"] == mime


@pytest.mark.parametrize("name, kind, suffix", [
    ("PDFRenderer", "pdf", "pdf"),
    ("MarkdownRenderer", "markdown", "md"),
])
def test_contest_download(name, kind, suffix):
    contest = SimpleNamespace(id=17, name="期末 / A")
    with patch.object(service, name) as renderer:
        renderer.return_value.export.return_value = "題目" if kind == "markdown" else BytesIO(b"pdf")
        response = service.build_contest_download_response(contest, kind, "zh-TW", 1, "normal")
    filename = f"contest_17_期末 _ A.{suffix}"
    if kind == "markdown":
        assert_attachment(response, filename, "題目".encode(), "text/markdown; charset=utf-8")
    else:
        assert_attachment(response, filename, b"pdf")
        assert response["Cache-Control"] == "private, no-store"


def test_paper_and_report_names():
    contest = SimpleNamespace(id=17, name="期末", contest_type="paper_exam")
    with patch.object(service, "PaperExamSheetRenderer") as renderer:
        renderer.return_value.export.return_value = BytesIO(b"paper")
        sheet = service.build_paper_exam_sheet_response(contest, mode="answer")
    assert_attachment(sheet, "exam_17_期末_answer_sheet.pdf", b"paper")

    user = SimpleNamespace(username="王同學")
    with patch.object(service, "render_student_report_pdf", return_value=b"report") as render:
        report = service.build_student_report_response(contest, user, "zh-TW", 1)
    render.assert_called_once_with(contest, user, "zh-TW", 1, include_grading=True, staff_copy=False)
    assert_attachment(report, "report_17_期末_王同學.pdf", b"report")


def test_csv_keeps_a_single_bom_and_ascii_fallback():
    csv = service.csv_download_response("results.csv")
    csv.write("欄位\n")
    csv.write("資料\n")
    assert csv["Content-Disposition"] == 'attachment; filename="results.csv"'
    assert csv.content == "\ufeff欄位\n資料\n".encode()
