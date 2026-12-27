"""Persist evidence manifests, complete chunks and purge exact objects."""
from __future__ import annotations

import base64
import hmac

from botocore.exceptions import BotoCoreError, ClientError
from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.contests.models import (
    ContestParticipant,
    ExamEvidenceChunk,
    ExamEvent,
    ExamIntegrityRun,
)
from apps.contests.services.anticheat_storage import (
    generate_evidence_chunk_put_url,
    get_s3_client,
)
from apps.contests.services.integrity_evidence_descriptors import (
    _chunk_object_key,
    _descriptor_fields_match,
    _descriptor_identity,
    _descriptor_overlaps,
    _enforce_incident_source_budget,
    _merged_association_metadata,
    _row_identity,
    _validate_descriptor_chain,
    _validate_persisted_chain_neighbors,
)
from apps.contests.services.integrity_evidence_purge import (
    _delete_exact_keys,
    _load_archive_manifest_chain,
    _persist_purge_receipt,
    _purge_receipt_keys,
    _storage_error_code,
    _verify_exact_keys_absent,
)

from .integrity_evidence_windows import (
    IntegrityEvidenceRejected,
    IntegrityEvidenceStorageError,
    _TERMINAL_CHUNK_STATUSES,
    _evidence_retain_windows_for_events,
    _enabled_sources,
    evidence_retain_windows,
)
from .integrity_evidence_ownership import (
    _lock_evidence_scope,
    _require_evidence_owner,
    _owned_evidence_events,
)
from .integrity_evidence_delivery import build_evidence_delivery
from .integrity_evidence_unavailable import (
    report_evidence_unavailable,
    report_evidence_unavailable_projection,
)
from .integrity_evidence_status import (
    evidence_chunks_for_event,
    evidence_status_for_event,
    evidence_statuses_for_events,
)


__all__ = [
    "evidence_chunks_for_event",
    "evidence_status_for_event",
    "evidence_statuses_for_events",
    "evidence_retain_windows",
    "_enabled_sources",
    "IntegrityEvidenceRejected",
    "IntegrityEvidenceStorageError",
    "build_evidence_delivery",
    "complete_evidence_chunk",
    "create_evidence_manifest",
    "purge_integrity_data",
    "report_evidence_unavailable",
    "report_evidence_unavailable_projection",
]


