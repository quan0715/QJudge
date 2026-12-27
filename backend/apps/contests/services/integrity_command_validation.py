"""Command parsing, shape checks and idempotency keys."""
from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone as datetime_timezone
from uuid import UUID

from .integrity_command_types import IntegrityCommandRejected


def _canonical_uuid(value: object, code: str) -> UUID:
    if type(value) is not str:
        raise IntegrityCommandRejected(code)
    try:
        parsed = UUID(value)
    except ValueError:
        raise IntegrityCommandRejected(code) from None
    if str(parsed) != value:
        raise IntegrityCommandRejected(code)
    return parsed


def _optional_uuid(value: object, code: str) -> UUID | None:
    if value is None:
        return None
    return _canonical_uuid(value, code)


def _nonnegative_int(value: object, code: str) -> int:
    if type(value) is not int or value < 0:
        raise IntegrityCommandRejected(code)
    return value


def _positive_int(value: object, code: str) -> int:
    result = _nonnegative_int(value, code)
    if result == 0:
        raise IntegrityCommandRejected(code)
    return result


def _json_object(value: object, code: str) -> dict[str, object]:
    if type(value) is not dict:
        raise IntegrityCommandRejected(code)
    try:
        json.dumps(
            value,
            ensure_ascii=False,
            separators=(",", ":"),
            sort_keys=True,
            allow_nan=False,
        )
    except (TypeError, ValueError):
        raise IntegrityCommandRejected(code) from None
    return dict(value)


def _command_fingerprint(semantics: dict[str, object]) -> str:
    encoded = json.dumps(
        semantics,
        ensure_ascii=False,
        separators=(",", ":"),
        sort_keys=True,
        allow_nan=False,
    ).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def _strict_string(
    value: object,
    code: str,
    *,
    max_length: int,
) -> str:
    if (
        type(value) is not str
        or not value
        or value != value.strip()
        or len(value) > max_length
    ):
        raise IntegrityCommandRejected(code)
    return value


def _command_id(raw: object) -> tuple[dict[str, object], str]:
    if type(raw) is not dict:
        raise IntegrityCommandRejected("invalid_command")
    command = dict(raw)
    try:
        parsed = _canonical_uuid(
            command.get("command_id"),
            "invalid_command_id",
        )
    except IntegrityCommandRejected as exc:
        raise IntegrityCommandRejected(exc.code) from None
    return command, str(parsed)


def _normalize_command(raw: object, run_id: UUID) -> tuple[dict[str, object], str]:
    command, command_id = _command_id(raw)
    kind = command.get("kind")
    if kind not in {
        "record_event",
        "update_run_checkpoint",
    }:
        raise IntegrityCommandRejected(
            "unsupported_command_kind",
            command_id=command_id,
        )

    payload = command.get("payload")
    if payload is not None:
        if kind != "record_event" or type(payload) is not dict:
            raise IntegrityCommandRejected(
                "invalid_command_payload",
                command_id=command_id,
            )
        allowed = {"command_id", "run_id", "kind", "payload"}
        if set(command) - allowed:
            raise IntegrityCommandRejected(
                "invalid_command_fields",
                command_id=command_id,
            )
        command = {
            "command_id": command_id,
            "kind": kind,
            **dict(payload),
            **(
                {}
                if command.get("run_id") is None
                else {"run_id": command["run_id"]}
            ),
        }

    claimed_run = command.get("run_id")
    if claimed_run is not None:
        try:
            claimed_run_id = _canonical_uuid(
                claimed_run,
                "command_run_scope_mismatch",
            )
        except IntegrityCommandRejected:
            raise IntegrityCommandRejected(
                "command_run_scope_mismatch",
                command_id=command_id,
            ) from None
        if claimed_run_id != run_id:
            raise IntegrityCommandRejected(
                "command_run_scope_mismatch",
                command_id=command_id,
            )
    common_fields = {
        "command_id",
        "run_id",
        "kind",
        "participant_id",
        "device_id",
        "incident_id",
        "event_type",
        "action",
        "client_occurred_at_ms",
        "received_at_server_ms",
        "worker_processed_at_ms",
        "delayed_delivery",
        "evidence",
        "metadata",
    }
    if set(command) - common_fields:
        raise IntegrityCommandRejected(
            "invalid_command_fields",
            command_id=command_id,
        )
    command["command_id"] = command_id
    command["kind"] = kind
    return command, command_id


def validate_command_envelope(raw: object, run_id: UUID) -> str:
    _, command_id = _normalize_command(raw, run_id)
    return command_id


def _milliseconds_datetime(value: int) -> datetime:
    try:
        return datetime.fromtimestamp(
            value / 1000,
            tz=datetime_timezone.utc,
        )
    except (OverflowError, OSError, ValueError):
        raise IntegrityCommandRejected("invalid_command_timestamp") from None
