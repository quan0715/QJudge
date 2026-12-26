import { createContext, useContext, useLayoutEffect, useRef } from "react";
import type { ContestIntegrityRun } from "@/core/entities/contest.entity";
import type { IntegritySignalEmitter } from "../anticheat/integrity/IntegrityRuntimeContext";
import type { ExamIntegrityStateSnapshot } from "@/core/entities/examIntegrity.entity";
import type { EvidenceCoordinator } from "../anticheat/integrity/evidenceCoordinator";

export interface IntegrityCaptureOptions {
  enabled: boolean;
  contestId: string;
  integrityRun?: ContestIntegrityRun;
  snapshotProvider: () => Omit<ExamIntegrityStateSnapshot, "health">;
  evidenceSources?: Partial<Record<"screen_share" | "webcam", MediaStream | null>>;
  onEvidenceControllerChange?: (controller: EvidenceCoordinator | null) => void;
}

interface UploadOwner {
  resident: boolean;
  captureReady: boolean;
  emitter: IntegritySignalEmitter;
  configure: (options: IntegrityCaptureOptions | null) => void;
  flush: () => Promise<void>;
}
export const UploadContext = createContext<UploadOwner | null>(null);
export const useIntegrityUploadOwner = () => useContext(UploadContext);

/**
 * For the monitored surface, which cannot fall back to anything: the only
 * relay a missing provider could offer is the window event that provider
 * itself listens for. Fail loudly instead of emitting into nowhere.
 */
export const useRequiredIntegrityUploadOwner = (): UploadOwner => {
  const owner = useContext(UploadContext);
  if (owner === null) {
    throw new Error(
      "useRequiredIntegrityUploadOwner must be used within an IntegrityUploadProvider",
    );
  }
  return owner;
};

/** Capture registration has no ownership of the outbox or transport. */
export function useIntegrityCaptureRegistration(options: IntegrityCaptureOptions): UploadOwner | null {
  const owner = useIntegrityUploadOwner();
  const resident = owner?.resident;
  const configure = owner?.configure;
  const latest = useRef(options);
  useLayoutEffect(() => { latest.current = options; });
  useLayoutEffect(() => {
    if (!resident || !configure) return;
    configure({ ...latest.current, snapshotProvider: () => latest.current.snapshotProvider() });
    return () => configure(null);
  }, [resident, configure, options.enabled, options.integrityRun?.id,
    options.integrityRun?.participantId, options.integrityRun?.registrySnapshot.version,
    options.evidenceSources?.screen_share, options.evidenceSources?.webcam]);
  return owner;
}