def create_evidence_manifest(
    run: ExamIntegrityRun,
    participant: ContestParticipant,
    event: ExamEvent,
    descriptors: list[dict[str, object]],
    *,
    upload_scope=None,
) -> list[dict[str, object]]:
    """Upsert selected physical chunks and return checksum-bound PUT actions."""

    _validate_descriptor_chain(descriptors)
    inventory = {
        (
            descriptor["source"],
            descriptor["recording_session_id"],
            descriptor["chunk_seq"],
        ): descriptor
        for descriptor in descriptors
    }
    with transaction.atomic():
        locked_run, participant = _lock_evidence_scope(run, participant, upload_scope)
        event = ExamEvent.objects.select_for_update().get(pk=event.pk)
        owner = _require_evidence_owner(locked_run, participant, upload_scope, event)
        if (
            locked_run.session_state not in {"active", "draining"}
            or locked_run.data_state != ExamIntegrityRun.DataState.OPEN
        ):
            raise IntegrityEvidenceRejected("evidence_run_not_accepting_uploads")
        ContestParticipant.objects.select_for_update().only("pk").get(
            pk=participant.pk,
            contest_id=locked_run.contest_id,
        )
        windows = [
            window
            for window in _evidence_retain_windows_for_events(
                locked_run,
                _owned_evidence_events(locked_run, participant, upload_scope),
                after_ms=0,
            )
            if window.incident_id == event.incident_id
        ]
        required_sources = {source for window in windows for source in window.sources}
        for descriptor in descriptors:
            if descriptor["source"] not in required_sources:
                raise IntegrityEvidenceRejected("evidence_source_disabled")
        selected = [
            descriptor
            for descriptor in descriptors
            if _descriptor_overlaps(descriptor, windows)
        ]
        existing_rows = list(
            ExamEvidenceChunk.objects.select_for_update().filter(
                integrity_run=locked_run,
                participant=participant,
            )
        )
        _enforce_incident_source_budget(
            locked_run,
            event,
            selected,
            existing_rows,
        )
        # Five-second MediaRecorder chunks are independently decodable. Their
        # hash links verify any immediate neighbor that is available, but do
        # not promote unrelated recording history into incident evidence.
        for descriptor in selected:
            submitted_predecessor = inventory.get(
                (
                    descriptor["source"],
                    descriptor["recording_session_id"],
                    int(descriptor["chunk_seq"]) - 1,
                )
            )
            _validate_persisted_chain_neighbors(
                locked_run,
                participant,
                descriptor,
                submitted_predecessor,
                existing_rows,
            )
        existing_by_identity = {_row_identity(row): row for row in existing_rows}
        rows: list[ExamEvidenceChunk] = []
        for descriptor in selected:
            lookup = {
                "integrity_run": locked_run,
                "participant": participant,
                "source": descriptor["source"],
                "recording_session_id": descriptor["recording_session_id"],
                "chunk_seq": descriptor["chunk_seq"],
            }
            row = existing_by_identity.get(_descriptor_identity(descriptor))
            if row is not None:
                _require_evidence_owner(locked_run, participant, upload_scope, row.exam_event, row)
            if row is not None and not _descriptor_fields_match(
                row,
                descriptor,
            ):
                raise IntegrityEvidenceRejected("evidence_chunk_identity_conflict")
            if row is None:
                row = ExamEvidenceChunk.objects.create(
                    **lookup,
                    contest=locked_run.contest,
                    exam_event=event,
                    incident_id=event.incident_id,
                    is_init_chunk=descriptor["is_init_chunk"],
                    start_at_ms=descriptor["start_at_ms"],
                    end_at_ms=descriptor["end_at_ms"],
                    object_key=_chunk_object_key(
                        locked_run,
                        participant,
                        event,
                        descriptor,
                    ),
                    content_type=descriptor["content_type"],
                    codec=descriptor["codec"],
                    byte_size=descriptor["byte_size"],
                    sha256=descriptor["sha256"],
                    previous_sha256=descriptor["previous_sha256"],
                    metadata={**_merged_association_metadata(
                        None,
                        event,
                        descriptor,
                    ), **({"integrity_upload_scope": owner} if owner else {})},
                )
            else:
                metadata = _merged_association_metadata(
                    row,
                    event,
                    descriptor,
                )
                if owner:
                    metadata["integrity_upload_scope"] = owner
                if metadata != row.metadata:
                    row.metadata = metadata
                    row.save(update_fields=["metadata"])
            rows.append(row)
        rows.sort(
            key=lambda row: (
                row.source,
                str(row.recording_session_id),
                row.chunk_seq,
            ),
        )
        client = get_s3_client(
            endpoint_url=(settings.OBJECT_STORAGE_PUBLIC_ENDPOINT_URL or "").strip()
            or None
        )
        upload_ttl_seconds = settings.OBJECT_STORAGE_PRESIGNED_URL_TTL_SECONDS
        if type(upload_ttl_seconds) is not int or upload_ttl_seconds < 1:
            raise IntegrityEvidenceStorageError("evidence upload signing failed")
        uploads = []
        for row in rows:
            if row.status in _TERMINAL_CHUNK_STATUSES:
                put_url = None
                required_headers: dict[str, str] = {}
            else:
                try:
                    put_url, checksum = generate_evidence_chunk_put_url(
                        settings.OBJECT_STORAGE_BUCKET,
                        row.object_key,
                        content_type=row.content_type,
                        byte_size=row.byte_size,
                        sha256=row.sha256,
                        expires_seconds=upload_ttl_seconds,
                        client=client,
                    )
                except (BotoCoreError, ClientError, ValueError):
                    raise IntegrityEvidenceStorageError(
                        "evidence upload signing failed"
                    ) from None
                metadata = dict(row.metadata) if type(row.metadata) is dict else {}
                metadata["upload_url_expires_at_ms"] = (
                    int(timezone.now().timestamp() * 1000) + upload_ttl_seconds * 1000
                )
                row.metadata = metadata
                row.save(update_fields=["metadata"])
                required_headers = {
                    "Content-Type": row.content_type,
                    "x-amz-checksum-sha256": checksum,
                }
            uploads.append(
                {
                    "chunk_id": str(row.id),
                    "chunk_seq": row.chunk_seq,
                    "source": row.source,
                    "object_key": row.object_key,
                    "status": row.status,
                    "put_url": put_url,
                    "required_headers": required_headers,
                }
            )
        return uploads


