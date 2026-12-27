import { useCallback, useEffect, useState } from "react";
import type { AuthOptions } from "@/core/entities/auth.entity";
import { getAuthOptions } from "@/infrastructure/api/repositories/auth.repository";

const UNRESOLVED_AUTH_OPTIONS: AuthOptions = {
  password_enabled: false,
  providers: [],
};

export const useAuthOptions = () => {
  const [result, setResult] = useState<{ options: AuthOptions; error: Error | null } | null>(null);
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => {
    setResult(null);
    setAttempt(current => current + 1);
  }, []);

  useEffect(() => {
    let active = true;
    getAuthOptions().then(
      ({ data }) => {
        if (active) setResult({ options: data, error: null });
      },
      (error: unknown) => {
        if (active) setResult({
          options: UNRESOLVED_AUTH_OPTIONS,
          error: error instanceof Error ? error : new Error("Failed to load authentication options"),
        });
      },
    );
    return () => { active = false; };
  }, [attempt]);

  return {
    options: result?.options ?? UNRESOLVED_AUTH_OPTIONS,
    loading: result === null,
    error: result?.error ?? null,
    retry,
  };
};
