import { createContext, useContext } from "react";

export interface PanelControl {
  /** 面板當前是否實際展開（已考量 isAllowed / isDisabled）。 */
  isOpen: boolean;
  /** 使用者偏好的開啟狀態（不考慮 disable / allowed），用於 UI 還原。 */
  isOpenPreference: boolean;
  /** 是否被某段商業邏輯臨時禁用（例如競賽中、/chat 主畫面）。 */
  isDisabled: boolean;
  /** 對當前使用者是否可用（例如 right panel 對 student 不可用）。 */
  isAllowed: boolean;
  open: () => void;
  close: () => void;
  toggle: () => void;
  /** 註冊一個 disable 來源；同一 id 多次呼叫等同一次。 */
  disable: (id: string) => void;
  /** 移除 disable 來源；最後一個解除後才真正啟用。 */
  enable: (id: string) => void;
}

export interface WorkspaceContextValue {
  isMobile: boolean;
  left: PanelControl;
  right: PanelControl;
}

export const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

const NULL_PANEL: PanelControl = {
  isOpen: false,
  isOpenPreference: false,
  isDisabled: false,
  isAllowed: false,
  open: () => {},
  close: () => {},
  toggle: () => {},
  disable: () => {},
  enable: () => {},
};

const NULL_VALUE: WorkspaceContextValue = {
  isMobile: false,
  left: NULL_PANEL,
  right: NULL_PANEL,
};

export function useWorkspace(): WorkspaceContextValue {
  return useContext(WorkspaceContext) ?? NULL_VALUE;
}
