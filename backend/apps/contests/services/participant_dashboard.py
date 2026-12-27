"""Assemble the participant dashboard."""
from __future__ import annotations

from typing import Any

from apps.contests.models import (
    Contest,
    ContestActivity,
    ContestParticipant,
    ExamEvent,
    ExamStatus,
)
from apps.contests.services.attendance import build_participant_attendance_summary
from apps.contests.services.participant_state import can_grant_retake, can_reopen_exam

from .participant_scores import _build_paper_exam_report, _build_coding_report
from .participant_incidents import _serialize_event_feed, build_event_feed


__all__ = [
    "TIMELINE_LIMIT",
    "build_event_feed",
    "build_participant_dashboard",
]


def _serialize_participant(
    participant: ContestParticipant,
    live_snapshot: dict[str, Any] | None = None,
) -> dict[str, Any]:
    profile = getattr(participant.user, "profile", None)
    from apps.contests.services.integrity_presence import get_last_checkpoint
    from apps.contests.services.live_monitoring_presence import (
        live_monitoring_status,
        target_for_user,
    )

    checkpoint = get_last_checkpoint(participant.contest_id, participant.user_id)
    live_status = live_monitoring_status(live_snapshot)
    target = target_for_user(live_snapshot, participant.user_id)
    live_sources = (
        [
            source for source in target.get("sources", [])
            if source in ("screen_share", "webcam")
        ]
        if live_status == "available" and isinstance(target, dict)
        else []
    )
    live_monitoring_online = live_status == "available" and bool(live_sources)
    return {
        "user_id": participant.user_id,
        "username": participant.user.username,
        "display_name": getattr(profile, "display_name", "") or "",
        "account_role": getattr(participant.user, "role", "student"),
        "auth_provider": getattr(participant.user, "auth_provider", "email"),
        "email": getattr(participant.user, "email", ""),
        "joined_at": participant.joined_at.isoformat()
        if participant.joined_at
        else None,
        "started_at": participant.started_at.isoformat()
        if participant.started_at
        else None,
        "left_at": participant.left_at.isoformat() if participant.left_at else None,
        "locked_at": participant.locked_at.isoformat()
        if participant.locked_at
        else None,
        "lock_reason": participant.lock_reason,
        "violation_count": participant.violation_count,
        "submit_reason": participant.submit_reason,
        "exam_status": participant.exam_status,
        "connection_status": "live"
        if live_monitoring_online
        else ("online" if checkpoint else "offline"),
        "last_checkpoint_at": checkpoint,
        "live_monitoring_online": live_monitoring_online,
        "live_monitoring_sources": live_sources,
        "live_monitoring_status": live_status,
    }


TIMELINE_LIMIT = 500


def _serialize_timeline(
    contest: Contest, participant: ContestParticipant
) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []

    exam_events = (
        ExamEvent.objects.filter(
            contest=contest,
            user_id=participant.user_id,
        )
        .exclude(event_type="health_snapshot")
        .order_by("-created_at")[:TIMELINE_LIMIT]
    )
    for event in exam_events:
        items.append(
            {
                "id": f"exam-{event.id}",
                "source": "exam_event",
                "event_type": event.event_type,
                "timestamp": event.created_at.isoformat(),
                "message": "",
                "metadata": event.metadata or {},
            }
        )

    activities = ContestActivity.objects.filter(
        contest=contest,
        user_id=participant.user_id,
    ).order_by("-created_at")[:TIMELINE_LIMIT]
    for activity in activities:
        items.append(
            {
                "id": f"activity-{activity.id}",
                "source": "activity",
                "event_type": activity.action_type,
                "timestamp": activity.created_at.isoformat(),
                "message": activity.details or "",
                "metadata": {},
            }
        )

    items.sort(key=lambda item: item["timestamp"] or "", reverse=True)
    return items


def build_participant_dashboard(
    contest: Contest,
    participant: ContestParticipant,
    *,
    live_snapshot: dict[str, Any] | None = None,
) -> dict[str, Any]:
    if live_snapshot is None:
        from apps.contests.services.live_monitoring_presence import (
            current_live_run,
            empty_live_snapshot,
            get_live_snapshot,
        )

        run = current_live_run(contest)
        live_snapshot = (
            get_live_snapshot(contest, run)
            if run is not None
            else empty_live_snapshot(status="unavailable")
        )
    timeline = _serialize_timeline(contest, participant)
    actions = {
        "can_download_report": True,
        "can_edit_status": True,
        "can_unlock": participant.exam_status == ExamStatus.LOCKED,
        "can_reopen_exam": can_reopen_exam(contest, participant),
        "retake_attempt_id": str(participant.integrity_attempt_id)
        if can_grant_retake(contest, participant) else None,
        "can_view_evidence": contest.contest_type == "paper_exam",
        "can_open_grading": contest.contest_type == "paper_exam",
    }

    event_feed = _serialize_event_feed(contest, participant)

    payload = {
        "contest_type": contest.contest_type,
        "participant": _serialize_participant(participant, live_snapshot),
        "timeline": timeline,
        "event_feed": event_feed,
        "actions": actions,
        "overview": {},
        "report": {},
        "attendance": build_participant_attendance_summary(contest, participant),
    }

    if contest.contest_type == "paper_exam":
        overview, report = _build_paper_exam_report(contest, participant)
        payload["overview"] = overview
        payload["report"] = report
    else:
        overview, report = _build_coding_report(contest, participant)
        payload["overview"] = overview
        payload["report"] = report

    return payload
