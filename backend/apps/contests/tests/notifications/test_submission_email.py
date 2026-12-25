"""Submission events and MIME output without external SMTP or a database."""
from types import SimpleNamespace
from unittest.mock import Mock, patch
from uuid import uuid4

import pytest
from django.core import mail
from django.utils import timezone

from apps.contests.services.exam_submission import finalize_submission


@pytest.fixture
def attempt(settings):
    settings.EMAIL_MODE = 'external'
    settings.FRONTEND_URL = 'https://edu.example.test'
    return SimpleNamespace(
        pk=7, contest_id=3, user_id=2, integrity_attempt_id=uuid4(), save=Mock(),
        exam_status='in_progress', started_at=timezone.now(), left_at=None, submit_reason='',
        user=SimpleNamespace(email='one@example.test', username='one', profile=None),
        contest=SimpleNamespace(pk=3, individual_duration_minutes=None, name='期中考 <test>', report_includes_grading=False,
                                can_download_my_report=True, contest_type='paper_exam', expand_question_numbers=False),
    )


@pytest.mark.parametrize('enabled', [True, False])
def test_only_first_transition_schedules_after_commit(attempt, settings, enabled):
    if not enabled:
        settings.EMAIL_MODE = 'disabled'
    callbacks = []
    with patch('apps.contests.services.exam_submission.capture_submission') as capture, \
         patch('apps.contests.services.exam_submission.clear_active_session'), \
         patch('apps.contests.services.exam_submission.clear_exam_allowed_jti'), \
         patch('apps.contests.services.integrity_upload_grants.prepare_upload_grant'), \
         patch('django.db.transaction.on_commit', side_effect=lambda fn, **kw: callbacks.append(fn)), \
         patch('apps.contests.tasks.deliver_submission_email.delay', side_effect=OSError) as send:
        finalize_submission(attempt, submit_reason='Submitted')
        finalize_submission(attempt, submit_reason='Repeated')
        capture.assert_called_once_with(attempt)
        assert len(callbacks) == int(enabled)
        send.assert_not_called()
        for callback in callbacks:
            callback()
        assert send.call_count == int(enabled)
        if enabled:
            assert attempt.user.email not in str(send.call_args)


def test_message_contains_one_private_pdf_and_escaped_html(attempt):
    from apps.contests.services.submission_email import build_receipt

    attempt.left_at = timezone.now()
    with patch('apps.contests.services.submission_email.contest_url',
               return_value='https://edu.example.test/classrooms/1/contest/3'):
        msg = build_receipt(attempt, b'%PDF-example')
    msg.send()
    assert len(mail.outbox) == 1
    assert msg.subject == '期中考 <test>已交卷'
    assert msg.recipients() == ['one@example.test']
    assert '期中考 <test>' in msg.body
    assert '期中考 &lt;test&gt;' in msg.alternatives[0].content
    assert '/classrooms/1/contest/3' in msg.alternatives[0].content
    assert msg.alternatives[0].mimetype == 'text/html'
    assert len(msg.attachments) == 1
    assert msg.attachments[0].mimetype == 'application/pdf'
    assert msg.attachments[0].content == b'%PDF-example'


def test_pdf_and_receipt_report_times_in_the_same_local_zone(attempt):
    from datetime import datetime, timezone as dt_timezone
    from apps.contests.exporters.renderers.paper_exam_report import PaperExamReportRenderer
    from apps.contests.services.submission_email import build_receipt

    attempt.left_at = datetime(2026, 12, 10, 18, 30, tzinfo=dt_timezone.utc)
    renderer = PaperExamReportRenderer(attempt.contest, attempt.user, include_grading=False)
    with timezone.override('Asia/Taipei'), \
         patch('django.utils.timezone.now', return_value=attempt.left_at), \
         patch.object(renderer, '_get_questions', return_value=[]), \
         patch.object(renderer, '_get_answers_map', return_value={}), \
         patch.object(renderer, '_get_scoring_context', return_value={}), \
         patch('apps.contests.services.submission_email.contest_url', return_value='https://edu.example.test'):
        assert '2026/12/11 02:30' in build_receipt(attempt, b'%PDF').body
        assert '2026/12/11 02:30' in renderer.render_html()


def test_logo_is_inline_in_html_and_pdf_is_the_only_download(attempt):
    from apps.contests.services.submission_email import build_receipt

    attempt.left_at = timezone.now()
    with patch('apps.contests.services.submission_email.contest_url', return_value='https://edu.example.test'):
        receipt = build_receipt(attempt, b'%PDF-example')
    mime = receipt.message()
    body, pdf = mime.get_payload()
    plain, related = body.get_payload()
    assert plain.get_content_type() == 'text/plain'
    assert related.get_content_type() == 'multipart/related'
    html, logo = related.get_payload()
    assert logo.get_content_type() == 'image/png'
    assert logo.get_content_disposition() == 'inline'
    assert logo.get_payload(decode=True).startswith(b'\x89PNG')
    assert f'cid:{logo["Content-ID"][1:-1]}' in html.get_payload(decode=True).decode()
    assert pdf.get_content_disposition() == 'attachment'
    assert pdf.get_payload(decode=True) == b'%PDF-example'


def test_fixed_coding_proof_excludes_grading_before_release(attempt):
    from apps.contests.exporters.renderers.student_report import StudentReportRenderer

    attempt.contest.contest_type = "coding"
    attempt.contest.registrations = Mock()
    submitted = timezone.now()
    attempt.contest.registrations.filter.return_value.values.return_value.first.return_value = {
        "started_at": None, "left_at": submitted,
    }
    proof = StudentReportRenderer(attempt.contest, attempt.user, include_grading=False)
    html = proof.render_html()
    assert "交卷證明" in html and timezone.localtime(submitted).strftime("%Y/%m/%d %H:%M") in html
    assert 'class="score-card"' not in html
    assert proof.export().read().startswith(b"%PDF")


def test_coding_message_links_to_the_personal_report_in_both_formats(attempt):
    from apps.contests.services.submission_email import build_receipt
    attempt.left_at = timezone.now()
    attempt.contest.contest_type = "coding"
    url = "https://edu.example.test/classrooms/1/contest/3"
    with patch("apps.contests.services.submission_email.contest_url", return_value=url):
        message = build_receipt(attempt, b"%PDF")
    assert message.attachments[0].filename == "QJudge-作答報告.pdf"
    assert url + "/report" in message.body
    assert f'href="{url}/report"' in message.alternatives[0].content
    assert message.recipients() == [attempt.user.email]


def test_coding_hand_in_defers_mail_and_pins_the_original_recipient(attempt):
    from apps.contests.services.submission_email import _recipient_hash
    attempt.contest.contest_type = "coding"
    with patch("apps.contests.services.exam_submission.clear_active_session"), \
         patch("apps.contests.services.exam_submission.clear_exam_allowed_jti"), \
         patch("apps.contests.services.integrity_upload_grants.prepare_upload_grant"), \
         patch("apps.contests.services.exam_submission.queue_submission_email") as immediate:
        finalize_submission(attempt, submit_reason="Submitted")
        assert attempt.pending_report_hash == _recipient_hash(attempt.user.email)
        assert "pending_report_hash" in attempt.save.call_args.kwargs["update_fields"]
        immediate.assert_not_called()
