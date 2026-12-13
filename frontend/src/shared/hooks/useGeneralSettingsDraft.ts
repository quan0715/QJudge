import { useEffect, useMemo, useRef, useState } from "react";
import { useEntityIconSetting } from "./useEntityIconSetting";
import { useFieldAutoSave } from "./useFieldAutoSave";

interface SettingsFields {
  name: string;
  description: string;
}

type SettingsUpdate = SettingsFields | { icon: string };

interface SettingsSource {
  id: string;
  name: string;
  description?: string | null;
  icon?: string | null;
}

function sameFields(left: SettingsFields, right: SettingsFields) {
  return left.name === right.name && left.description === right.description;
}

export function useGeneralSettingsDraft(
  source: SettingsSource,
  update: (id: string, changes: SettingsUpdate) => Promise<unknown>,
  refresh: () => Promise<void>,
  onError: (error: Error) => void,
) {
  const { id, name, description } = source;
  async function persist(changes: SettingsUpdate) {
    await update(id, changes);
    await refresh();
  }

  const { icon, choose: chooseIcon } = useEntityIconSetting(
    id,
    source.icon ?? "",
    (next) => persist({ icon: next }),
    onError,
  );
  const server = useMemo(
    () => ({ name, description: description ?? "" }),
    [name, description],
  );
  const [draft, setDraft] = useState<{ id: string; edits: Partial<SettingsFields> } | null>(null);
  const fields = draft?.id === id ? { ...server, ...draft.edits } : server;

  // A pending edit can flush after navigation, and must still compare against its original resource.
  const baselines = useRef(new Map<string, SettingsFields>());
  useEffect(() => { baselines.current.set(id, server); }, [id, server]);

  const { debouncedSaveField, globalStatus } = useFieldAutoSave({
    target: id,
    debounceMs: 800,
    write: async (_field, value) => {
      const values = value as SettingsFields;
      const saved = baselines.current.get(id);
      if (!values.name.trim() || (saved && sameFields(values, saved))) return;
      await persist(values);
      baselines.current.set(id, values);
    },
    onSaveError: (_field, error) => onError(error),
  });

  if (draft && (draft.id !== id || (globalStatus === "saved" && sameFields(fields, server)))) {
    setDraft(null);
  }

  function changeField(field: keyof SettingsFields, value: string) {
    const next = { ...fields, [field]: value };
    setDraft({ id, edits: { ...draft?.edits, [field]: value } });
    debouncedSaveField("settings", next);
  }

  return { fields, changeField, icon, chooseIcon };
}
