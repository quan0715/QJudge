import type { ExamStatusType } from "./contest.entity";

export interface IntegrityRegistrySnapshot {
  version: string;
  definitions: Record<string, unknown>;
}

export interface ContestIntegrityRun {
  id: string;
  sessionState: string;
  health: string;
  participantId: number | null;
  policySnapshot: Record<string, unknown>;
  webcamRequired: boolean;
  registrySnapshot: IntegrityRegistrySnapshot;
}

/** Self-scoped authoritative runtime wire state; no problem/answer tree. */
export interface ExamRuntimeState {
  server_now: string;
  start_time: string | null;
  end_time: string | null;
  deadline_at?: string | null;
  individual_duration_minutes?: number | null;
  schedule_revision: number;
  exam_status: ExamStatusType;
  lock_reason?: string;
  participant_id: number;
  integrity_run: null | {
    id: string;
    session_state: string; schedule_revision: number; health: string; accept_until: string | null;
  };
  session_identity: {
    active_device_matches: boolean; device_id: string | null;
    attempt_id: string | null; next_sequence: number | null;
  };
  integrity_upload: null | {
    upload_status: "pending" | "complete" | "expired"; accept_until: string;
    final_seq: number | null; received_seq: number; processed_seq: number; commands_drained: boolean;
  };
  serverOffsetMs?: number;
}

export interface ContestAnticheatConfig {
  webcamRequired: boolean;
  integrityRun?: ContestIntegrityRun;
}
