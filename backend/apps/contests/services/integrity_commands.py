"""Bootstrap and dispatch authenticated resident commands."""
from __future__ import annotations

import base64
import hashlib
import hmac
from pathlib import Path
from uuid import UUID

from cryptography.hazmat.primitives import serialization
from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.contests.infrastructure.integrity_worker_client import load_integrity_worker_private_key
from apps.contests.models import (
    Contest,
    ContestParticipant,
    ExamEvent,
    ExamIntegrityRun,
    ExamStatus,
)
from apps.contests.services.anticheat_storage import get_s3_client

from .integrity_command_types import (
    _ACTIONS,
    _CONNECTIVITY_TRANSITIONS,
    IntegrityCommandRejected,
    CommandOutcome,
    RecordIntegrityEvent,
)
from .integrity_command_validation import (
    _optional_uuid,
    _nonnegative_int,
    _positive_int,
    _json_object,
    _command_fingerprint,
    _strict_string,
    _normalize_command,
    _milliseconds_datetime,
    validate_command_envelope,
)
from .integrity_event_policy import (
    _definition_for_event,
    _default_event_action,
    record_integrity_event,
)
from .integrity_checkpoint import _checkpoint_command


__all__ = [
    "CommandOutcome",
    "IntegrityCommandRejected",
    "RecordIntegrityEvent",
    "authenticate_resident_service",
    "backend_signing_public_key_b64",
    "build_integrity_bootstrap",
    "build_resident_descriptor",
    "execute_integrity_command",
    "generate_archive_put_url",
    "record_integrity_event",
    "resident_run_scope",
    "resident_service_digest",
    "validate_command_envelope",
]


def resident_service_digest() -> str:
    token = Path(settings.INTEGRITY_RESIDENT_SERVICE_TOKEN_FILE).read_text().strip()
    if not token or not token.isascii() or any(c.isspace() for c in token):
        raise ValueError("resident credential unavailable")
    return hashlib.sha256(token.encode("ascii")).hexdigest()


def authenticate_resident_service(token: str) -> str | None:
    if not token or not token.isascii() or any(c.isspace() for c in token):
        return None
    digest = hashlib.sha256(token.encode("ascii")).hexdigest()
    return digest if hmac.compare_digest(digest, resident_service_digest()) else None


def resident_run_scope(run) -> bool:
    return bool(run is not None
                and run.session_state in {"prepared", "active", "draining"}
                and run.data_state == "open")


def build_resident_descriptor(run) -> dict:
    if not resident_run_scope(run) or run.scheduled_start_at is None or run.accept_until is None:
        raise IntegrityCommandRejected("invalid_integrity_run_scope")
    return {"protocol": "resident-v1", "bootstrap": build_integrity_bootstrap(run),
            "schedule_revision": run.schedule_revision,
            "scheduled_start_ms": int(run.scheduled_start_at.timestamp() * 1000),
            "scheduled_end_ms": int(run.scheduled_end_at.timestamp() * 1000),
            "accept_until_ms": int(run.accept_until.timestamp() * 1000),
            "monitoring_disabled": run.contest.cheat_detection_enabled is False,
            "session_state": run.session_state}


def backend_signing_public_key_b64() -> str:
    private_key = load_integrity_worker_private_key(
        settings.INTEGRITY_WORKER_SIGNING_PRIVATE_KEY_FILE
    )
    public_bytes = private_key.public_key().public_bytes(
        serialization.Encoding.Raw,
        serialization.PublicFormat.Raw,
    )
    return base64.b64encode(public_bytes).decode("ascii")


def _archive_bucket() -> str:
    bucket = str(settings.OBJECT_STORAGE_BUCKET or "").strip()
    if not bucket:
        raise RuntimeError("integrity archive storage is unavailable")
    return bucket


def _archive_capacity_threshold(setting_name: str) -> int:
    value = getattr(settings, setting_name, None)
    if type(value) is not int or value < 0:
        raise IntegrityCommandRejected("invalid_archive_capacity_policy")
    return value


def _current_archive_generation(run: ExamIntegrityRun) -> int:
    return max(1, run.archive_generation)


