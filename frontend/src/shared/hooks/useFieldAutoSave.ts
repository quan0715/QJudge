import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export type FieldSaveStatus = "idle" | "saving" | "saved" | "error";
export type GlobalSaveStatus = FieldSaveStatus;
export interface FieldSaveState {
  status: FieldSaveStatus;
  error?: string;
  lastSaved?: Date;
}
export interface FieldAutoSaveOptions {
  target: string;
  write: (field: string, value: unknown) => Promise<unknown>;
  debounceMs?: number;
  onSaveSuccess?: (field: string, value: unknown) => void;
  onSaveError?: (field: string, error: Error) => void;
}
export interface FieldAutoSaveReturn {
  fieldStates: Record<string, FieldSaveState>;
  globalStatus: GlobalSaveStatus;
  flushPending: () => Promise<boolean>;
  saveField: (field: string, value: unknown) => Promise<void>;
  debouncedSaveField: (field: string, value: unknown) => void;
  cancelPendingSave: (field: string) => void;
  /** Drops every save not yet sent, e.g. when the item being edited is deleted. */
  discardPending: () => void;
  discardField: (field: string) => void;
  retrySave: (field: string) => void;
}
type PendingSave = { value: unknown; write: FieldAutoSaveOptions["write"] };

class SaveQueue {
  readonly pending = new Map<string, PendingSave>();
  readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  active = true;
  chain = Promise.resolve();

  readonly target: string;

  constructor(target: string) {
    this.target = target;
  }

  enqueue(write: () => Promise<void>) {
    this.chain = this.chain.then(write);
    return this.chain;
  }

  setActive(active: boolean) {
    this.active = active;
  }
}

export function useFieldAutoSave(options: FieldAutoSaveOptions): FieldAutoSaveReturn {
  const { target, debounceMs = 1500 } = options;
  const callbacks = useRef(options);
  useLayoutEffect(() => { callbacks.current = options; }, [options]);
  const [fieldStates, setFieldStates] = useState<Record<string, FieldSaveState>>({});
  const [queue, setQueue] = useState(() => new SaveQueue(target));
  if (queue.target !== target) {
    setQueue(new SaveQueue(target));
    setFieldStates({});
  }

  const update = useCallback((field: string, state: FieldSaveState) => {
    if (queue.active) setFieldStates(previous => ({ ...previous, [field]: state }));
  }, [queue]);

  const flush = useCallback((field: string): Promise<void> => {
    return queue.enqueue(async () => {
      const pending = queue.pending.get(field);
      if (!pending) return;
      try {
        await pending.write(field, pending.value);
        if (queue.pending.get(field) === pending) {
          queue.pending.delete(field);
          update(field, { status: "saved", lastSaved: new Date() });
          if (queue.active) callbacks.current.onSaveSuccess?.(field, pending.value);
        }
      } catch (cause) {
        if (queue.pending.get(field) === pending) {
          const error = cause instanceof Error ? cause : new Error("儲存失敗");
          update(field, { status: "error", error: error.message });
          if (queue.active) callbacks.current.onSaveError?.(field, error);
        }
      }
    });
  }, [queue, update]);

  useEffect(() => {
    queue.setActive(true);
    return () => {
      queue.setActive(false);
      for (const [field, timer] of queue.timers) {
        clearTimeout(timer);
        void flush(field);
      }
      queue.timers.clear();
    };
  }, [queue, flush]);

  const cancelPendingSave = useCallback((field: string) => {
    const timer = queue.timers.get(field);
    if (timer !== undefined) {
      clearTimeout(timer);
      queue.timers.delete(field);
    }
  }, [queue]);

  const storeValue = useCallback((field: string, value: unknown) => {
    queue.pending.set(field, { value, write: callbacks.current.write });
    update(field, { status: "saving" });
    cancelPendingSave(field);
  }, [queue, update, cancelPendingSave]);

  const saveField = useCallback((field: string, value: unknown) => {
    storeValue(field, value);
    return flush(field);
  }, [storeValue, flush]);

  const debouncedSaveField = useCallback((field: string, value: unknown) => {
    storeValue(field, value);
    queue.timers.set(field, setTimeout(() => {
      queue.timers.delete(field);
      void flush(field);
    }, debounceMs));
  }, [storeValue, queue, flush, debounceMs]);

  const discardField = useCallback((field: string) => {
    cancelPendingSave(field);
    queue.pending.delete(field);
    update(field, { status: "idle" });
  }, [cancelPendingSave, queue, update]);

  const retrySave = useCallback((field: string) => {
    if (queue.pending.has(field)) {
      update(field, { status: "saving" });
      void flush(field);
    }
  }, [queue, update, flush]);

  const discardPending = useCallback(() => {
    for (const timer of queue.timers.values()) clearTimeout(timer);
    queue.timers.clear();
    const fields = [...queue.pending.keys()];
    queue.pending.clear();
    if (queue.active && fields.length > 0) {
      setFieldStates(previous => {
        const next = { ...previous };
        for (const field of fields) delete next[field];
        return next;
      });
    }
  }, [queue]);

  const flushPending = useCallback(async () => {
    for (const field of queue.pending.keys()) {
      cancelPendingSave(field);
      void flush(field);
    }
    await queue.chain;
    return queue.pending.size === 0;
  }, [cancelPendingSave, flush, queue]);

  const states = Object.values(fieldStates);
  const globalStatus = (["saving", "error", "saved"] as const).find(
    status => states.some(state => state.status === status),
  ) ?? "idle";
  return {
    fieldStates, globalStatus, flushPending, saveField, debouncedSaveField, cancelPendingSave, discardPending, discardField, retrySave,
  };
}
