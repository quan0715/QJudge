"""One personal report per committed submission, never a roster broadcast."""
import logging
from email.mime.image import MIMEImage
from email.mime.multipart import MIMEMultipart
from email.utils import make_msgid
from pathlib import Path

from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.db import transaction
from django.db.models import Exists, OuterRef, Q
from django.template.loader import render_to_string
from django.utils import timezone
from django.utils.crypto import salted_hmac

from apps.classrooms.permissions import get_user_role_in_classroom
from apps.core.services.mail import mail_enabled

from ..models import ContestParticipant, ExamStatus
from .email_notifications import contest_url, exam_subject
from .participation import get_contest_classroom

logger = logging.getLogger(__name__)


def _recipient_hash(email):
    return salted_hmac('submission-receipt', email, algorithm='sha256').hexdigest()


def pending_recipient_hash(participant):
    """Persist with the transition, so rollback cannot leave a queued report."""
    if mail_enabled() and participant.user.email:
        return _recipient_hash(participant.user.email)
    return None


def dispatch_coding_reports():
    """Called by the single reconciler. Only pending, committed hand-ins are eligible."""
    if not mail_enabled():
        return
    from apps.submissions.models import Submission
    from ..tasks import deliver_submission_email

    unfinished = Submission.objects.filter(
        contest_id=OuterRef("contest_id"), user_id=OuterRef("user_id"),
        status__in=Submission.UNFINISHED_STATUSES,
    )
    ready = ContestParticipant.objects.filter(
        Q(contest__individual_duration_minutes__isnull=False) | Q(contest__results_published=True),
        ~Exists(unfinished),
        contest__contest_type="coding", contest__status="published",
        exam_status=ExamStatus.SUBMITTED, pending_report_hash__isnull=False, left_at__isnull=False,
    ).order_by("pk").values_list("pk", "integrity_attempt_id", "pending_report_hash")
    for pk, attempt_id, digest in ready:
        try:
            deliver_submission_email.delay(pk, str(attempt_id), digest)
        except Exception:
            # Leave pending for the next sweep. Avoid blocking deadlines for a whole roster.
            logger.error("coding_report_enqueue_failed participant_id=%s", pk)
            break
        ContestParticipant.objects.filter(
            pk=pk, integrity_attempt_id=attempt_id, pending_report_hash=digest,
        ).update(pending_report_hash=None)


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


# 4x PNG export of frontend/public/brand/qjudge-edu-logo-light.svg for mail clients.
_LOGO = Path(__file__).resolve().parents[1] / 'static/emails/qjudge-edu.png'


class SubmissionReceipt(EmailMultiAlternatives):
    """Keep the inline wordmark with the HTML alternative, outside the PDF attachment."""

    def _create_mime_attachment(self, content, mimetype):
        part = super()._create_mime_attachment(content, mimetype)
        if mimetype != 'text/html':
            return part
        related = MIMEMultipart('related')
        related.attach(part)
        logo = MIMEImage(_LOGO.read_bytes(), _subtype='png')
        logo['Content-ID'] = self.logo_id
        logo['Content-Disposition'] = 'inline'
        related.attach(logo)
        return related


def build_receipt(participant, pdf):
    name = ' '.join(participant.contest.name.splitlines()).strip() or '未命名考試'
    logo_id = make_msgid(domain='edu.q-judge.com')
    coding = participant.contest.contest_type == "coding"
    document = "作答報告" if coding else "作答副本"
    context = {
        "document": document,
        "link_text": "查看成績報告" if coding else "查看作答紀錄",
        'logo_cid': logo_id[1:-1],
        'exam': name,
        'subject': exam_subject(name, '作答報告' if coding else '已交卷'),
        'submitted': timezone.localtime(participant.left_at).strftime('%Y/%m/%d %H:%M'),
        'url': contest_url(participant.contest) + ('/report' if coding else ''),
    }
    message = SubmissionReceipt(
        subject=context['subject'],
        body=render_to_string('emails/submission.txt', context),
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[participant.user.email],
    )
    message.logo_id = logo_id
    message.attach_alternative(render_to_string('emails/submission.html', context), 'text/html')
    message.attach(f'QJudge-{document}.pdf', pdf, 'application/pdf')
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

    if contest.contest_type == "coding":
        # A historical attempt or a removed assignment must not confer report access.
        attempts = attempts.filter(contest__status="published")
        if not contest.individual_duration_minutes:
            attempts = attempts.filter(contest__results_published=True)
        if not contest.report_includes_grading or not attempts.exists():
            return
        if contest.restrict_students and not contest.assigned_students.filter(pk=user.pk).exists():
            return

    language = getattr(getattr(user, 'profile', None), 'preferred_language', 'zh-TW')
    pdf = render_student_report_pdf(
        contest, user, language, 1.0, include_grading=contest.report_includes_grading, staff_copy=False,
    )
    # A teacher may reopen/reset an attempt while the PDF is rendering.
    if not attempts.filter(user__email=user.email).exists():
        return
    if contest.contest_type == "coding":
        contest.refresh_from_db(fields=["restrict_students"])
        if get_user_role_in_classroom(user, classroom) != "member":
            return
        if contest.restrict_students and not contest.assigned_students.filter(pk=user.pk).exists():
            return
    build_receipt(participant, pdf).send(fail_silently=False)
