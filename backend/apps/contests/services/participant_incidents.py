"""Project exam incidents for the timeline."""
from __future__ import annotations

from datetime import timedelta
from typing import Any

from apps.contests.integrity.registry import DEFINITIONS
from apps.contests.models import Contest, ContestActivity, ContestParticipant, ExamEvent
from apps.contests.services.integrity_evidence import evidence_statuses_for_events
from apps.contests.services.integrity_event_projection import (
    event_occurred_at,
    event_penalized,
    event_phase,
    event_priority,
    priority_category,
)


def _has_evidence(summary: dict[str, object]) -> bool:
    sources = summary.get("evidence_sources")
    if not isinstance(sources, dict):
        return False
    return any(
        source.get("status") == "available"
        for source in sources.values()
        if isinstance(source, dict)
    )


def _manager_visible_standalone(event: ExamEvent) -> bool:
    for definition in DEFINITIONS.values():
        signals = definition.signals
        if event.event_type not in signals.values():
            continue
        lifecycle = bool(signals.get("escalated") or signals.get("restored"))
        return not lifecycle
    return True


def _incident_family(event: ExamEvent) -> str:
    metadata = event.metadata if isinstance(event.metadata, dict) else {}
    integrity = metadata.get("integrity")
    if isinstance(integrity, dict):
        definition_id = integrity.get("definition_id")
        if isinstance(definition_id, str) and definition_id:
            return definition_id
    return event.event_type