def _expected_archive_generation(run: ExamIntegrityRun) -> int:
    if run.archive_manifest_key and run.archive_manifest_sha256:
        return run.archive_generation + 1
    return _current_archive_generation(run)


def build_integrity_bootstrap(run: ExamIntegrityRun) -> dict[str, object]:
    if run.scheduled_end_at is None:
        raise IntegrityCommandRejected("integrity_run_schedule_missing")

    participants = []
    active_statuses = {
        ExamStatus.IN_PROGRESS,
        ExamStatus.PAUSED,
        ExamStatus.LOCKED,
    }
    rows = (
        ContestParticipant.objects.filter(
            contest_id=run.contest_id,
            exam_status__in=active_statuses,
        )
        .only("id", "exam_status")
        .order_by("id")
    )
    for participant in rows:
        participants.append(
            {
                "participant_id": participant.id,
                "status": "active",
            }
        )

    generation = _expected_archive_generation(run)
    previous_manifest = None
    if run.archive_manifest_key and run.archive_manifest_sha256:
        previous_manifest = {
            "generation": run.archive_generation,
            "object_key": run.archive_manifest_key,
            "sha256": run.archive_manifest_sha256,
        }

    key_prefix = f"runs/{run.id}/generation-{generation}/"
    return {
        "run_id": str(run.id),
        "contest_id": str(run.contest_id),
        "server_ms": int(timezone.now().timestamp() * 1000),
        "scheduled_start_ms": (
            None
            if run.scheduled_start_at is None
            else int(run.scheduled_start_at.timestamp() * 1000)
        ),
        "scheduled_end_ms": int(run.scheduled_end_at.timestamp() * 1000),
        "participants": participants,
        "policy_snapshot": run.policy_snapshot,
        "registry_snapshot": run.registry_snapshot,
        "backend_signing_public_key_b64": backend_signing_public_key_b64(),
        "archive_policy": {
            "bucket": _archive_bucket(),
            "key_prefix": key_prefix,
            "rotate_after_ms": 60_000,
            "max_segment_bytes": 8 * 1024 * 1024,
            "capacity_warning_bytes": _archive_capacity_threshold(
                "INTEGRITY_ARCHIVE_CAPACITY_WARNING_BYTES"
            ),
            "capacity_reserve_bytes": _archive_capacity_threshold(
                "INTEGRITY_ARCHIVE_CAPACITY_RESERVE_BYTES"
            ),
            "presigned_url_ttl_seconds": (
                settings.OBJECT_STORAGE_PRESIGNED_URL_TTL_SECONDS
            ),
        },
        "generation": generation,
        "previous_manifest": previous_manifest,
    }


def generate_archive_put_url(
    *,
    bucket: str,
    object_key: str,
    content_type: str,
    sha256: str,
    byte_length: int,
) -> str:
    checksum_b64 = base64.b64encode(bytes.fromhex(sha256)).decode("ascii")
    endpoint = (
        str(settings.OBJECT_STORAGE_PUBLIC_ENDPOINT_URL or "").strip()
        or None
    )
    client = get_s3_client(endpoint_url=endpoint)
    return client.generate_presigned_url(
        ClientMethod="put_object",
        Params={
            "Bucket": bucket,
            "Key": object_key,
            "ContentType": content_type,
            "ContentLength": byte_length,
            "ChecksumSHA256": checksum_b64,
        },
        ExpiresIn=settings.OBJECT_STORAGE_PRESIGNED_URL_TTL_SECONDS,
    )


