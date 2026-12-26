import { createContext, useContext, useEffect } from "react";

export type RequestCopilot = () => () => void;

interface CopilotDemandContextValue {
  isRequested: boolean;
  requestCopilot: RequestCopilot;
}

const noopRequest: RequestCopilot = () => () => undefined;

export const CopilotDemandContext = createContext<CopilotDemandContextValue>({
  isRequested: false,
  requestCopilot: noopRequest,
});

export function useIsCopilotRequested(): boolean {
  return useContext(CopilotDemandContext).isRequested;
}

/**
 * 宣告此畫面需要 Copilot runtime：mount 時啟用，unmount 時釋放。
 * 讓 chatbot feature 不必認得其他 feature 的路由。
 */
export function useRequestCopilot(enabled = true): void {
  const { requestCopilot } = useContext(CopilotDemandContext);
  useEffect(() => enabled ? requestCopilot() : undefined, [enabled, requestCopilot]);
}
