import { useState } from "react";

/**
 * A chosen icon shows at once and saves on its own; a failed save puts the
 * saved one back.
 */
export function useEntityIconSetting(
  id: string,
  saved: string,
  persist: (icon: string) => Promise<void>,
  onError: (error: Error) => void,
) {
  const [pending, setPending] = useState<{ id: string; icon: string } | null>(null);
  const icon = pending?.id === id ? pending.icon : saved;

  async function choose(next: string) {
    if (next === icon) return;
    setPending({ id, icon: next });
    try {
      await persist(next);
    } catch (error) {
      onError(error instanceof Error ? error : new Error(String(error)));
    } finally {
      setPending((current) => (current?.id === id && current.icon === next ? null : current));
    }
  }

  return { icon, choose };
}