def complete_evidence_chunk(
    chunk: ExamEvidenceChunk,
    *,
    upload_scope=None,
) -> ExamEvidenceChunk:
    with transaction.atomic():
        run, participant = _lock_evidence_scope(chunk.integrity_run, chunk.participant, upload_scope)
        chunk = ExamEvidenceChunk.objects.select_for_update().get(pk=chunk.pk)
        _require_evidence_owner(run, participant, upload_scope, chunk.exam_event, chunk)
        if chunk.status == ExamEvidenceChunk.Status.VERIFIED:
            return chunk
    client = get_s3_client()
    try:
        head = client.head_object(
            Bucket=settings.OBJECT_STORAGE_BUCKET,
            Key=chunk.object_key,
            ChecksumMode="ENABLED",
        )
    except ClientError as error:
        if _storage_error_code(error) in {
            "404",
            "NoSuchKey",
            "NotFound",
            "NoSuchBucket",
        }:
            raise IntegrityEvidenceRejected("evidence_object_not_found") from None
        raise IntegrityEvidenceStorageError(
            "evidence storage validation failed"
        ) from None
    except BotoCoreError:
        raise IntegrityEvidenceStorageError(
            "evidence storage validation failed"
        ) from None

    expected_checksum = base64.b64encode(bytes.fromhex(chunk.sha256)).decode("ascii")
    length_matches = (
        type(head.get("ContentLength")) is int
        and head["ContentLength"] == chunk.byte_size
    )
    checksum = head.get("ChecksumSHA256")
    checksum_matches = type(checksum) is str and hmac.compare_digest(
        checksum, expected_checksum
    )
    now = timezone.now()
    mismatch = not length_matches or not checksum_matches
    with transaction.atomic():
        run, participant = _lock_evidence_scope(run, participant, upload_scope)
        locked = ExamEvidenceChunk.objects.select_for_update().get(pk=chunk.pk)
        owner = _require_evidence_owner(run, participant, upload_scope, locked.exam_event, locked)
        if locked.status == ExamEvidenceChunk.Status.VERIFIED:
            return locked
        if mismatch:
            locked.status = ExamEvidenceChunk.Status.FAILED
            locked.save(update_fields=["status"])
        else:
            locked.status = ExamEvidenceChunk.Status.VERIFIED
            locked.uploaded_at = now
            locked.verified_at = now
            metadata = dict(locked.metadata) if type(locked.metadata) is dict else {}
            if owner:
                metadata["integrity_upload_scope"] = owner
            metadata["storage_head"] = {
                "byte_size": locked.byte_size,
                "checksum_sha256": expected_checksum,
            }
            locked.metadata = metadata
            locked.save(
                update_fields=[
                    "status",
                    "uploaded_at",
                    "verified_at",
                    "metadata",
                ]
            )
    if mismatch:
        raise IntegrityEvidenceRejected("evidence_checksum_mismatch")
    return locked


def purge_integrity_data(run: ExamIntegrityRun) -> None:
    """Delete only verified manifest keys and exact chunk keys for one Run."""

    client = get_s3_client()
    receipt = _purge_receipt_keys(run)
    if receipt is None:
        archive_keys = sorted(_load_archive_manifest_chain(client, run))
        evidence_keys = _persist_purge_receipt(run, archive_keys)
    else:
        archive_keys, evidence_keys = receipt
    _delete_exact_keys(
        client,
        settings.OBJECT_STORAGE_BUCKET,
        archive_keys,
    )
    _delete_exact_keys(
        client,
        settings.OBJECT_STORAGE_BUCKET,
        evidence_keys,
    )
    _verify_exact_keys_absent(
        client,
        settings.OBJECT_STORAGE_BUCKET,
        archive_keys,
    )
    _verify_exact_keys_absent(
        client,
        settings.OBJECT_STORAGE_BUCKET,
        evidence_keys,
    )
    with transaction.atomic():
        ExamEvidenceChunk.objects.filter(integrity_run=run).delete()
