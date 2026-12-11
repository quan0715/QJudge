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
        exam_status='in_progress', left_at=None, submit_reason='',
        user=SimpleNamespace(email='one@example.test', username='one', profile=None),
        contest=SimpleNamespace(pk=3, name='期中考 <test>', report_includes_grading=False,
                                can_download_my_report=True, contest_type='paper_exam'),
    )


@pytest.mark.parametrize('enabled', [True, False])
def test_only_first_transition_schedules_after_commit(attempt, settings, enabled):
    if not enabled:
        settings.EMAIL_MODE = 'disabled'
    callbacks = []
    with patch('apps.contests.services.exam_submission.clear_active_session'), \
         patch('apps.contests.services.exam_submission.clear_exam_allowed_jti'), \
         patch('apps.contests.services.integrity_upload_grants.prepare_upload_grant'), \
         patch('django.db.transaction.on_commit', side_effect=lambda fn, **kw: callbacks.append(fn)), \
         patch('apps.contests.tasks.deliver_submission_email.delay', side_effect=OSError) as send:
        finalize_submission(attempt, submit_reason='Submitted')
        finalize_submission(attempt, submit_reason='Repeated')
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
    assert msg.recipients() == ['one@example.test']
    assert '期中考 <test>' in msg.body
    assert '期中考 &lt;test&gt;' in msg.alternatives[0].content
    assert '/classrooms/1/contest/3' in msg.alternatives[0].content
    assert msg.alternatives[0].mimetype == 'text/html'
    assert len(msg.attachments) == 1
    assert msg.attachments[0].mimetype == 'application/pdf'
    assert msg.attachments[0].content == b'%PDF-example'
