import type { ChangeEvent } from "react";
import { Information, Locked, Settings, Security } from "@carbon/icons-react";
import { SettingsModal, type SettingsModalNavItem } from "@/shared/ui/modal/SettingsModal";
import type { ContestSettingsSectionId } from "@/features/contest/modules/types";
import type { ContestSettingsPanelProps } from "./contestSettingsPanel.types";
import GeneralSettingsPanel from "./GeneralSettingsPanel";
import AccessSettingsPanel, { DeleteContestSection } from "./AccessSettingsPanel";
import DisplaySettingsPanel from "./DisplaySettingsPanel";
import CheatDetectionPanel from "./CheatDetectionPanel";

interface ContestSettingsModalProps extends ContestSettingsPanelProps {
  open: boolean;
  presentation?: "modal" | "inline";
  onRequestClose: () => void;
  initialActiveId?: ContestSettingsSectionId;
  // General panel date/time props
  startDateInput: Date | null;
  endDateInput: Date | null;
  startTimeInput: string;
  endTimeInput: string;
  startMeridiem: "AM" | "PM";
  endMeridiem: "AM" | "PM";
  onStartDateChange: (dates: Date[]) => void;
  onEndDateChange: (dates: Date[]) => void;
  onStartTimeChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onEndTimeChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onStartMeridiemChange: (value: string) => void;
  onEndMeridiemChange: (value: string) => void;
  // Access panel danger zone
  onDelete: () => void;
}

const NAV_ITEM_DEFS: (Omit<SettingsModalNavItem, "label"> & { labelKey: string; fallback: string })[] = [
  { id: "general", labelKey: "settings.basicInfo", fallback: "基本資訊", icon: Information },
  { id: "access", labelKey: "settings.accessControl", fallback: "存取控制與權限", icon: Locked },
  { id: "display", labelKey: "settings.contestOptions", fallback: "競賽設定", icon: Settings },
  { id: "cheatDetection", labelKey: "settings.examModeSettings", fallback: "防作弊監控設定", icon: Security },
];

export default function ContestSettingsModal({
  open,
  onRequestClose,
  initialActiveId,
  presentation = "modal",
  t,
  tc,
  contest,
  form,
  getState,
  onRetry,
  onChange,
  onConfirmedChange,
  startDateInput,
  endDateInput,
  startTimeInput,
  endTimeInput,
  startMeridiem,
  endMeridiem,
  onStartDateChange,
  onEndDateChange,
  onStartTimeChange,
  onEndTimeChange,
  onStartMeridiemChange,
  onEndMeridiemChange,
  onDelete,
}: ContestSettingsModalProps) {
  const sharedProps: ContestSettingsPanelProps = {
    inline: presentation === "inline", t, tc, contest, form, getState, onRetry, onChange, onConfirmedChange,
  };
  const navItems = NAV_ITEM_DEFS.map(({ labelKey, fallback, ...item }) => ({
    ...item,
    label: item.id === "display" && contest.contestType === "paper_exam"
      ? t("settings.paperOptions", "考卷設定")
      : t(labelKey, fallback),
  }));

  const renderPanel = (activeId: string) => {
    switch (activeId) {
      case "general":
        return (
          <GeneralSettingsPanel
            {...sharedProps}
            startDateInput={startDateInput}
            endDateInput={endDateInput}
            startTimeInput={startTimeInput}
            endTimeInput={endTimeInput}
            startMeridiem={startMeridiem}
            endMeridiem={endMeridiem}
            onStartDateChange={onStartDateChange}
            onEndDateChange={onEndDateChange}
            onStartTimeChange={onStartTimeChange}
            onEndTimeChange={onEndTimeChange}
            onStartMeridiemChange={onStartMeridiemChange}
            onEndMeridiemChange={onEndMeridiemChange}
          />
        );
      case "access":
        return (
          <AccessSettingsPanel
            {...sharedProps}
            onDelete={onDelete}
          />
        );
      case "display":
        return <DisplaySettingsPanel {...sharedProps} />;
      case "cheatDetection":
        return <CheatDetectionPanel {...sharedProps} />;
      default:
        return null;
    }
  };

  if (presentation === "inline") {
    return <div>
      {navItems.map((item) => <div id={"exam-settings-" + item.id} key={item.id}>{renderPanel(item.id)}</div>)}
      <DeleteContestSection inline t={t} tc={tc} contest={contest} onDelete={onDelete} />
    </div>;
  }

  return (
    <SettingsModal
      open={open}
      onRequestClose={onRequestClose}
      modalHeading={t("settings.modalTitle", "設定")}
      navItems={navItems}
      initialActiveId={initialActiveId}
      renderPanel={renderPanel}
    />
  );
}
