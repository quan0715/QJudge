import { SkeletonLine } from "@/shared/ui/kit";
import { useId } from "react";
import {
  Dropdown,
  TextInput,
  IconButton,
  OverflowMenu,
  OverflowMenuItem,
} from "@carbon/react";
import { Add, Close, RecentlyViewed } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import { WorkspaceToolBar } from "@/features/app/components/WorkspaceToolBar";
import type { ChatDockHeaderProps } from "./ChatDockHeader";
import { useSessionRename } from "./useSessionRename";
import styles from "./ChatTopBar.module.scss";

interface ChatTopBarFullProps extends ChatDockHeaderProps {
  mode: "full";
  /**
   * 當 chat 是嵌入式面板（右側 dock 或 bottom sheet）時傳 true，
   * 隱藏 WorkspaceToolBar 內建的展開/關閉 app sidebar 按鈕。
   */
  hideSidebarControl?: boolean;
}

interface ChatTopBarSidebarProps {
  mode?: "sidebar";
  loading?: boolean;
  title?: string;
  historyOpen?: boolean;
  onToggleHistory?: () => void;
  onNewChat: () => void;
  onClose?: () => void;
}

type ChatTopBarProps = ChatTopBarFullProps | ChatTopBarSidebarProps;

export function ChatTopBar(props: ChatTopBarProps) {
  const { t } = useTranslation("chatbot");
  const id = useId();
  const rename = useSessionRename(props.mode === "full" ? props.onRenameSession : undefined);
  const newChat = (
    <IconButton
      kind="ghost"
      size="md"
      align="bottom"
      label={t("ui.addComment")}
      onClick={() => {
        rename.cancel();
        props.onNewChat();
      }}
    >
      <Add size={20} />
    </IconButton>
  );
  const close = props.onClose && (
    <IconButton kind="ghost" size="md" align="bottom" label={t("ui.close")} onClick={props.onClose}>
      <Close size={20} />
    </IconButton>
  );

  // ── Sidebar mode ──
  if (props.mode !== "full") {
    const { title, historyOpen = false, onToggleHistory } = props;
    const displayTitle = title || t("ui.chatbotTitle");
    return (
      <WorkspaceToolBar
        hideSidebarControl
        leadingBefore={
          onToggleHistory ? (
            <IconButton
              kind="ghost"
              size="md"
              align="bottom"
              label={historyOpen ? t("ui.collapse") : t("ui.history")}
              onClick={onToggleHistory}
            >
              {historyOpen ? <Close size={20} /> : <RecentlyViewed size={20} />}
            </IconButton>
          ) : undefined
        }
        title={<span className={styles.sidebarTitle}>{displayTitle}</span>}
        actions={
          <>{newChat}{close}</>
        }
      />
    );
  }

  // ── Full-page mode ──
  const {
    title,
    hideSidebarControl = false,
    loading = false,
    sessions,
    currentSessionId,
    onSelectSession,
    onDeleteSession,
  } = props;
  const displayTitle = title || t("ui.newTask");

  const titleSlot = loading ? (
    <div className={styles.titleArea} data-testid="chat-title-skeleton">
      <SkeletonLine width="10rem" />
    </div>
  ) : (
    <div className={styles.titleArea}>
        {rename.id !== null && rename.id === currentSessionId ? (
          <TextInput
            id={`rename-session-${id}`}
            size="sm"
            labelText={t("ui.renameTask", "重新命名工作")}
            hideLabel
            {...rename.inputProps}
          />
        ) : (
          <Dropdown
            id={`chat-session-${id}`}
            type="inline"
            titleText={t("ui.history")}
            hideLabel
            label={displayTitle}
            items={sessions.slice(0, 15)}
            selectedItem={sessions.find((session) => session.id === currentSessionId) ?? null}
            itemToString={(session) => session?.title || t("ui.newTask")}
            onChange={({ selectedItem }) => { if (selectedItem) onSelectSession(selectedItem.id); }}
            size="sm"
            className={styles.sessionSelect}
          />
        )}
    </div>
  );

  return (
    <WorkspaceToolBar
      hideSidebarControl={hideSidebarControl}
      title={titleSlot}
      actions={
        <>
          {newChat}
          {!loading && currentSessionId && (
            <OverflowMenu flipped size="md" align="bottom" iconDescription={t("ui.moreOptions")}>
              <OverflowMenuItem
                itemText={t("ui.rename")}
                onClick={() => {
                  const session = sessions.find((s) => s.id === currentSessionId);
                  if (session) rename.start(session);
                }}
              />
              <OverflowMenuItem
                itemText={t("ui.delete")}
                isDelete
                hasDivider
                onClick={() => onDeleteSession(currentSessionId)}
              />
            </OverflowMenu>
          )}
          {close}
        </>
      }
    />
  );
}
