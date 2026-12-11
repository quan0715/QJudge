"""One personal report per committed submission, never a roster broadcast."""
import logging

from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.db import transaction
from django.template.loader import render_to_string
from django.utils import timezone
from django.utils.crypto import salted_hmac

from apps.classrooms.permissions import get_user_role_in_classroom
from apps.core.services.mail import mail_enabled

from ..models import ContestParticipant, ExamStatus
from .email_notifications import contest_url
from .participation import get_contest_classroom

logger = logging.getLogger(__name__)


def _recipient_hash(email):
    return salted_hmac('submission-receipt', email, algorithm='sha256').hexdigest()


def queue_submission_email(participant):
    if not mail_enabled():
        return

    participant_id = participant.pk
    attempt_id = str(participant.integrity_attempt_id)

    def enqueue():
        try:
            from ..tasks import deliver_submission_email

            email = participant.user.email
            if email:
                deliver_submission_email.delay(participant_id, attempt_id, _recipient_hash(email))
        except Exception:
            logger.error('submission_email_enqueue_failed participant_id=%s', participant_id)

    transaction.on_commit(enqueue)


def build_receipt(participant, pdf):
    name = ' '.join(participant.contest.name.splitlines()).strip() or '未命名考試'
    context = {
        'exam': name,
        'submitted': timezone.localtime(participant.left_at).strftime('%Y/%m/%d %H:%M (UTC%z)'),
        'url': contest_url(participant.contest),
    }
    message = EmailMultiAlternatives(
        subject=f'[QJudge Edu] 已交卷｜{name}',
        body=render_to_string('emails/submission.txt', context),
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[participant.user.email],
    )
    message.attach_alternative(render_to_string('emails/submission.html', context), 'text/html')
    message.attach('QJudge-作答副本.pdf', pdf, 'application/pdf')
    return message


def send_submission_email(participant_id, attempt_id, recipient_hash):
    from .export_service import render_student_report_pdf

    attempts = ContestParticipant.objects.filter(
        pk=participant_id, integrity_attempt_id=attempt_id, exam_status=ExamStatus.SUBMITTED,
        user__is_active=True, left_at__isnull=False,
    )
    participant = attempts.select_related('contest', 'user__profile').first()
    if not participant:
        return
    user, contest = participant.user, participant.contest
    if not user.email or _recipient_hash(user.email) != recipient_hash or not contest.can_download_my_report:
        return
    classroom = get_contest_classroom(contest)
    if not classroom or get_user_role_in_classroom(user, classroom) != 'member':
        return
    allowlist = getattr(settings, 'STAGING_MAIL_ALLOWLIST', None)
    if allowlist is not None and user.email.lower() not in allowlist:
        return

    language = getattr(getattr(user, 'profile', None), 'preferred_language', 'zh-TW')
    pdf = render_student_report_pdf(
        contest, user, language, 1.0, include_grading=contest.report_includes_grading, include_answer_key=False,
    )
    # A teacher may reopen/reset an attempt while the PDF is rendering.
    if attempts.filter(user__email=user.email).exists():
        build_receipt(participant, pdf).send(fail_silently=False)
