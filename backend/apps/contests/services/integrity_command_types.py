"""Validated command values, outcomes and errors."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID


_ACTIONS = frozenset({"audit", "record", "pause", "lock", "submit"})


_CONNECTIVITY_TRANSITIONS = frozenset(
    {
        "connectivity_suspect",
        "connectivity_timeout",
        "connectivity_restored",
    }
)


class IntegrityCommandRejected(ValueError):
    def __init__(self, code: str, *, command_id: str = "") -> None:
        super().__init__(code)
        self.code = code
        self.command_id = command_id


@dataclass(frozen=True)
class CommandOutcome:
    command_id: str
    status: str
    result: dict[str, object]


@dataclass(frozen=True)
class RecordIntegrityEvent:
    command_id: UUID
    run_id: UUID
    participant_id: int
    event_type: str
    incident_id: UUID | None
    client_occurred_at_ms: int
    server_received_at: datetime
    worker_processed_at: datetime
    delayed_delivery: bool
    metadata: dict[str, object]
    action: str
    device_id: str
    evidence: dict[str, object]
    command_fingerprint: str
