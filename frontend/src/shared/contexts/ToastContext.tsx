import { useCallback, useMemo } from "react";
import i18n from "i18next";
import { useToast as useUiToast, type ToastTone } from "@popcornt/ui";

export { ToastProvider } from "@popcornt/ui";

type ToastKind =
  | "error"
  | "info"
  | "info-square"
  | "success"
  | "warning"
  | "warning-alt";

interface Toast {
  id: string;
  kind: ToastKind;
  title: string;
  subtitle?: string;
  timeout?: number;
  /** A follow-up action; clicking it also closes the toast. */
  action?: { label: string; onClick: () => void };
}

interface ToastContextType {
  showToast: (toast: Omit<Toast, "id">) => void;
}

const tones: Record<ToastKind, ToastTone> = {
  error: "danger",
  info: "info",
  "info-square": "info",
  success: "success",
  warning: "warning",
  "warning-alt": "warning",
};

export function useToast(): ToastContextType {
  const { toast } = useUiToast();
  // Request effects depend on showToast. Resolve the locale at dispatch time.
  const showToast = useCallback<ToastContextType["showToast"]>((item) => {
    toast({
      tone: tones[item.kind],
      title: item.subtitle ? item.title : undefined,
      message: item.subtitle || item.title,
      action: item.action,
      duration: item.timeout ?? 3000,
      closeLabel: i18n.t("common:button.close", "關閉") || "關閉",
    });
  }, [toast]);
  return useMemo(() => ({ showToast }), [showToast]);
}