def build_event_feed(
    *,
    user_id: int,
    user_name: str,
    exam_events: list[ExamEvent],
    activities: list[ContestActivity],
    evidence_by_event: dict[int, dict[str, object]],
) -> list[dict[str, Any]]:
    """Project one user's records into a chronological semantic incident feed."""
    incident_events: dict[str, list[ExamEvent]] = {}
    standalone_events: list[ExamEvent] = []
    for event in exam_events:
        if event.incident_id is None:
            standalone_events.append(event)
        else:
            incident_events.setdefault(str(event.incident_id), []).append(event)

    occurrences: list[dict[str, Any]] = []
    for incident_id, group in incident_events.items():
        ordered = sorted(group, key=lambda event: (event_occurred_at(event), event.id))
        escalated = [event for event in ordered if event_phase(event) == "escalated"]
        if not escalated:
            continue
        representative = escalated[-1]
        first_at = event_occurred_at(ordered[0])
        last_at = event_occurred_at(ordered[-1])
        phases = [event_phase(event) for event in ordered]
        status_value = (
            "restored"
            if "restored" in phases
            else "escalated"
            if "escalated" in phases
            else "active"
        )
        priority = min(event_priority(event) for event in ordered)
        evidence = evidence_by_event.get(representative.id, {})
        metadata = dict(representative.metadata or {})
        metadata.update(
            {
                "incident_id": incident_id,
                "incident_status": status_value,
                "transitions": [
                    {
                        "event_id": str(event.id),
                        "event_type": event.event_type,
                        "phase": event_phase(event),
                        "occurred_at": event_occurred_at(event).isoformat(),
                        "occurred_at_ms": int(
                            event_occurred_at(event).timestamp() * 1000
                        ),
                    }
                    for event in ordered
                ],
                "integrity_evidence_status": evidence.get(
                    "evidence_status", "unavailable"
                ),
                "integrity_evidence_sources": evidence.get("evidence_sources", {}),
            }
        )
        occurrences.append(
            {
                "incident_id": incident_id,
                "family": _incident_family(representative),
                "event_type": representative.event_type,
                "event_id": str(representative.id),
                "priority": priority,
                "penalized": any(event_penalized(event) for event in ordered),
                "first_at_value": first_at,
                "last_at_value": last_at,
                "has_evidence": _has_evidence(evidence),
                "summary": (representative.metadata or {}).get("reason", ""),
                "metadata": metadata,
            }
        )

    incidents: list[dict[str, Any]] = []
    episodes: list[list[dict[str, Any]]] = []
    for occurrence in sorted(
        occurrences,
        key=lambda item: (item["first_at_value"], item["incident_id"]),
    ):
        if not episodes:
            episodes.append([occurrence])
            continue
        previous = episodes[-1][-1]
        quiet_gap = occurrence["first_at_value"] - previous["last_at_value"]
        if occurrence["family"] == previous["family"] and quiet_gap <= timedelta(
            seconds=10
        ):
            episodes[-1].append(occurrence)
        else:
            episodes.append([occurrence])

    for episode in episodes:
        first = episode[0]
        representative = episode[-1]
        priority = min(item["priority"] for item in episode)
        metadata = dict(representative["metadata"])
        metadata["occurrences"] = [
            {
                "incident_id": item["incident_id"],
                "event_id": item["event_id"],
                "first_at": item["first_at_value"].isoformat(),
                "last_at": item["last_at_value"].isoformat(),
                "duration_ms": max(
                    0,
                    int(
                        (item["last_at_value"] - item["first_at_value"]).total_seconds()
                        * 1000
                    ),
                ),
                "has_evidence": item["has_evidence"],
                "transitions": item["metadata"].get("transitions", []),
            }
            for item in episode
        ]
        incidents.append(
            {
                "incident_key": (
                    f"incident:{first['incident_id']}"
                    if len(episode) == 1
                    else f"episode:{first['incident_id']}"
                ),
                "event_type": representative["event_type"],
                "event_id": representative["event_id"],
                "priority": priority,
                "category": priority_category(priority),
                "penalized": any(item["penalized"] for item in episode),
                "first_at": first["first_at_value"].isoformat(),
                "last_at": representative["last_at_value"].isoformat(),
                "count": len(episode),
                "has_evidence": any(item["has_evidence"] for item in episode),
                "summary": representative["summary"],
                "metadata": metadata,
                "source": "exam_event",
                "user_name": user_name,
                "user_id": user_id,
            }
        )

    for event in standalone_events:
        if not _manager_visible_standalone(event):
            continue
        occurred_at = event_occurred_at(event)
        priority = event_priority(event)
        evidence = evidence_by_event.get(event.id, {})
        incidents.append(
            {
                "incident_key": f"event:{event.id}",
                "event_type": event.event_type,
                "event_id": str(event.id),
                "priority": priority,
                "category": priority_category(priority),
                "penalized": event_penalized(event),
                "first_at": occurred_at.isoformat(),
                "last_at": occurred_at.isoformat(),
                "count": 1,
                "has_evidence": _has_evidence(evidence),
                "summary": (event.metadata or {}).get("reason", ""),
                "metadata": event.metadata or {},
                "source": "exam_event",
                "user_name": user_name,
                "user_id": user_id,
            }
        )

    for activity in activities:
        at = activity.action_type
        priority = 3
        incidents.append(
            {
                "incident_key": f"activity:{activity.id}",
                "event_id": "",
                "event_type": at,
                "priority": priority,
                "category": priority_category(priority),
                "penalized": False,
                "first_at": activity.created_at.isoformat(),
                "last_at": activity.created_at.isoformat(),
                "count": 1,
                "has_evidence": False,
                "summary": activity.details or "",
                "metadata": {},
                "source": "activity",
                "user_name": user_name,
                "user_id": user_id,
            }
        )

    # Sort by first_at descending (newest first)
    incidents.sort(key=lambda inc: inc["first_at"], reverse=True)

    return incidents


def _serialize_event_feed(
    contest: Contest,
    participant: ContestParticipant,
) -> list[dict[str, Any]]:
    exam_events = list(
        ExamEvent.objects.filter(
            contest=contest,
            user_id=participant.user_id,
        )
        .exclude(event_type="health_snapshot")
        .select_related("integrity_run")
        .order_by("created_at", "id")
    )
    activities = list(
        ContestActivity.objects.filter(
            contest=contest,
            user_id=participant.user_id,
        ).order_by("created_at")
    )
    return build_event_feed(
        user_id=participant.user_id,
        user_name=participant.user.username,
        exam_events=exam_events,
        activities=activities,
        evidence_by_event=evidence_statuses_for_events(exam_events),
    )
