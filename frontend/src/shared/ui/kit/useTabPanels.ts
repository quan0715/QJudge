import { useId } from "react";

/** Connect a tab list to a single changing panel or several persistent panels across a toolbar. */
export function useTabPanels<K extends string>(current: K, mode: "single" | "persistent" = "single") {
  const id = useId();
  const tabId = (key: K) => `${id}-tab-${key}`;
  const panelId = (key: K) => mode === "single" ? `${id}-panel` : `${id}-panel-${key}`;
  return {
    listProps: { current, tabId, panelId },
    panelProps: (key: K = current) => ({
      role: "tabpanel",
      id: panelId(key),
      "aria-labelledby": tabId(key),
      hidden: key !== current,
    }),
  };
}
