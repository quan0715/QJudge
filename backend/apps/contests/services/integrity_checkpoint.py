"""Update the checkpoint under the command transaction."""
from __future__ import annotations

from django.utils import timezone

from apps.contests.models import ContestParticipant, ExamIntegrityRun

from .integrity_command_types import IntegrityCommandRejected, CommandOutcome
from .integrity_command_validation import (
    _nonnegative_int,
    _positive_int,
    _json_object,
    _strict_string,
    _milliseconds_datetime,
)


def _monotonic_counts(
    current: object,
    incoming: object,
    code: str,
) -> dict[str, int]:
    if type(incoming) is not dict:
        raise IntegrityCommandRejected(code)
    result = dict(current) if type(current) is dict else {}
    for key, value in incoming.items():
        if type(key) is not str or type(value) is not int or value < 0:
            raise IntegrityCommandRejected(code)
        previous = result.get(key, 0)
        if type(previous) is not int or previous < 0:
            previous = 0
        result[key] = max(previous, value)
    return result


def _checkpoint_command(
    run: ExamIntegrityRun,
    command: dict[str, object],
    command_id: str,
) -> CommandOutcome:
    metadata = _json_object(command.get("metadata", {}), "invalid_command_metadata")
    allowed_metadata = {
        "heartbeat_at_ms",
        "received_counts",
        "processed_counts",
        "archived_counts",
        "health",
        "warnings",
        "worker_version",
        "archive_generation",
        "code",
        "skipped_event_type",
        "received_registry_version",
        "expected_registry_version",
    }
    if set(metadata) - allowed_metadata:
        raise IntegrityCommandRejected("invalid_checkpoint_metadata")
    participant_id = command.get("participant_id")
    if participant_id is not None:
        participant_id = _positive_int(
            participant_id,
            "invalid_participant_id",
        )
        if not ContestParticipant.objects.filter(
            pk=participant_id,
            contest_id=run.contest_id,
        ).exists():
            raise IntegrityCommandRejected("participant_run_scope_mismatch")
    warnings = metadata.get("warnings")
    warning_code = metadata.get("code")
    if warnings is None:
        warnings = [] if warning_code is None else [warning_code]
    if (
        type(warnings) is not list
        or any(
            type(code) is not str
            or not code
            or len(code) > 128
            for code in warnings
        )
    ):
        raise IntegrityCommandRejected("invalid_checkpoint_warnings")

    heartbeat_ms = metadata.get(
        "heartbeat_at_ms",
        command.get("received_at_server_ms"),
    )
    heartbeat = (
        timezone.now()
        if heartbeat_ms is None
        else _milliseconds_datetime(
            _nonnegative_int(heartbeat_ms, "invalid_command_timestamp")
        )
    )
    is_newer = (
        run.last_worker_heartbeat_at is None
        or heartbeat >= run.last_worker_heartbeat_at
    )
    update_fields = ["updated_at"]
    if is_newer:
        run.last_worker_heartbeat_at = heartbeat
        update_fields.append("last_worker_heartbeat_at")

    count_fields = (
        ("received_counts", "received_counts"),
        ("processed_counts", "processed_counts"),
        ("archived_counts", "archived_counts"),
    )
    for metadata_key, model_field in count_fields:
        incoming = metadata.get(metadata_key)
        if incoming is None:
            continue
        setattr(
            run,
            model_field,
            _monotonic_counts(
                getattr(run, model_field),
                incoming,
                f"invalid_{metadata_key}",
            ),
        )
        update_fields.append(model_field)

    health = metadata.get("health")
    if health is not None and health not in {
        ExamIntegrityRun.Health.HEALTHY,
        ExamIntegrityRun.Health.UNHEALTHY,
    }:
        raise IntegrityCommandRejected("invalid_checkpoint_health")
    if health == ExamIntegrityRun.Health.UNHEALTHY:
        run.health = health
        update_fields.append("health")

    merged_warnings = sorted(
        set(run.warnings if type(run.warnings) is list else []) | set(warnings)
    )
    if merged_warnings != run.warnings:
        run.warnings = merged_warnings
        update_fields.append("warnings")

    worker_version = metadata.get("worker_version")
    if worker_version is not None:
        worker_version = _strict_string(
            worker_version,
            "invalid_worker_version",
            max_length=64,
        )
        if is_newer and worker_version != run.worker_version:
            run.worker_version = worker_version
            update_fields.append("worker_version")

    archive_generation = metadata.get("archive_generation")
    if archive_generation is not None:
        archive_generation = _nonnegative_int(
            archive_generation,
            "invalid_archive_generation",
        )
        if archive_generation > run.archive_generation:
            run.archive_generation = archive_generation
            update_fields.append("archive_generation")

    run.save(update_fields=list(dict.fromkeys(update_fields)))
    return CommandOutcome(command_id, "applied", {})
