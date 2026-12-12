import type {
  ExamIntegrityBatch,
  ExamIntegrityEvidenceDescriptor,
  ExamIntegrityRecord,
} from "@/core/entities/examIntegrity.entity";

export const toWireDescriptor = (descriptor: ExamIntegrityEvidenceDescriptor) => ({
  source: descriptor.source,
  recording_session_id: descriptor.recordingSessionId,
  chunk_seq: descriptor.chunkSeq,
  is_init_chunk: descriptor.isInitChunk,
  start_at_ms: descriptor.startAtMs,
  end_at_ms: descriptor.endAtMs,
  byte_size: descriptor.byteSize,
  codec: descriptor.codec,
  content_type: descriptor.contentType,
  sha256: descriptor.sha256,
  previous_sha256: descriptor.previousSha256,
  local_descriptor_id: descriptor.localDescriptorId,
});

export const toWireRecord = (record: ExamIntegrityRecord) => ({
  event_id: record.eventId,
  seq: record.seq,
  kind: record.kind,
  event_type: record.eventType,
  event_schema_version: record.eventSchemaVersion,
  client_occurred_at_ms: record.clientOccurredAtMs,
  client_recorded_at_ms: record.clientRecordedAtMs,
  monotonic_ms: record.monotonicMs,
  payload: record.payload,
  evidence_descriptors: record.evidenceDescriptors.map(toWireDescriptor),
});

export const toWireBatch = (batch: ExamIntegrityBatch) => ({
  schema_version: batch.schemaVersion,
  batch_id: batch.batchId,
  run_id: batch.runId,
  participant_id: batch.participantId,
  device_id: batch.deviceId,
  registry_version: batch.registryVersion,
  first_seq: batch.firstSeq,
  last_seq: batch.lastSeq,
  records: batch.records.map(toWireRecord),
  client_build: batch.clientBuild,
});