def _record_event_command(
    run: ExamIntegrityRun,
    command: dict[str, object],
    command_id: str,
) -> CommandOutcome:
    participant_id = _positive_int(
        command.get("participant_id"),
        "invalid_participant_id",
    )
    event_type = _strict_string(
        command.get("event_type"),
        "invalid_event_type",
        max_length=64,
    )
    delayed_delivery = command.get("delayed_delivery")
    if type(delayed_delivery) is not bool:
        raise IntegrityCommandRejected("invalid_delayed_delivery")
    action = command.get("action")
    if action is None:
        _definition_id, definition, phase = _definition_for_event(run, event_type)
        action = _default_event_action(definition, phase, delayed_delivery)
    if action not in _ACTIONS:
        raise IntegrityCommandRejected("invalid_command_action")
    client_ms = _nonnegative_int(
        command.get("client_occurred_at_ms"),
        "invalid_command_timestamp",
    )
    received_ms = command.get("received_at_server_ms")
    if received_ms is None:
        server_received_at = timezone.now()
    else:
        server_received_at = _milliseconds_datetime(
            _nonnegative_int(received_ms, "invalid_command_timestamp")
        )
    processed_ms = command.get("worker_processed_at_ms")
    worker_processed_at = (
        timezone.now()
        if processed_ms is None
        else _milliseconds_datetime(
            _nonnegative_int(processed_ms, "invalid_command_timestamp")
        )
    )
    metadata = _json_object(command.get("metadata", {}), "invalid_event_metadata")
    evidence = _json_object(command.get("evidence", {}), "invalid_event_evidence")
    device_id = _strict_string(
        command.get("device_id", "worker"),
        "invalid_device_id",
        max_length=128,
    )
    incident_id = _optional_uuid(
        command.get("incident_id"),
        "invalid_incident_id",
    )
    command_semantics = {
        "kind": "record_event",
        "run_id": str(run.id),
        "participant_id": participant_id,
        "device_id": device_id,
        "incident_id": None if incident_id is None else str(incident_id),
        "event_type": event_type,
        "action": action,
        "client_occurred_at_ms": client_ms,
        "received_at_server_ms": received_ms,
        "worker_processed_at_ms": processed_ms,
        "delayed_delivery": delayed_delivery,
        "evidence": evidence,
        "metadata": metadata,
    }
    command_fingerprint = _command_fingerprint(command_semantics)
    if (
        event_type in _CONNECTIVITY_TRANSITIONS
        and ContestParticipant.objects.filter(
            pk=participant_id,
            contest_id=run.contest_id,
            exam_status=ExamStatus.SUBMITTED,
        ).exists()
    ):
        return CommandOutcome(
            command_id=command_id,
            status="applied",
            result={"ignored": "participant_submitted"},
        )
    before = ExamEvent.all_records.filter(integrity_command_id=command_id).exists()
    record_integrity_event(
        RecordIntegrityEvent(
            command_id=UUID(command_id),
            run_id=run.id,
            participant_id=participant_id,
            event_type=event_type,
            incident_id=incident_id,
            client_occurred_at_ms=client_ms,
            server_received_at=server_received_at,
            worker_processed_at=worker_processed_at,
            delayed_delivery=delayed_delivery,
            metadata=metadata,
            action=str(action),
            device_id=device_id,
            evidence=evidence,
            command_fingerprint=command_fingerprint,
        )
    )
    return CommandOutcome(
        command_id=command_id,
        status="already_applied" if before else "applied",
        result={},
    )


@transaction.atomic
def execute_integrity_command(
    run_id: UUID,
    raw_command: object,
    *,
    authenticated_service_digest: str,
) -> CommandOutcome:
    command, command_id = _normalize_command(raw_command, run_id)
    contest_id = ExamIntegrityRun.objects.filter(pk=run_id).values_list("contest_id", flat=True).first()
    if contest_id is not None:
        Contest.objects.select_for_update().get(pk=contest_id)
    run = (
        ExamIntegrityRun.objects.select_for_update(of=("self",))
        .select_related("contest")
        .filter(pk=run_id)
        .first()
    )
    # Recheck the service identity after acquiring the Run lock, including
    # credential rotation and immutable execution ownership.
    if (not resident_run_scope(run)
            or not hmac.compare_digest(resident_service_digest(), authenticated_service_digest)):
        raise IntegrityCommandRejected("invalid_integrity_run_scope")

    kind = command["kind"]
    if kind == "record_event":
        return _record_event_command(run, command, command_id)
    if kind == "update_run_checkpoint":
        return _checkpoint_command(run, command, command_id)
    raise AssertionError("validated command kind is not handled")
