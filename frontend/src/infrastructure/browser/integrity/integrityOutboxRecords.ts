import type {
    ClaimedIntegrityBatch,
    ExamIntegrityRecord,
} from "@/core/entities/examIntegrity.entity";


const MAX_BATCH_RECORDS = 200;
export const MAX_BATCH_BYTES = 1_048_576;
export const MAX_PAYLOAD_BYTES = 32 * 1024;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const BATCH_ID_SIZE_PROBE = "00000000-0000-4000-8000-000000000000";

export interface StoredRecord extends ExamIntegrityRecord {
  runId: string;
  deviceId: string;
  batchId?: string;
  acked: boolean;
  blocked?: {
    status?: number;
    message?: string;
  };
}

export interface StoredMeta {
  attemptId?: string;
  runId: string;
  deviceId: string;
  nextSeq: number;
  ackedThroughSeq: number;
  /**
   * Immutable canonical headers for a leased batch. These must survive a
   * reload because changing a build or registry version under the same batch
   * ID would be rejected by the Worker as an identity conflict.
   */
  inflightBatch?: StoredBatchHeaders;
}

export interface StoredBatchHeaders {
  batchId: string;
  participantId: number;
  registryVersion: string;
  clientBuild: string;
}

export const createUuid = (): string => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  throw new Error("Web Crypto randomUUID is required for integrity records");
};

export const defaultMonotonicNow = (): number =>
  typeof performance !== "undefined" ? performance.now() : Date.now();

export const recordRange = (runId: string, deviceId: string): IDBKeyRange =>
  IDBKeyRange.bound(
    [runId, deviceId, Number.MIN_SAFE_INTEGER],
    [runId, deviceId, Number.MAX_SAFE_INTEGER],
  );

export const toRecord = (stored: StoredRecord): ExamIntegrityRecord => ({
  eventId: stored.eventId,
  seq: stored.seq,
  kind: stored.kind,
  eventType: stored.eventType,
  eventSchemaVersion: stored.eventSchemaVersion,
  clientOccurredAtMs: stored.clientOccurredAtMs,
  clientRecordedAtMs: stored.clientRecordedAtMs,
  monotonicMs: stored.monotonicMs,
  payload: stored.payload,
  evidenceDescriptors: stored.evidenceDescriptors,
});

export const utf8ByteLength = (value: string): number => new TextEncoder().encode(value).byteLength;

export const sortBySeq = (records: StoredRecord[]): StoredRecord[] =>
  records.sort((left, right) => left.seq - right.seq);

export const boundedLimit = (limit: { maxRecords: number; maxBytes: number }): {
  maxRecords: number;
  maxBytes: number;
} => {
  if (!Number.isSafeInteger(limit.maxRecords) || limit.maxRecords < 1) {
    throw new Error("maxRecords must be a positive integer");
  }
  if (!Number.isSafeInteger(limit.maxBytes) || limit.maxBytes < 1) {
    throw new Error("maxBytes must be a positive integer");
  }
  return {
    maxRecords: Math.min(limit.maxRecords, MAX_BATCH_RECORDS),
    maxBytes: Math.min(limit.maxBytes, MAX_BATCH_BYTES),
  };
};

export function assertSafeInteger(value: unknown, field: string): asserts value is number {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${field} must be a safe integer`);
  }
}

export function assertFiniteNonNegative(value: unknown, field: string): asserts value is number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error(`${field} must be a finite non-negative number`);
  }
}

export const assertJsonValue = (value: unknown, seen = new WeakSet<object>()): void => {
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Integrity payload must contain finite JSON numbers");
    return;
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) throw new Error("Integrity payload must not contain cycles");
    seen.add(value);
    for (let index = 0; index < value.length; index += 1) {
      if (!(index in value)) throw new Error("Integrity payload must not contain sparse arrays");
      assertJsonValue(value[index], seen);
    }
    seen.delete(value);
    return;
  }
  if (typeof value === "object" && value !== null) {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new Error("Integrity payload must contain plain JSON objects");
    }
    if (seen.has(value)) throw new Error("Integrity payload must not contain cycles");
    seen.add(value);
    for (const [key, item] of Object.entries(value)) {
      if (typeof key !== "string") throw new Error("Integrity payload keys must be strings");
      assertJsonValue(item, seen);
    }
    seen.delete(value);
    return;
  }
  throw new Error("Integrity payload must contain JSON-compatible values");
};

export const assertUuid = (value: string, field: string): void => {
  if (!UUID_PATTERN.test(value)) throw new Error(`${field} must be a UUID`);
};

export const toClaimedBatch = (
  headers: StoredBatchHeaders,
  runId: string,
  deviceId: string,
  records: StoredRecord[],
): ClaimedIntegrityBatch => ({
  schemaVersion: 1,
  batchId: headers.batchId,
  runId,
  participantId: headers.participantId,
  deviceId,
  registryVersion: headers.registryVersion,
  firstSeq: records[0].seq,
  lastSeq: records[records.length - 1].seq,
  records: records.map(toRecord),
  clientBuild: headers.clientBuild,
});
