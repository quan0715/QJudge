import { useMemo } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { IconButton, OverflowMenu, OverflowMenuItem } from "@carbon/react";
import { Settings } from "@carbon/icons-react";
import { useTranslation } from "react-i18next";
import {
  CLASSROOM_PANEL_ALIASES,
  getClassroomPanels,
  type ClassroomAdminPanelId,
} from "@/features/classroom/components/ClassroomAdminLayout";
import { CLASSROOM_OPEN_SETTINGS_QUERY } from "@/features/classroom/constants/classroomUrlParams";
import { useMediaQuery } from "@/shared/hooks/useMediaQuery";
import styles from "./ClassroomTabs.module.scss";

type ClassroomNavPanelId = Exclude<ClassroomAdminPanelId, "settings">;

const TAB_FALLBACKS: Record<ClassroomNavPanelId, string> = {
  exams: "考試",
  announcements: "公告",
  members: "成員",
  gradebook: "成績總表",
};

interface ClassroomTabsProps {
  classroomId: string;
  isPrivileged: boolean;
}

export function ClassroomTabs({
  classroomId,
  isPrivileged,
}: ClassroomTabsProps) {
  const { t } = useTranslation("classroom");
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isNarrow = useMediaQuery("(max-width: 672px)");

  const tabs = useMemo(
    () =>
      getClassroomPanels(isPrivileged).filter(
        (panel): panel is ClassroomNavPanelId => panel !== "settings",
      ),
    [isPrivileged],
  );

  const rawPanel = searchParams.get("panel");
  const normalizedPanel = rawPanel
    ? (CLASSROOM_PANEL_ALIASES[rawPanel] ?? rawPanel)
    : "exams";
  const activePanel: ClassroomNavPanelId = tabs.includes(
    normalizedPanel as ClassroomNavPanelId,
  )
    ? (normalizedPanel as ClassroomNavPanelId)
    : "exams";

  const panelSearch = (panel: ClassroomNavPanelId) =>
    panel === "exams" ? "" : `?panel=${panel}`;

  const openSettings = () => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set(CLASSROOM_OPEN_SETTINGS_QUERY, "1");
      return next;
    });
  };

  return (
    <div className={styles.root}>
      {isNarrow ? (
        <div className={styles.overflow}>
          <OverflowMenu
            flipped
            size="lg"
            align="bottom"
            aria-label={t("tabs", "教室分頁")}
            iconDescription={t("tabs", "教室分頁")}
          >
            {tabs.map((panel) => (
              <OverflowMenuItem
                key={panel}
                itemText={t(`tab.${panel}`, TAB_FALLBACKS[panel])}
                onClick={() =>
                  navigate({
                    pathname: `/classrooms/${classroomId}`,
                    search: panelSearch(panel),
                  })
                }
              />
            ))}
            {isPrivileged ? (
              <OverflowMenuItem
                key="settings"
                itemText={t("tab.settings", "設定")}
                hasDivider
                onClick={openSettings}
              />
            ) : null}
          </OverflowMenu>
        </div>
      ) : (
        <div className={styles.tabs}>
          {tabs.map((panel) => {
            const isActive = activePanel === panel;
            return (
              <Link
                key={panel}
                to={{
                  pathname: `/classrooms/${classroomId}`,
                  search: panelSearch(panel),
                }}
                aria-current={isActive ? "page" : undefined}
                className={
                  isActive ? `${styles.tab} ${styles.tabActive}` : styles.tab
                }
              >
                {t(`tab.${panel}`, TAB_FALLBACKS[panel])}
              </Link>
            );
          })}
        </div>
      )}

      {isPrivileged && !isNarrow ? (
        <div className={styles.gear}>
          <IconButton
            kind="ghost"
            size="lg"
            align="bottom"
            label={t("tab.settings", "設定")}
            data-testid="classroom-settings-gear"
            onClick={openSettings}
          >
            <Settings size={20} />
          </IconButton>
        </div>
      ) : null}
    </div>
  );
}
