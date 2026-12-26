import { createContext, useContext } from "react";
import { type ArtifactRecord } from "@/infrastructure/api/repositories/artifact.repository";

export interface ArtifactPanelContextValue {
  isOpen: boolean;
  open: (artifactId?: string) => void;
  close: () => void;
  activeArtifactId: string | null;

  artifacts: ArtifactRecord[];
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export const ArtifactPanelContext = createContext<ArtifactPanelContextValue | null>(null);

export function useArtifactPanel(): ArtifactPanelContextValue {
  const ctx = useContext(ArtifactPanelContext);
  if (!ctx) {
    throw new Error("useArtifactPanel must be used inside ArtifactPanelProvider");
  }
  return ctx;
}

/** Safe variant that returns null when no provider is mounted (e.g. sidebar mode). */
export function useOptionalArtifactPanel(): ArtifactPanelContextValue | null {
  return useContext(ArtifactPanelContext);
}
